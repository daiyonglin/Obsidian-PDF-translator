import { ItemView, Notice, WorkspaceLeaf, setIcon } from 'obsidian';

import type PdfTranslatorPlugin from '../main';
import { extractPageParagraphs, getVisiblePdfPage } from '../pdf/page';
import type { PageParagraph } from '../pdf/page';

export const BILINGUAL_VIEW_TYPE = 'pst-bilingual';

interface ParagraphState {
	status: 'idle' | 'loading' | 'done' | 'error';
	text?: string;
	engineLabel?: string;
	cached?: boolean;
	error?: string;
}

/** 右侧边栏：当前 PDF 页的双语对照。 */
export class BilingualView extends ItemView {
	private readonly plugin: PdfTranslatorPlugin;

	private paragraphs: PageParagraph[] = [];
	private states = new Map<string, ParagraphState>();
	private itemElements = new Map<string, { translation: HTMLElement; copy: HTMLButtonElement }>();
	private pageKey = '';
	private pageLabel = '';
	private controller: AbortController | null = null;
	private retryTimer: number | null = null;
	private retryCount = 0;

	private listEl: HTMLDivElement | null = null;
	private statusEl: HTMLDivElement | null = null;
	private pageEl: HTMLSpanElement | null = null;
	private translateButton: HTMLButtonElement | null = null;
	private stopButton: HTMLButtonElement | null = null;

	constructor(leaf: WorkspaceLeaf, plugin: PdfTranslatorPlugin) {
		super(leaf);
		this.plugin = plugin;
	}

	getViewType(): string {
		return BILINGUAL_VIEW_TYPE;
	}

	getDisplayText(): string {
		return '双语对照';
	}

	getIcon(): string {
		return 'columns-2';
	}

	async onOpen(): Promise<void> {
		this.buildShell();
		this.refresh();
	}

	async onClose(): Promise<void> {
		this.cancel();
		this.clearRetry();
	}

	/** 页面变化时由插件调用。 */
	syncPage(): void {
		const info = getVisiblePdfPage();
		if (!info) {
			if (this.pageKey !== '') {
				this.pageKey = '';
				this.renderEmpty('打开一篇 PDF 后，这里会显示当前页的双语对照。');
			}
			return;
		}

		const paragraphs = extractPageParagraphs(info.pageEl);
		if (paragraphs.length === 0) {
			// 页面刚打开时文本层可能还没渲染完成，稍后重试。
			this.renderEmpty('正在读取当前页文字…');
			this.pageKey = '';
			this.scheduleRetry();
			return;
		}

		const signature = `${info.pageNumber}|${paragraphs.map((paragraph) => paragraph.id).join(',')}`;
		if (signature === this.pageKey) return;

		this.clearRetry();
		this.cancel();
		this.pageKey = signature;
		this.paragraphs = paragraphs;
		this.states = new Map();
		this.renderParagraphs();
		this.updatePageLabel(info.pageNumber, info.pageEl);
	}

	private scheduleRetry(): void {
		if (this.retryTimer !== null || this.retryCount >= 6) return;
		this.retryCount += 1;
		this.retryTimer = window.setTimeout(() => {
			this.retryTimer = null;
			this.syncPage();
		}, 700);
	}

	private clearRetry(): void {
		if (this.retryTimer !== null) {
			window.clearTimeout(this.retryTimer);
			this.retryTimer = null;
		}
		this.retryCount = 0;
	}

	/** 强制重新提取（例如 PDF 缩放后）。 */
	refresh(): void {
		this.pageKey = '';
		this.syncPage();
	}

	private buildShell(): void {
		const root = this.contentEl;
		root.empty();
		root.addClass('pst-bilingual');

		const header = root.createDiv({ cls: 'pst-bilingual-header' });
		const title = header.createDiv({ cls: 'pst-bilingual-title', text: '双语对照' });
		this.pageEl = title.createSpan({ cls: 'pst-bilingual-page' });

		const actions = header.createDiv({ cls: 'pst-bilingual-actions' });

		const refresh = actions.createEl('button', {
			cls: 'pst-icon-btn',
			attr: { 'aria-label': '重新提取当前页' },
		});
		setIcon(refresh, 'refresh-cw');
		refresh.addEventListener('click', () => {
			this.refresh();
		});

		this.translateButton = actions.createEl('button', {
			cls: 'pst-btn pst-btn-primary',
			text: '翻译本页',
		});
		this.translateButton.addEventListener('click', () => {
			void this.translateAll();
		});

		this.stopButton = actions.createEl('button', {
			cls: 'pst-btn',
			text: '停止',
		});
		this.stopButton.disabled = true;
		this.stopButton.addEventListener('click', () => {
			this.cancel();
		});

		this.statusEl = root.createDiv({ cls: 'pst-bilingual-status', text: '' });
		this.listEl = root.createDiv({ cls: 'pst-bilingual-list' });
	}

	private renderEmpty(message: string): void {
		if (!this.listEl) return;
		this.listEl.empty();
		this.listEl.createDiv({ cls: 'pst-bilingual-empty', text: message });
		this.setStatus('');
		if (this.pageEl) this.pageEl.setText('');
	}

