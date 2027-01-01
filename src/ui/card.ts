import { setIcon } from 'obsidian';

import { containsMathDelimiters, normalizeMathDelimiters } from '../utils/text';

const VIEWPORT_MARGIN = 12;
const GAP = 10;
const CARD_WIDTH = 420;

export interface TranslationCardContext {
	page: number | null;
	original: string;
	engineLabel: string;
	/** 「记入笔记」回调；返回 false 表示没有可用笔记。 */
	onInsert?: (translation: string) => Promise<boolean> | boolean;
	/** 「追加选区」回调：进入/退出合并模式。 */
	onAppend?: () => void;
	/** 重新翻译当前原文。 */
	onRetranslate?: () => void;
	/** 让右侧阅读助手讲解当前原文。 */
	onExplain?: () => void;
	/** 撤销上一次追加。 */
	onUndoAppend?: () => void;
	/** 关闭卡片。 */
	onClose?: () => void;
	/** 使用 Obsidian Markdown/MathJax 渲染含公式的原文或译文。 */
	renderMarkdown?: (el: HTMLElement, markdown: string) => Promise<void> | void;
	/** 选区所在窗口；popout PDF 窗口下用于卡片定位、拖拽与动画帧。 */
	ownerWindow?: Window;
	/** 选区所在 document；popout PDF 窗口下用于挂载卡片。 */
	ownerDocument?: Document;
}

interface SetTranslationOptions {
	engineLabel?: string;
	cached?: boolean;
}

/**
 * 译文卡片：展示原文、译文、引擎与操作按钮。
 *
 * - 标题栏可拖动，避免遮挡正文；双击标题栏恢复默认位置；
 * - 「记入笔记」「复制译文」在拿到译文后可用。
 */
export class TranslationCard {
	readonly el: HTMLDivElement;

	private readonly context: TranslationCardContext;
	private readonly anchor: DOMRect;
	private readonly ownerWindow: Window;
	private readonly ownerDocument: Document;
	private readonly translationEl: HTMLDivElement;
	private readonly sourceEl: HTMLDivElement;
	private readonly metaEl: HTMLSpanElement;
	private readonly copyButton: HTMLButtonElement;
	private readonly insertButton: HTMLButtonElement | null;
	private readonly appendButton: HTMLButtonElement | null;
	private readonly undoButton: HTMLButtonElement | null;
	private readonly retranslateButton: HTMLButtonElement | null;

	private currentTranslation = '';
	private currentEngineLabel: string;
	private originalText: string;
	private mergedCount = 0;
	private positionLocked = false;
	private dragAbort: AbortController | null = null;
	private pendingChunk: string | null = null;
	private chunkFrame: number | null = null;

	constructor(context: TranslationCardContext, anchor: DOMRect) {
		this.context = context;
		this.anchor = anchor;
		this.ownerWindow = context.ownerWindow ?? window;
		this.ownerDocument = context.ownerDocument ?? this.ownerWindow.document;
		this.currentEngineLabel = context.engineLabel;
		this.originalText = context.original;

		const el = createDiv();
		el.className = 'pst-card';

		const { head, metaEl, undoButton, retranslateButton } = buildHeader(context);
		this.metaEl = metaEl;
		this.undoButton = undoButton;
		this.retranslateButton = retranslateButton;
		el.appendChild(head);
		this.attachDrag(head);

		const body = createDiv();
		body.className = 'pst-card-body';

		const source = createDiv();
		source.className = 'pst-source';
		source.textContent = context.original;
		source.title = '点击展开/收起原文';
		source.addEventListener('click', () => source.classList.toggle('is-expanded'));

		const translation = createDiv();
		translation.className = 'pst-translation pst-loading';
		translation.textContent = '翻译中…';

		body.append(source, translation);
		el.appendChild(body);

		const footer = createDiv();
		footer.className = 'pst-card-foot';

		if (context.onInsert) {
			const insert = createEl('button');
			insert.className = 'pst-btn pst-btn-primary';
			insert.type = 'button';
			insert.textContent = '记入笔记';
			insert.disabled = true;
			insert.addEventListener('click', () => {
				void this.handleInsert(insert);
			});
			footer.appendChild(insert);
			this.insertButton = insert;
		} else {
			this.insertButton = null;
		}

		const copy = createEl('button');
		copy.className = 'pst-btn';
		copy.type = 'button';
		copy.textContent = '复制译文';
		copy.disabled = true;
		copy.addEventListener('click', () => {
			if (this.currentTranslation) void copyText(copy, this.currentTranslation);
		});
		footer.appendChild(copy);
		this.copyButton = copy;

		if (context.onAppend) {
			const append = createEl('button');
			append.className = 'pst-btn';
			append.type = 'button';
			append.textContent = '追加选区';
			append.disabled = true;
			append.addEventListener('click', () => this.context.onAppend?.());
			footer.insertBefore(append, copy);
			this.appendButton = append;
		} else {
			this.appendButton = null;
		}

		const hint = createSpan();
		hint.className = 'pst-foot-note';
		hint.textContent = 'Esc 关闭';
		footer.appendChild(hint);

		el.appendChild(footer);

		this.ownerDocument.body.appendChild(el);
		this.el = el;
		this.translationEl = translation;
		this.sourceEl = source;
		void this.renderContent(source, context.original);
		positionCard(el, anchor);
	}

