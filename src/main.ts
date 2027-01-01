import {
	Component,
	addIcon,
	MarkdownRenderer,
	MarkdownView,
	Notice,
	Plugin,
	TFile,
} from 'obsidian';

import { getActivePdfView } from './assistant/pdf-source';
import { AssistantService } from './assistant/service';
import { ASSISTANT_VIEW_TYPE, AssistantView } from './assistant/view';
import { HISTORY_VIEW_TYPE, TranslationHistoryView } from './history/view';
import { buildAssistantBlock } from './notes/assistant';
import { HistoryStore } from './history/store';
import type { HistoryEntry } from './history/store';
import { appendBlockToNote, buildTranslationBlock, insertBlockAtCursor } from './notes/insert';
import { getPdfSelection } from './pdf/selection';
import { PdfTranslatorSettingTab } from './settings';
import { TranslationCache } from './translate/cache';
import { previewEngineLabel, resolveEngine, translateText } from './translate/engine';
import { DEFAULT_SETTINGS, glossarySignature } from './types';
import type { PdfSelection, PdfTranslatorSettings } from './types';
import { TranslateBubble } from './ui/bubble';
import { TranslationCard } from './ui/card';
import { SCHOLAR_ICON_SVG } from './ui/icon';
import { logDebug, logError } from './utils/log';
import { joinFragments } from './utils/text';

const SELECTION_DEBOUNCE_MS = 80;
const SECRET_ID = 'pst-deepseek-api-key';
const ASSISTANT_SECRET_ID = 'pst-assistant-api-key';

interface AppendState {
	card: TranslationCard;
	page: number | null;
	pdfFile: TFile | null;
}

/**
 * PDF 划词翻译。
 *
 * 选区 → 气泡 → 译文卡片（流式/取消）→ 记入笔记 / 译文历史。
 */
export default class PdfTranslatorPlugin extends Plugin {
	settings: PdfTranslatorSettings = { ...DEFAULT_SETTINGS };
	history!: HistoryStore;
	assistant!: AssistantService;

	private bubble: TranslateBubble | null = null;
	private card: TranslationCard | null = null;
	private pendingTimer: number | null = null;
	private cache: TranslationCache | null = null;
	private lastMarkdownView: MarkdownView | null = null;
	private activeController: AbortController | null = null;
	private scannedNoticeShown = false;
	private appendState: AppendState | null = null;
	private translationPdfFile: TFile | null = null;
	private currentFragments: string[] = [];
	private saveTimer: number | null = null;
	private readonly markdownRenderComponent = new Component();
	/** 按窗口绑定事件，避免插件在设置窗口聚焦时把监听挂到错误的 document。 */
	private readonly windowBindings = new Map<Window, AbortController>();
	private pendingWindow: Window | null = null;
	private pendingTarget: Element | null = null;
	private pointerPressed = false;
	private viewportTimer: number | null = null;
	private viewportWindow: Window | null = null;

