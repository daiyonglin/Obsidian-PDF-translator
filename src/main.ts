import { MarkdownView, Notice, Plugin, TFile } from 'obsidian';

import { appendBlockToNote, buildTranslationBlock, insertBlockAtCursor } from './notes/insert';
import { getPdfSelection } from './pdf/selection';
import { PdfTranslatorSettingTab } from './settings';
import { TranslationCache } from './translate/cache';
import { previewEngineLabel, resolveEngine, translateText } from './translate/engine';
import { DEFAULT_SETTINGS } from './types';
import type { PdfSelection, PdfTranslatorSettings } from './types';
import { TranslateBubble } from './ui/bubble';
import { TranslationCard } from './ui/card';
import { logDebug, logError } from './utils/log';

const SELECTION_DEBOUNCE_MS = 80;
const SECRET_ID = 'pst-deepseek-api-key';

/**
 * PDF 划词翻译。
 *
 * 选区 → 气泡 → 译文卡片 →（可选）记入 Markdown 笔记。
 */
export default class PdfTranslatorPlugin extends Plugin {
	settings: PdfTranslatorSettings = { ...DEFAULT_SETTINGS };

	private bubble: TranslateBubble | null = null;
	private card: TranslationCard | null = null;
	private pendingTimer: number | null = null;
	private cache: TranslationCache | null = null;
	private lastMarkdownView: MarkdownView | null = null;

	async onload(): Promise<void> {
		await this.loadSettings();
		await this.initCache();
		this.addSettingTab(new PdfTranslatorSettingTab(this.app, this));

		this.addCommand({
			id: 'translate-selection',
			name: '翻译 PDF 选区',
			// Ctrl+Shift+T is taken by "撤销关闭的标签页" by default, so use Y (译).
			hotkeys: [{ modifiers: ['Mod', 'Shift'], key: 'Y' }],
			callback: () => {
				const selection = getPdfSelection();
				if (!selection) {
					new Notice('没有检测到 PDF 选区，请先在 PDF 中选中文本。');
					return;
				}
				void this.translate(selection);
			},
		});

		this.registerDomEvent(activeDocument, 'pointerup', this.handlePointerUp, true);
		this.registerDomEvent(activeDocument, 'pointerdown', this.handlePointerDown, true);
		this.registerDomEvent(activeDocument, 'keydown', this.handleKeyDown, true);
		this.registerDomEvent(activeWindow, 'scroll', this.handleViewportChange, true);
		this.registerEvent(this.app.workspace.on('active-leaf-change', this.trackActiveMarkdownView));
		this.trackActiveMarkdownView();

		logDebug('loaded', this.manifest.version);
	}

	onunload(): void {
		this.clearPending();
		this.destroyOverlays();
		this.cache?.dispose();
		this.cache = null;
		logDebug('unloaded');
	}

	async loadSettings(): Promise<void> {
		const stored = (await this.loadData()) as Partial<PdfTranslatorSettings> | null;
		this.settings = Object.assign({}, DEFAULT_SETTINGS, stored ?? {});

		const legacyKey = this.settings.apiKey?.trim() ?? '';
		if (this.hasSecretStorage()) {
			let secret = this.readSecret();
			if (!secret && legacyKey) {
				this.writeSecret(legacyKey);
				secret = legacyKey;
			}
			this.settings.apiKey = secret;
		} else {
			this.settings.apiKey = legacyKey;
		}
	}

	async saveSettings(): Promise<void> {
		// 有 SecretStorage 时，data.json 中永远不保存 Key。
		const data = {
			...this.settings,
			apiKey: this.hasSecretStorage() ? '' : this.settings.apiKey,
		};
		await this.saveData(data);
	}

	async updateApiKey(value: string): Promise<void> {
		this.settings.apiKey = value.trim();
		if (this.hasSecretStorage()) this.writeSecret(this.settings.apiKey);
		await this.saveSettings();
	}

	hasSecretStorage(): boolean {
		const storage = (this.app as { secretStorage?: { setSecret?: unknown; getSecret?: unknown } })
			.secretStorage;
		return typeof storage?.setSecret === 'function' && typeof storage?.getSecret === 'function';
	}

	async clearCache(): Promise<void> {
		await this.cache?.clear();
	}

	private readSecret(): string {
		try {
			return this.app.secretStorage.getSecret(SECRET_ID) ?? '';
		} catch (error) {
			logError('read secret failed', error);
			return '';
		}
	}

	private writeSecret(value: string): void {
		try {
			this.app.secretStorage.setSecret(SECRET_ID, value);
		} catch (error) {
			logError('write secret failed', error);
		}
	}

	private async initCache(): Promise<void> {
		const dir = `${this.app.vault.configDir}/plugins/${this.manifest.id}`;
		const adapter = this.app.vault.adapter;
		this.cache = new TranslationCache({
			load: async () => {
				try {
					return await adapter.read(`${dir}/cache.json`);
				} catch {
					return null;
				}
			},
			save: async (data) => {
				try {
					await adapter.write(`${dir}/cache.json`, data);
				} catch (error) {
					logError('cache save failed', error);
				}
			},
		});
		await this.cache.load();
	}