	/** 流式输出：按动画帧批量更新，避免每个 token 都触发一次重排。 */
	appendChunk(text: string): void {
		if (!text) return;
		this.pendingChunk = text;
		if (this.chunkFrame !== null) return;
		this.chunkFrame = this.ownerWindow.requestAnimationFrame(() => {
			this.chunkFrame = null;
			const value = this.pendingChunk;
			this.pendingChunk = null;
			if (value === null) return;
			this.translationEl.classList.remove('pst-loading');
			this.translationEl.classList.remove('is-math-rendered');
			this.translationEl.classList.add('pst-streaming');
			this.translationEl.textContent = value;
		});
	}

	setTranslation(text: string, options?: SetTranslationOptions): void {
		this.cancelChunkFrame();
		this.translationEl.classList.remove('pst-streaming');
		this.currentTranslation = normalizeMathDelimiters(text);
		if (options?.engineLabel) this.currentEngineLabel = options.engineLabel;

		this.translationEl.classList.remove('pst-loading', 'pst-error');
		void this.renderContent(this.translationEl, text);
		this.copyButton.disabled = false;
		if (this.insertButton) this.insertButton.disabled = false;
		if (this.appendButton) {
			this.appendButton.disabled = false;
			this.setAppendArmed(false);
		}
		this.setHeaderBusy(false);
		this.updateMeta(options?.cached === true);

		if (!this.positionLocked) positionCard(this.el, this.anchor, this.ownerWindow);
	}

	setLoading(): void {
		this.currentTranslation = '';
		this.translationEl.className = 'pst-translation pst-loading';
		this.translationEl.classList.remove('is-math-rendered');
		this.translationEl.textContent = '翻译中…';
		this.copyButton.disabled = true;
		if (this.insertButton) this.insertButton.disabled = true;
		if (this.appendButton) {
			this.appendButton.disabled = true;
			this.setAppendArmed(false);
		}
		this.setHeaderBusy(true);
	}

	setError(message: string): void {
		this.cancelChunkFrame();
		this.currentTranslation = '';
		this.translationEl.classList.remove('pst-loading');
		this.translationEl.classList.remove('is-math-rendered');
		this.translationEl.classList.add('pst-error');
		this.translationEl.textContent = message;
		this.copyButton.disabled = true;
		if (this.insertButton) this.insertButton.disabled = true;
		if (this.appendButton) this.appendButton.disabled = true;
		this.setHeaderBusy(false);
	}

	/** 更新合并后的原文（追加选区用）。 */
	setOriginal(text: string): void {
		this.originalText = text;
		void this.renderContent(this.sourceEl, text);
		this.updateMeta(false);
	}