	async onload(): Promise<void> {
		// 立即绑定主窗口；设置窗口聚焦时 activeDocument 指向设置窗口，不能作为唯一事件源。
		this.bindWindow(window);
		await this.loadSettings();
		await this.initStores();
		this.addChild(this.markdownRenderComponent);
		addIcon('pdf-scholar', SCHOLAR_ICON_SVG);
		this.assistant = new AssistantService(this.app, this.manifest.id, () => this.settings);
		this.addSettingTab(new PdfTranslatorSettingTab(this.app, this));

		this.registerView(
			HISTORY_VIEW_TYPE,
			(leaf) => new TranslationHistoryView(leaf, this),
		);
		this.registerView(
			ASSISTANT_VIEW_TYPE,
			(leaf) => new AssistantView(leaf, this),
		);

		// 旧版本的「双语对照」视图已移除，清理升级后遗留的空白标签页。
		const cleanupLegacyViews = (): void => {
			for (const leaf of this.app.workspace.getLeavesOfType('pst-bilingual')) {
				leaf.detach();
			}
		};
		cleanupLegacyViews();
		this.app.workspace.onLayoutReady(cleanupLegacyViews);

		// 旧版每次点击都会新建一个历史视图；保留第一个，清理重复标签页。
		const cleanupHistoryLeaves = (): void => {
			const leaves = this.app.workspace.getLeavesOfType(HISTORY_VIEW_TYPE);
			for (const leaf of leaves.slice(1)) leaf.detach();
		};
		cleanupHistoryLeaves();
		this.app.workspace.onLayoutReady(() => {
			// 工作区恢复布局可能晚于插件 onload；多次延迟清理旧版遗留的重复标签页。
			for (const delay of [400, 1200, 3000]) {
				window.setTimeout(cleanupHistoryLeaves, delay);
			}
		});


		this.addCommand({
			id: 'translate-selection',
			name: '翻译 PDF 选区',
			callback: () => {
				const selection = getPdfSelection();
				if (!selection) {
					new Notice('没有检测到 PDF 选区，请先在 PDF 中选中文本。');
					return;
				}
				void this.translate(selection);
			},
		});

		this.addCommand({
			id: 'open-history',
			name: '打开译文历史',
			callback: () => {
				void this.activateHistoryView();
			},
		});

		this.addCommand({
			id: 'open-assistant',
			name: '打开阅读助手',
			callback: () => {
				void this.activateAssistantView();
			},
		});

		this.addRibbonIcon('languages', '译文历史', () => {
			void this.activateHistoryView();
		});

		this.addRibbonIcon('pdf-scholar', '阅读助手', () => {
			void this.activateAssistantView();
		});

		this.bindKnownWindows();
		this.registerEvent(
			this.app.workspace.on('window-open', (_workspaceWindow, popoutWindow) => {
				this.bindWindow(popoutWindow);
			}),
		);
		this.registerEvent(
			this.app.workspace.on('window-close', (_workspaceWindow, popoutWindow) => {
				this.unbindWindow(popoutWindow);
			}),
		);
		this.app.workspace.onLayoutReady(() => this.bindKnownWindows());
		this.registerEvent(this.app.workspace.on('active-leaf-change', this.handleActiveLeafChange));
		this.handleActiveLeafChange();

		logDebug('loaded', this.manifest.version);
	}

	onunload(): void {
		this.assistant?.cancel();
		this.cancelActiveTranslation();
		this.clearPending();
		this.unbindAllWindows();
		if (this.viewportTimer !== null) {
			window.clearTimeout(this.viewportTimer);
			this.viewportTimer = null;
			this.viewportWindow = null;
		}
		if (this.saveTimer !== null) {
			window.clearTimeout(this.saveTimer);
			this.saveTimer = null;
			void this.saveSettings();
		}
		this.destroyOverlays();
		this.cache?.dispose();
		this.cache = null;
		this.history?.dispose();
		logDebug('unloaded');
	}

	async loadSettings(): Promise<void> {
		const stored = (await this.loadData()) as Partial<PdfTranslatorSettings> | null;
		this.settings = Object.assign({}, DEFAULT_SETTINGS, stored ?? {});
		if (!Array.isArray(this.settings.glossary)) this.settings.glossary = [];

		const legacyKey = this.settings.apiKey?.trim() ?? '';
		const legacyAssistantKey = this.settings.assistantApiKey?.trim() ?? '';
		if (this.hasSecretStorage()) {
			let secret = this.readSecret();
			if (!secret && legacyKey) {
				this.writeSecret(legacyKey);
				secret = legacyKey;
			}
			this.settings.apiKey = secret;
			let assistantSecret = this.readSecret(ASSISTANT_SECRET_ID);
			if (!assistantSecret && legacyAssistantKey) {
				this.writeSecret(legacyAssistantKey, ASSISTANT_SECRET_ID);
				assistantSecret = legacyAssistantKey;
			}
			this.settings.assistantApiKey = assistantSecret;
		} else {
			this.settings.apiKey = legacyKey;
			this.settings.assistantApiKey = legacyAssistantKey;
		}
	}

	async saveSettings(): Promise<void> {
		// 有 SecretStorage 时，data.json 中永远不保存 Key。
		const maskKeys = this.hasSecretStorage();
		const data = {
			...this.settings,
			apiKey: maskKeys ? '' : this.settings.apiKey,
			assistantApiKey: maskKeys ? '' : this.settings.assistantApiKey,
		};
		await this.saveData(data);
	}

