import { Notice, Plugin } from 'obsidian';

import { getPdfSelection } from './pdf/selection';
import { PdfTranslatorSettingTab } from './settings';
import { translateSelection } from './translate/engine';
import { DEFAULT_SETTINGS } from './types';
import type { PdfSelection, PdfTranslatorSettings } from './types';
import { TranslateBubble } from './ui/bubble';
import { TranslationCard } from './ui/card';
import { logDebug, logError } from './utils/log';

const SELECTION_DEBOUNCE_MS = 80;

/**
 * PDF 划词翻译。
 *
 * P1 目标：验证「PDF 选区 → 页码/坐标 → 翻译 → 卡片」链路。
 */
export default class PdfTranslatorPlugin extends Plugin {
	settings: PdfTranslatorSettings = { ...DEFAULT_SETTINGS };

	private bubble: TranslateBubble | null = null;
	private card: TranslationCard | null = null;
	private pendingTimer: number | null = null;

	async onload(): Promise<void> {
		await this.loadSettings();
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

		logDebug('loaded', this.manifest.version);
	}

	onunload(): void {
		this.clearPending();
		this.destroyOverlays();
		logDebug('unloaded');
	}

	async loadSettings(): Promise<void> {
		this.settings = Object.assign(
			{},
			DEFAULT_SETTINGS,
			(await this.loadData()) as Partial<PdfTranslatorSettings>,
		);
	}

	async saveSettings(): Promise<void> {
		await this.saveData(this.settings);
	}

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

		const engineLabel = this.settings.apiKey.trim()
			? `DeepSeek · ${this.settings.model}`
			: 'Google 免费翻译';
		const card = new TranslationCard(
			{ page: selection.page, original: selection.text, engineLabel },
			selection.anchorRect,
		);
		this.card = card;

		try {
			const result = await translateSelection(this.settings, selection.text);
			if (this.card !== card) return;
			card.setTranslation(result.text);
			logDebug('translated', result.engine, `${result.text.length} chars`);
		} catch (error) {
			if (this.card !== card) return;
			const message = error instanceof Error ? error.message : String(error);
			card.setError(message);
			logError('translation failed', error);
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