	private renderParagraphs(): void {
		const list = this.listEl;
		if (!list) return;
		list.empty();
		this.itemElements.clear();

		if (this.paragraphs.length === 0) {
			this.renderEmpty('这一页没有可提取的文字（可能是扫描版）。');
			return;
		}

		for (const paragraph of this.paragraphs) {
			const item = document.createElement('div');
			item.className = `pst-bilingual-item is-${paragraph.kind}`;

			const original = document.createElement('div');
			original.className = 'pst-bilingual-original';
			original.textContent = paragraph.text;

			const translation = document.createElement('div');
			translation.className = 'pst-bilingual-translation is-idle';
			translation.textContent = '未翻译';

			const footer = document.createElement('div');
			footer.className = 'pst-bilingual-item-foot';
			const copy = document.createElement('button');
			copy.className = 'pst-btn';
			copy.textContent = '复制';
			copy.disabled = true;
			copy.addEventListener('click', () => {
				const state = this.states.get(paragraph.id);
				if (state?.text) {
					void navigator.clipboard.writeText(state.text).then(
						() => new Notice('已复制译文'),
						() => new Notice('复制失败'),
					);
				}
			});
			footer.appendChild(copy);

			item.append(original, translation, footer);
			list.appendChild(item);
			this.itemElements.set(paragraph.id, { translation, copy });
		}

		this.updateStatus();
	}

	private updatePageLabel(pageNumber: number, pageEl: HTMLElement): void {
		if (!this.pageEl) return;
		const file = this.plugin.getPdfFileForElement(pageEl);
		this.pageLabel = file ? `${file.basename} · p.${pageNumber}` : `p.${pageNumber}`;
		this.pageEl.setText(`p.${pageNumber}`);
		this.pageEl.title = this.pageLabel;
	}

	private async translateAll(): Promise<void> {
		if (this.controller) return;
		if (this.paragraphs.length === 0) {
			new Notice('当前页没有可翻译的段落');
			return;
		}

		const controller = new AbortController();
		this.controller = controller;
		this.setBusy(true);

		try {
			for (const paragraph of this.paragraphs) {
				if (controller.signal.aborted) break;
				const existing = this.states.get(paragraph.id);
				if (existing?.status === 'done') continue;

				this.updateParagraphState(paragraph.id, { status: 'loading' });
				try {
					const result = await this.plugin.translateCached(paragraph.text, controller.signal);
					if (controller.signal.aborted) break;
					this.updateParagraphState(paragraph.id, {
						status: 'done',
						text: result.text,
						engineLabel: result.engineLabel,
						cached: result.cached,
					});
				} catch (error) {
					if (isAbortError(error)) break;
					const message = error instanceof Error ? error.message : String(error);
					this.updateParagraphState(paragraph.id, { status: 'error', error: message });
					// 免费接口被限流时继续尝试后续段落没有意义。
					if (/429|频繁|限流/.test(message)) break;
				}
			}
		} finally {
			if (this.controller === controller) {
				this.controller = null;
				this.setBusy(false);
			}
		}
	}

	private updateParagraphState(id: string, state: ParagraphState): void {
		this.states.set(id, state);
		const elements = this.itemElements.get(id);
		if (!elements) return;
		const { translation, copy } = elements;
		translation.className = 'pst-bilingual-translation';

		switch (state.status) {
			case 'loading':
				translation.classList.add('is-loading');
				translation.textContent = '翻译中…';
				copy.disabled = true;
				break;
			case 'done':
				translation.classList.add('is-done');
				translation.textContent = state.text ?? '';
				copy.disabled = !state.text;
				break;
			case 'error':
				translation.classList.add('is-error');
				translation.textContent = state.error ?? '翻译失败';
				copy.disabled = true;
				break;
			default:
				translation.classList.add('is-idle');
				translation.textContent = '未翻译';
				copy.disabled = true;
		}
		this.updateStatus();
	}

	private updateStatus(): void {
		const done = this.paragraphs.filter(
			(paragraph) => this.states.get(paragraph.id)?.status === 'done',
		).length;
		const total = this.paragraphs.length;
		const engine = [...this.states.values()].find((state) => state.engineLabel)?.engineLabel;
		const parts = [`已翻译 ${done}/${total}`];
		if (engine) parts.push(engine);
		this.setStatus(parts.join(' · '));
	}

	private setStatus(text: string): void {
		if (this.statusEl) this.statusEl.setText(text);
	}

	private setBusy(busy: boolean): void {
		if (this.translateButton) {
			this.translateButton.disabled = busy;
			this.translateButton.setText(busy ? '翻译中…' : '翻译本页');
		}
		if (this.stopButton) this.stopButton.disabled = !busy;
	}

	private cancel(): void {
		this.controller?.abort();
		this.controller = null;
		this.setBusy(false);
	}
}

function isAbortError(error: unknown): boolean {
	return error instanceof Error && error.name === 'AbortError';
}