	/** 文本输入防抖保存，减少设置项的磁盘写入。 */
	scheduleSaveSettings(): void {
		if (this.saveTimer !== null) window.clearTimeout(this.saveTimer);
		this.saveTimer = window.setTimeout(() => {
			this.saveTimer = null;
			void this.saveSettings();
		}, 400);
	}

	async updateApiKey(value: string): Promise<void> {
		this.settings.apiKey = value.trim();
		if (this.hasSecretStorage()) this.writeSecret(this.settings.apiKey);
		await this.saveSettings();
	}

	async updateAssistantApiKey(value: string): Promise<void> {
		this.settings.assistantApiKey = value.trim();
		if (this.hasSecretStorage()) {
			this.writeSecret(this.settings.assistantApiKey, ASSISTANT_SECRET_ID);
		}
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

	async clearHistory(): Promise<void> {
		await this.history?.clear();
		this.refreshHistoryView();
	}

	/** 从历史记录插入笔记。 */
	insertHistoryEntry(entry: HistoryEntry): boolean {
		const file = entry.filePath ? this.app.vault.getAbstractFileByPath(entry.filePath) : null;
		return this.insertBlock(
			entry.text,
			entry.translation,
			entry.page,
			file instanceof TFile ? file : null,
			entry.engineLabel,
		);
	}

	private readSecret(id: string = SECRET_ID): string {
		try {
			return this.app.secretStorage.getSecret(id) ?? '';
		} catch (error) {
			logError('read secret failed', error);
			return '';
		}
	}

	private writeSecret(value: string, id: string = SECRET_ID): void {
		try {
			this.app.secretStorage.setSecret(id, value);
		} catch (error) {
			logError('write secret failed', error);
		}
	}

	private async initStores(): Promise<void> {
		const dir = `${this.app.vault.configDir}/plugins/${this.manifest.id}`;
		const adapter = this.app.vault.adapter;

		const io = {
			load: async (name: string): Promise<string | null> => {
				try {
					return await adapter.read(`${dir}/${name}`);
				} catch {
					return null;
				}
			},
			save: async (name: string, data: string): Promise<void> => {
				try {
					await adapter.write(`${dir}/${name}`, data);
				} catch (error) {
					logError('store save failed', error);
				}
			},
		};

		this.cache = new TranslationCache({
			load: () => io.load('cache.json'),
			save: (data) => io.save('cache.json', data),
		});
		this.history = new HistoryStore({
			load: () => io.load('history.json'),
			save: (data) => io.save('history.json', data),
		});

		await Promise.all([this.cache.load(), this.history.load()]);
	}

	private readonly handleActiveLeafChange = (): void => {
		this.scannedNoticeShown = false;
		const view = this.app.workspace.getActiveViewOfType(MarkdownView);
		if (view) this.lastMarkdownView = view;
		if (this.settings.assistantEnabled && this.settings.assistantAutoIndex) {
			const pdfView = getActivePdfView(this.app);
			if (pdfView) void this.assistant.ensureForView(pdfView);
		}
	};

	private bindKnownWindows(): void {
		this.bindWindow(window);
		this.app.workspace.iterateAllLeaves((leaf) => {
			const ownerWindow = leaf.view?.containerEl?.ownerDocument?.defaultView;
			if (ownerWindow) this.bindWindow(ownerWindow);
		});
	}

	/**
	 * 绑定到具体 window/document，而不是只绑定 onload 时的 activeDocument。
	 * 设置窗口聚焦时 activeDocument 会指向设置窗口；popout PDF 也使用独立 window。
	 */
	private bindWindow(win: Window): void {
		if (!win || !win.document || this.windowBindings.has(win)) return;
		const controller = new AbortController();
		const doc = win.document;
		const capture: AddEventListenerOptions = { capture: true, signal: controller.signal };
		// pointerup 是主路径；mouseup 兼容旧式/合成选择事件。
		doc.addEventListener('pointerup', this.handlePointerUp, capture);
		doc.addEventListener('mouseup', this.handlePointerUp, capture);
		doc.addEventListener('pointerdown', this.handlePointerDown, capture);
		doc.addEventListener('mousedown', this.handlePointerDown, capture);
		doc.addEventListener('selectionchange', this.handleSelectionChange, {
			signal: controller.signal,
		});
		doc.addEventListener('keydown', this.handleKeyDown, capture);
		win.addEventListener('pointerup', this.handlePointerUp, capture);
		win.addEventListener('mouseup', this.handlePointerUp, capture);
		win.addEventListener('scroll', this.handleViewportChange, capture);
		win.addEventListener('pointercancel', this.handlePointerCancel, {
			signal: controller.signal,
		});
		win.addEventListener('blur', this.handlePointerCancel, { signal: controller.signal });
		this.windowBindings.set(win, controller);
	}

	private unbindWindow(win: Window): void {
		const controller = this.windowBindings.get(win);
		if (!controller) return;
		controller.abort();
		this.windowBindings.delete(win);
	}

	private unbindAllWindows(): void {
		for (const controller of this.windowBindings.values()) controller.abort();
		this.windowBindings.clear();
	}

	private eventWindow(event: Event): Window | null {
		const current = event.currentTarget as Window | Document | null;
		if (!current) return null;
		// Document 也有 getSelection，不能仅凭该方法判断；Window 没有 documentElement。
		if ('documentElement' in current) return current.defaultView ?? null;
		return current;
	}

	private scheduleSelectionCheck(win: Window, target: Element | null): void {
		const previousTarget = this.pendingTarget;
		this.clearPending();
		this.pendingWindow = win;
		this.pendingTarget = target ?? previousTarget;
		this.pendingTimer = window.setTimeout(() => {
			const pendingWin = this.pendingWindow;
			const pendingTarget = this.pendingTarget;
			this.pendingTimer = null;
			this.pendingWindow = null;
			this.pendingTarget = null;
			if (!pendingWin) return;
			const selection = getPdfSelection(pendingWin);
			if (!selection) {
				this.maybeWarnScanned(pendingTarget);
				this.cancelAppend();
				this.destroyBubble();
				return;
			}
			if (this.appendState) {
				this.consumeAppend(selection);
				return;
			}
			this.showBubble(selection);
		}, SELECTION_DEBOUNCE_MS);
	}

	private readonly handlePointerUp = (event: MouseEvent): void => {
		// pointerup 的 button 规范为 0；兼容部分合成事件的 undefined/-1，避免静默丢弃。
		if (typeof event.button === 'number' && event.button > 0) return;
		this.pointerPressed = false;
		const win = this.eventWindow(event);
		if (!win) return;
		const target = event.target as Element | null;
		if (target?.closest?.('.pst-bubble, .pst-card')) return;
		this.scheduleSelectionCheck(win, target);
	};

	private readonly handlePointerDown = (event: MouseEvent): void => {
		this.pointerPressed = true;
		this.clearPending();
		const target = event.target as Element | null;
		if (target?.closest?.('.pst-bubble, .pst-card')) return;
		this.destroyBubble();
	};

	private readonly handleSelectionChange = (event: Event): void => {
		// 拖拽过程中 selectionchange 会连续触发；等 pointerup/mouseup 后再统一检查。
		if (this.pointerPressed) return;
		const win = this.eventWindow(event);
		if (win) this.scheduleSelectionCheck(win, null);
	};

	private readonly handlePointerCancel = (): void => {
		this.pointerPressed = false;
	};

	private readonly handleKeyDown = (event: KeyboardEvent): void => {
		if (event.key === 'Escape') this.destroyOverlays();
	};

	private readonly handleViewportChange = (event: Event): void => {
		const win = this.eventWindow(event);
		if (!win || !this.bubble || this.bubble.ownerWindow !== win) return;
		if (this.viewportTimer !== null) window.clearTimeout(this.viewportTimer);
		this.viewportWindow = win;
		this.viewportTimer = window.setTimeout(() => {
			this.viewportTimer = null;
			const viewportWin = this.viewportWindow;
			this.viewportWindow = null;
			if (!viewportWin || !this.bubble || this.bubble.ownerWindow !== viewportWin) return;
			const selection = getPdfSelection(viewportWin);
			if (!selection) {
				this.destroyBubble();
				return;
			}
			this.bubble.reposition(selection.anchorRect);
		}, 60);
	};

	private maybeWarnScanned(target: Element | null): void {
		if (this.scannedNoticeShown) return;
		const container = target?.closest('.pdf-container');
		if (!container) return;
		const page =
			target?.closest('[data-page-number]') ?? container.querySelector('[data-page-number]');
		if (!page || page.querySelector('.textLayer span')) return;
		this.scannedNoticeShown = true;
		new Notice('这个 PDF 没有可选择的文本层（可能是扫描版），暂不支持划词翻译。');
	}

	private showBubble(selection: PdfSelection): void {
		this.destroyBubble();
		logDebug('selection captured', {
			page: selection.page,
			crossPage: selection.crossPage,
			chars: selection.text.length,
			text: selection.text.slice(0, 80),
		});
		this.bubble = new TranslateBubble(
			selection,
			() => {
				void this.translate(selection);
			},
			() => {
				void this.attachSelectionToAssistant(selection);
			},
		);
	}

	private async translate(selection: PdfSelection): Promise<void> {
		this.clearPending();
		this.cancelActiveTranslation();
		this.cancelAppend();
		this.destroyBubble();
		this.destroyCard();

		const pdfFile = this.getActivePdfFile();
		this.translationPdfFile = pdfFile;
		this.currentFragments = [selection.text];
		if (selection.crossPage) {
			new Notice('选区跨页，页码以起始页为准。');
		}

		const card = new TranslationCard(
			{
				page: selection.page,
				original: selection.text,
				engineLabel: previewEngineLabel(this.settings),
				onClose: () => this.destroyCard(),
				onAppend: () => this.beginAppend(),
				onRetranslate: () => {
					void this.retranslateCard();
				},
				...(this.settings.assistantEnabled
					? {
							onExplain: () => {
								const current = this.card;
								if (current) void this.openAssistantForCard(current);
							},
						}
					: {}),
				onUndoAppend: () => this.undoAppend(),
				ownerWindow: selection.ownerWindow,
				ownerDocument: selection.ownerDocument,
				renderMarkdown: (el, markdown) =>
					MarkdownRenderer.render(this.app, markdown, el, '', this.markdownRenderComponent),
				onInsert: (translation) => {
					const current = this.card;
					if (!current) return false;
					return this.insertBlock(
						current.getOriginalText(),
						translation,
						current.getPage(),
						pdfFile,
						current.getEngineLabel(),
					);
				},
			},
			selection.anchorRect,
		);
		this.card = card;
		await this.runCardTranslation(card, selection.text, selection.page, pdfFile, {
			useCache: true,
			recordHistory: true,
		});
	}

	private async runCardTranslation(
		card: TranslationCard,
		text: string,
		page: number | null,
		pdfFile: TFile | null,
		options: { useCache: boolean; recordHistory: boolean },
	): Promise<void> {
		this.cancelActiveTranslation();
		card.setLoading();
		const controller = new AbortController();
		this.activeController = controller;

		try {
			const engine = resolveEngine(this.settings);
			const cacheKey = this.buildCacheKey(engine, text);

			if (options.useCache && this.settings.cacheEnabled) {
				const cached = this.cache?.get(cacheKey);
				if (cached) {
					card.setTranslation(cached.text, {
						engineLabel: cached.engineLabel,
						cached: true,
					});
					if (options.recordHistory) {
						this.recordHistoryText(
							text,
							page,
							cached.text,
							cached.engineLabel,
							pdfFile,
						);
					}
					logDebug('cache hit', cacheKey);
					return;
				}
			}

			const result = await translateText(this.settings, text, {
				signal: controller.signal,
				onChunk: (_delta, full) => {
					if (this.card === card) card.appendChunk(full);
				},
			});
			if (this.card !== card) return;

			card.setTranslation(result.text, { engineLabel: result.engineLabel });
			if (this.settings.cacheEnabled) {
				this.cache?.set(cacheKey, result.text, result.engineLabel);
			}
			if (options.recordHistory) {
				this.recordHistoryText(text, page, result.text, result.engineLabel, pdfFile);
			}
			logDebug('translated', result.engineLabel, `${result.text.length} chars`);
		} catch (error) {
			if (isAbortError(error)) return;
			if (this.card !== card) return;
			const message = error instanceof Error ? error.message : String(error);
			card.setError(message);
			logError('translation failed', error);
		} finally {
			if (this.activeController === controller) this.activeController = null;
		}
	}

	private async retranslateCard(): Promise<void> {
		const card = this.card;
		if (!card) return;
		await this.runCardTranslation(
			card,
			card.getOriginalText(),
			card.getPage(),
			this.translationPdfFile,
			{ useCache: false, recordHistory: false },
		);
	}

	private undoAppend(): void {
		const card = this.card;
		if (!card || this.currentFragments.length <= 1) return;
		this.currentFragments.pop();
		const combined = joinFragments(this.currentFragments);
		card.setOriginal(combined);
		card.setMergedCount(this.currentFragments.length);
		new Notice('已撤销上一次追加，正在重新翻译…');
		void this.runCardTranslation(
			card,
			combined,
			card.getPage(),
			this.translationPdfFile,
			{ useCache: true, recordHistory: false },
		);
	}

	private recordHistoryText(
		text: string,
		page: number | null,
		translation: string,
		engineLabel: string,
		pdfFile: TFile | null,
	): void {
		this.history.add({
			text,
			translation,
			page,
			fileName: pdfFile?.basename ?? '未知文件',
			filePath: pdfFile?.path ?? '',
			engineLabel,
		});
		this.refreshHistoryView();
	}

	private beginAppend(): void {
		const card = this.card;
		if (!card) return;
		if (this.appendState) {
			this.cancelAppend();
			new Notice('已取消追加选区');
			return;
		}

		this.appendState = {
			card,
			page: card.getPage(),
			pdfFile: this.translationPdfFile,
		};
		card.setAppendArmed(true);
		new Notice('请继续选择要合并的文字（可跨栏/跨页），选中后会自动合并翻译。');
	}

	private cancelAppend(): void {
		if (!this.appendState) return;
		this.appendState.card.setAppendArmed(false);
		this.appendState = null;
	}

	private consumeAppend(selection: PdfSelection): void {
		const state = this.appendState;
		if (!state) return;
		this.appendState = null;
		state.card.setAppendArmed(false);

		this.currentFragments = [...this.currentFragments, selection.text];
		const combined = joinFragments(this.currentFragments);
		state.card.setOriginal(combined);
		state.card.setMergedCount(this.currentFragments.length);
		new Notice(`已合并 ${this.currentFragments.length} 段选区，正在重新翻译…`);
		void this.runCardTranslation(
			state.card,
			combined,
			state.page,
			state.pdfFile,
			{ useCache: true, recordHistory: true },
		);
	}

	private buildCacheKey(engine: 'openai' | 'google', text: string): string {
		return TranslationCache.key(
			engine,
			engine === 'openai' ? this.settings.model : '',
			this.settings.targetLang,
			glossarySignature(this.settings.glossary),
			text,
		);
	}

	/**
	 * 找到当前 PDF 选区所属的文件。
	 *
	 * 侧边栏（如译文历史）获得焦点时 activeLeaf 不是 PDF，因此先按 DOM 找选区所在的
	 * PDF 视图，再回退到活跃视图。
	 */
	private getActivePdfFile(): TFile | null {
		const anchor = activeWindow.getSelection()?.anchorNode;
		const element = anchor instanceof Element ? anchor : (anchor?.parentElement ?? null);
		return element ? this.getPdfFileForElement(element) : null;
	}

	private insertBlock(
		original: string,
		translation: string,
		page: number | null,
		pdfFile: TFile | null,
		engineLabel: string,
	): boolean {
		const active = this.app.workspace.getActiveViewOfType(MarkdownView);
		const target = active ?? this.lastMarkdownView;
		if (!target?.file) {
			new Notice('请先打开一篇 Markdown 笔记，再试「记入笔记」。');
			return false;
		}

		try {
			const block = buildTranslationBlock(
				this.app,
				{ original, translation, page, engineLabel, pdfFile },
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

	private async activateHistoryView(): Promise<void> {
		const existing = this.app.workspace.getLeavesOfType(HISTORY_VIEW_TYPE)[0];
		if (existing) {
			await this.app.workspace.revealLeaf(existing);
			return;
		}
		const leaf = this.app.workspace.getRightLeaf(false) ?? this.app.workspace.getLeaf('tab');
		await leaf.setViewState({ type: HISTORY_VIEW_TYPE, active: true });
		await this.app.workspace.revealLeaf(leaf);
	}

	async activateAssistantView(): Promise<AssistantView | null> {
		const existing = this.app.workspace.getLeavesOfType(ASSISTANT_VIEW_TYPE)[0];
		if (existing) {
			await this.app.workspace.revealLeaf(existing);
			return existing.view instanceof AssistantView ? existing.view : null;
		}
		const leaf = this.app.workspace.getRightLeaf(false) ?? this.app.workspace.getLeaf('tab');
		await leaf.setViewState({ type: ASSISTANT_VIEW_TYPE, active: true });
		await this.app.workspace.revealLeaf(leaf);
		return leaf.view instanceof AssistantView ? leaf.view : null;
	}

	private async attachSelectionToAssistant(selection: PdfSelection): Promise<void> {
		const view = await this.activateAssistantView();
		if (!view) return;
		await view.attachSelection(selection.text, selection.page);
	}

	private async openAssistantForCard(card: TranslationCard): Promise<void> {
		const view = await this.activateAssistantView();
		if (!view) return;
		await view.attachSelection(card.getOriginalText(), card.getPage());
	}

	insertAssistantAnswer(question: string, answer: string, pages: number[]): void {
		const active = this.app.workspace.getActiveViewOfType(MarkdownView);
		const target = active ?? this.lastMarkdownView;
		if (!target?.file) {
			new Notice('请先打开一篇 Markdown 笔记，再试「插入笔记」。');
			return;
		}
		const block = buildAssistantBlock(question, answer, pages, this.assistant.snapshot().file);
		try {
			if (active === target) {
				insertBlockAtCursor(target, block);
			} else {
				appendBlockToNote(target, block);
			}
			new Notice('已插入笔记');
		} catch (error) {
			logError('insert assistant answer failed', error);
			new Notice('插入失败，请重试。');
		}
	}

	openPdfPage(page: number): void {
		const targetFile = this.assistant.snapshot().file;
		const leaf = targetFile
			? this.app.workspace
					.getLeavesOfType('pdf')
					.find((item) => (item.view as unknown as { file?: TFile }).file?.path === targetFile.path)
			: this.app.workspace.getLeavesOfType('pdf')[0];
		const view = leaf?.view as unknown as {
			viewer?: { child?: { pdfViewer?: { currentPageNumber?: number } } };
		};
		const pdfViewer = view?.viewer?.child?.pdfViewer;
		if (!pdfViewer) return;
		try {
			pdfViewer.currentPageNumber = page;
		} catch (error) {
			logError('open pdf page failed', error);
		}
	}

	/** 根据 PDF 页面元素反查所属文件（侧边栏聚焦时也可靠）。 */
	getPdfFileForElement(element: Element): TFile | null {
		const container = element.closest('.pdf-container');
		if (!container) return null;
		for (const leaf of this.app.workspace.getLeavesOfType('pdf')) {
			const view = leaf.view as unknown as { containerEl?: HTMLElement; file?: TFile };
			if (view.containerEl?.contains(container) && view.file) return view.file;
		}
		return null;
	}

	private refreshHistoryView(): void {
		for (const leaf of this.app.workspace.getLeavesOfType(HISTORY_VIEW_TYPE)) {
			if (leaf.view instanceof TranslationHistoryView) leaf.view.refresh();
		}
	}

	private cancelActiveTranslation(): void {
		this.activeController?.abort();
		this.activeController = null;
	}

	private destroyBubble(): void {
		this.bubble?.destroy();
		this.bubble = null;
	}

	private destroyCard(): void {
		this.cancelAppend();
		this.cancelActiveTranslation();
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
		this.pendingWindow = null;
		this.pendingTarget = null;
	}
}

function isAbortError(error: unknown): boolean {
	return error instanceof Error && error.name === 'AbortError';
}