	/**
	 * 仅在出现公式时改用 Obsidian 的 Markdown/MathJax 渲染；普通译文继续用纯文本，
	 * 避免把模型输出里的普通符号误当成 Markdown。
	 */
	private async renderContent(el: HTMLElement, text: string): Promise<void> {
		const normalized = normalizeMathDelimiters(text);
		if (!this.context.renderMarkdown || !containsMathDelimiters(normalized)) {
			el.classList.remove('is-math-rendered');
			el.textContent = normalized;
			return;
		}
		el.classList.add('is-math-rendered');
		el.textContent = '';
		try {
			await this.context.renderMarkdown(el, normalized);
		} catch {
			el.classList.remove('is-math-rendered');
			el.textContent = normalized;
		}
	}

	/** 显示「合并了 N 段」。 */
	setMergedCount(count: number): void {
		this.mergedCount = count;
		if (this.undoButton) this.undoButton.classList.toggle('pst-hidden', count <= 1);
		this.updateMeta(false);
	}

	/** 追加模式：按钮变为「选择中…」。 */
	setAppendArmed(armed: boolean): void {
		if (!this.appendButton) return;
		this.appendButton.classList.toggle('is-armed', armed);
		this.appendButton.textContent = armed ? '选择中…' : '追加选区';
	}

	getOriginalText(): string {
		return this.originalText;
	}

	getPage(): number | null {
		return this.context.page;
	}

	getEngineLabel(): string {
		return this.currentEngineLabel;
	}

	private setHeaderBusy(busy: boolean): void {
		if (this.retranslateButton) this.retranslateButton.disabled = busy;
		if (this.undoButton) this.undoButton.disabled = busy;
	}

	getTranslation(): string {
		return this.currentTranslation;
	}

	contains(target: EventTarget | null): boolean {
		return target instanceof Node && this.el.contains(target);
	}

	destroy(): void {
		this.cancelChunkFrame();
		this.dragAbort?.abort();
		this.dragAbort = null;
		this.el.remove();
	}

	private cancelChunkFrame(): void {
		if (this.chunkFrame !== null) {
			cancelAnimationFrame(this.chunkFrame);
			this.chunkFrame = null;
		}
		this.pendingChunk = null;
	}

	private updateMeta(cached: boolean): void {
		const pageLabel = this.context.page ? `p.${this.context.page}` : '页码未知';
		const parts = [pageLabel, `${this.originalText.length} 字符`, this.currentEngineLabel];
		if (this.mergedCount > 1) parts.push(`合并 ${this.mergedCount} 段`);
		if (cached) parts.push('缓存');
		this.metaEl.textContent = parts.join(' · ');
	}

	private async handleInsert(button: HTMLButtonElement): Promise<void> {
		const translation = this.currentTranslation;
		if (!translation || !this.context.onInsert) return;

		button.disabled = true;
		button.textContent = '记入中…';
		let ok = false;
		try {
			ok = await this.context.onInsert(translation);
		} catch {
			ok = false;
		}
		button.textContent = ok ? '已记入' : '未记入';
		this.ownerWindow.setTimeout(() => {
			button.textContent = '记入笔记';
			button.disabled = !this.currentTranslation;
		}, 1600);
	}

	private attachDrag(head: HTMLDivElement): void {
		head.addEventListener('pointerdown', (event: PointerEvent) => {
			if (event.button !== 0) return;
			const target = event.target as Element | null;
			if (target?.closest('button')) return;

			event.preventDefault();
			const rect = this.el.getBoundingClientRect();
			const offsetX = event.clientX - rect.left;
			const offsetY = event.clientY - rect.top;
			this.positionLocked = true;
			this.el.classList.add('is-dragging');

			this.dragAbort?.abort();
			const controller = new AbortController();
			this.dragAbort = controller;

			const onMove = (moveEvent: PointerEvent): void => {
				const width = this.el.offsetWidth;
				const height = this.el.offsetHeight;
				const left = clamp(
					moveEvent.clientX - offsetX,
					VIEWPORT_MARGIN,
					this.ownerWindow.innerWidth - width - VIEWPORT_MARGIN,
				);
				const top = clamp(
					moveEvent.clientY - offsetY,
					VIEWPORT_MARGIN,
					this.ownerWindow.innerHeight - height - VIEWPORT_MARGIN,
				);
				this.el.style.left = `${Math.round(left)}px`;
				this.el.style.top = `${Math.round(top)}px`;
			};
			const onUp = (): void => {
				this.el.classList.remove('is-dragging');
				this.dragAbort = null;
				controller.abort();
			};

			this.ownerWindow.addEventListener('pointermove', onMove, { signal: controller.signal });
			this.ownerWindow.addEventListener('pointerup', onUp, { signal: controller.signal, once: true });
		});

		// 双击标题栏恢复默认位置。
		head.addEventListener('dblclick', () => {
			this.positionLocked = false;
			positionCard(this.el, this.anchor, this.ownerWindow);
		});
	}
}

