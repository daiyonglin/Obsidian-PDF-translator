const VIEWPORT_MARGIN = 12;
const GAP = 10;
const CARD_WIDTH = 420;

export interface TranslationCardContext {
	page: number | null;
	original: string;
	engineLabel: string;
}

/**
 * 译文卡片：展示原文、译文、引擎与操作按钮。
 *
 * P1 只实现「复制译文 / 关闭」；「记入笔记」在 P2 加入。
 */
export class TranslationCard {
	readonly el: HTMLDivElement;

	private readonly translationEl: HTMLDivElement;
	private readonly copyButton: HTMLButtonElement;
	private readonly anchor: DOMRect;

	constructor(context: TranslationCardContext, anchor: DOMRect) {
		const el = document.createElement('div');
		el.className = 'pst-card';
		el.style.width = `${CARD_WIDTH}px`;

		el.appendChild(buildHeader(context, () => this.destroy()));

		const body = document.createElement('div');
		body.className = 'pst-card-body';

		const source = document.createElement('div');
		source.className = 'pst-source';
		source.textContent = context.original;
		source.title = '点击展开/收起原文';
		source.addEventListener('click', () => source.classList.toggle('is-expanded'));

		const translation = document.createElement('div');
		translation.className = 'pst-translation pst-loading';
		translation.textContent = '翻译中…';

		body.append(source, translation);
		el.appendChild(body);

		const footer = document.createElement('div');
		footer.className = 'pst-card-foot';

		const copy = document.createElement('button');
		copy.className = 'pst-btn';
		copy.type = 'button';
		copy.textContent = '复制译文';
		copy.disabled = true;
		copy.addEventListener('click', () => {
			const text = this.getTranslation();
			if (text) void copyText(copy, text);
		});

		const hint = document.createElement('span');
		hint.className = 'pst-foot-note';
		hint.textContent = 'Esc 关闭';

		footer.append(copy, hint);
		el.appendChild(footer);

		document.body.appendChild(el);
		this.el = el;
		this.translationEl = translation;
		this.copyButton = copy;
		this.anchor = anchor;
		positionCard(el, anchor);
	}

	setTranslation(text: string): void {
		this.translationEl.classList.remove('pst-loading', 'pst-error');
		this.translationEl.textContent = text;
		this.copyButton.disabled = false;
		positionCard(this.el, this.anchor);
	}

	setError(message: string): void {
		this.translationEl.classList.remove('pst-loading');
		this.translationEl.classList.add('pst-error');
		this.translationEl.textContent = message;
		this.copyButton.disabled = true;
	}

	destroy(): void {
		this.el.remove();
	}

	contains(target: EventTarget | null): boolean {
		return target instanceof Node && this.el.contains(target);
	}

	private getTranslation(): string {
		if (this.translationEl.classList.contains('pst-error')) return '';
		return this.translationEl.classList.contains('pst-loading')
			? ''
			: (this.translationEl.textContent ?? '');
	}
}

function buildHeader(context: TranslationCardContext, onClose: () => void): HTMLDivElement {
	const head = document.createElement('div');
	head.className = 'pst-card-head';

	const glyph = document.createElement('span');
	glyph.className = 'pst-card-glyph';
	glyph.textContent = '译';

	const title = document.createElement('span');
	title.className = 'pst-card-title';
	title.textContent = '译文';

	const meta = document.createElement('span');
	meta.className = 'pst-card-meta';
	meta.textContent = [
		context.page ? `p.${context.page}` : '页码未知',
		`${context.original.length} 字符`,
		context.engineLabel,
	].join(' · ');

	const spacer = document.createElement('span');
	spacer.className = 'pst-spacer';

	const close = document.createElement('button');
	close.className = 'pst-icon-btn';
	close.type = 'button';
	close.setAttribute('aria-label', '关闭译文卡片');
	close.textContent = '×';
	close.addEventListener('click', onClose);

	head.append(glyph, title, meta, spacer, close);
	return head;
}

function positionCard(el: HTMLElement, anchor: DOMRect): void {
	const width = el.offsetWidth || CARD_WIDTH;
	const height = el.offsetHeight;

	let left = anchor.right + GAP;
	if (left + width > window.innerWidth - VIEWPORT_MARGIN) {
		left = anchor.left - width - GAP;
	}
	left = clamp(left, VIEWPORT_MARGIN, window.innerWidth - width - VIEWPORT_MARGIN);

	let top = anchor.bottom + GAP;
	if (top + height > window.innerHeight - VIEWPORT_MARGIN) {
		top = anchor.top - height - GAP;
	}
	top = clamp(top, VIEWPORT_MARGIN, window.innerHeight - height - VIEWPORT_MARGIN);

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