	private readonly trackActiveMarkdownView = (): void => {
		const view = this.app.workspace.getActiveViewOfType(MarkdownView);
		if (view) this.lastMarkdownView = view;
	};

	private readonly handlePointerUp = (event: MouseEvent): void => {
		if (event.button !== 0) return;
		const target = event.target as Element | null;
		if (target?.closest('.pst-bubble, .pst-card')) return;

		this.clearPending();
		this.pendingTimer = window.setTimeout(() => {
			this.pendingTimer = null;
			const selection = getPdfSelection();
			if (!selection) {
				this.destroyBubble();
				return;
			}
			this.showBubble(selection);
		}, SELECTION_DEBOUNCE_MS);
	};

	private readonly handlePointerDown = (event: MouseEvent): void => {
		const target = event.target as Element | null;
		if (target?.closest('.pst-bubble, .pst-card')) return;
		this.destroyBubble();
	};

	private readonly handleKeyDown = (event: KeyboardEvent): void => {
		if (event.key === 'Escape') this.destroyOverlays();
	};

	private readonly handleViewportChange = (): void => {
		this.destroyBubble();
	};

	private showBubble(selection: PdfSelection): void {
		this.destroyBubble();
		logDebug('selection captured', {
			page: selection.page,
			chars: selection.text.length,
			text: selection.text.slice(0, 80),
		});
		this.bubble = new TranslateBubble(selection, () => {
			void this.translate(selection);
		});
	}

	private async translate(selection: PdfSelection): Promise<void> {
		this.clearPending();
		this.destroyBubble();
		this.destroyCard();

		const pdfFile = this.getActivePdfFile();
		let engineLabelForNote = previewEngineLabel(this.settings);

		const card = new TranslationCard(
			{
				page: selection.page,
				original: selection.text,
				engineLabel: engineLabelForNote,
				onClose: () => this.destroyCard(),
				onInsert: (translation) =>
					this.insertTranslation(translation, selection, pdfFile, engineLabelForNote),
			},
			selection.anchorRect,
		);
		this.card = card;

		try {
			const engine = resolveEngine(this.settings);
			const cacheKey = TranslationCache.key(
				engine,
				engine === 'openai' ? this.settings.model : '',
				this.settings.targetLang,
				selection.text,
			);

			const cached = this.settings.cacheEnabled ? this.cache?.get(cacheKey) : undefined;
			if (cached) {
				engineLabelForNote = cached.engineLabel;
				card.setTranslation(cached.text, { engineLabel: cached.engineLabel, cached: true });
				logDebug('cache hit', cacheKey);
				return;
			}

			const result = await translateText(this.settings, selection.text);
			if (this.card !== card) return;

			engineLabelForNote = result.engineLabel;
			card.setTranslation(result.text, { engineLabel: result.engineLabel });
			if (this.settings.cacheEnabled) {
				this.cache?.set(cacheKey, result.text, result.engineLabel);
			}
			logDebug('translated', result.engineLabel, `${result.text.length} chars`);
		} catch (error) {
			if (this.card !== card) return;
			const message = error instanceof Error ? error.message : String(error);
			card.setError(message);
			logError('translation failed', error);
		}
	}

	private getActivePdfFile(): TFile | null {
		const view = this.app.workspace.activeLeaf?.view as { file?: TFile } | undefined;
		const file = view?.file;
		return file && file.extension === 'pdf' ? file : null;
	}

	private insertTranslation(
		translation: string,
		selection: PdfSelection,
		pdfFile: TFile | null,
		engineLabel: string,
	): boolean {
		const active = this.app.workspace.getActiveViewOfType(MarkdownView);
		const target = active ?? this.lastMarkdownView;
		if (!target?.file) {
			new Notice('请先打开一篇 Markdown 笔记，再点「记入笔记」。');
			return false;
		}

		try {
			const block = buildTranslationBlock(
				this.app,
				{
					original: selection.text,
					translation,
					page: selection.page,
					engineLabel,
					pdfFile,
				},
				target.file.path,
			);

			if (active === target) {
				insertBlockAtCursor(target, block);
			} else {
				appendBlockToNote(target, block);
			}
			new Notice(`已记入《${target.file.basename}》`);
			return true;
		} catch (error) {
			logError('insert failed', error);
			new Notice('记入笔记失败，请查看控制台错误信息。');
			return false;
		}
	}

	private destroyBubble(): void {
		this.bubble?.destroy();
		this.bubble = null;
	}

	private destroyCard(): void {
		this.card?.destroy();
		this.card = null;
	}

	private destroyOverlays(): void {
		this.clearPending();
		this.destroyBubble();
		this.destroyCard();
	}

	private clearPending(): void {
		if (this.pendingTimer !== null) {
			window.clearTimeout(this.pendingTimer);
			this.pendingTimer = null;
		}
	}
}