function buildHeader(context: TranslationCardContext): {
	head: HTMLDivElement;
	metaEl: HTMLSpanElement;
	undoButton: HTMLButtonElement | null;
	retranslateButton: HTMLButtonElement | null;
} {
	const head = createDiv();
	head.className = 'pst-card-head';

	const glyph = createSpan();
	glyph.className = 'pst-card-glyph';
	glyph.textContent = '译';

	const title = createSpan();
	title.className = 'pst-card-title';
	title.textContent = '译文';

	const meta = createSpan();
	meta.className = 'pst-card-meta';
	meta.textContent = [
		context.page ? `p.${context.page}` : '页码未知',
		`${context.original.length} 字符`,
		context.engineLabel,
	].join(' · ');

	const spacer = createSpan();
	spacer.className = 'pst-spacer';

	const explainButton = context.onExplain
		? createHeaderButton('sparkles', '加入提问', context.onExplain)
		: null;

	const undoButton = context.onUndoAppend
		? createHeaderButton('undo-2', '撤销上一次追加', context.onUndoAppend)
		: null;
	if (undoButton) undoButton.classList.add('pst-hidden');

	const retranslateButton = context.onRetranslate
		? createHeaderButton('refresh-cw', '重新翻译', context.onRetranslate)
		: null;

	const close = createHeaderButton('x', '关闭译文卡片', () => context.onClose?.());

	head.append(glyph, title, meta, spacer);
	if (explainButton) head.appendChild(explainButton);
	if (undoButton) head.appendChild(undoButton);
	if (retranslateButton) head.appendChild(retranslateButton);
	head.appendChild(close);

	return { head, metaEl: meta, undoButton, retranslateButton };
}

function createHeaderButton(
	icon: string,
	label: string,
	onClick: () => void,
): HTMLButtonElement {
	const button = createEl('button');
	button.className = 'pst-icon-btn';
	button.type = 'button';
	button.setAttribute('aria-label', label);
	button.title = label;
	setIcon(button, icon);
	button.addEventListener('click', onClick);
	return button;
}

function positionCard(el: HTMLElement, anchor: DOMRect, win: Window = window): void {
	const width = el.offsetWidth || CARD_WIDTH;
	const height = el.offsetHeight;

	let left = anchor.right + GAP;
	if (left + width > win.innerWidth - VIEWPORT_MARGIN) {
		left = anchor.left - width - GAP;
	}
	left = clamp(left, VIEWPORT_MARGIN, win.innerWidth - width - VIEWPORT_MARGIN);

	let top = anchor.bottom + GAP;
	if (top + height > win.innerHeight - VIEWPORT_MARGIN) {
		top = anchor.top - height - GAP;
	}
	top = clamp(top, VIEWPORT_MARGIN, win.innerHeight - height - VIEWPORT_MARGIN);

	el.style.left = `${Math.round(left)}px`;
	el.style.top = `${Math.round(top)}px`;
}

async function copyText(button: HTMLButtonElement, text: string): Promise<void> {
	try {
		await navigator.clipboard.writeText(text);
		const original = button.textContent;
		button.textContent = '已复制';
		window.setTimeout(() => {
			button.textContent = original;
		}, 1200);
	} catch {
		button.textContent = '复制失败';
	}
}

function clamp(value: number, min: number, max: number): number {
	return Math.min(Math.max(value, min), Math.max(min, max));
}
