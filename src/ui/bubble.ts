import type { PdfSelection } from '../types';

const VIEWPORT_MARGIN = 12;
const GAP = 8;

/**
 * 选区旁的「翻译 / 提问 AI」气泡。
 *
 * 使用 `position: fixed` 挂在 body 上，避免被 PDF 容器的 overflow 裁剪。
 */
export class TranslateBubble {
	readonly el: HTMLDivElement;
	readonly ownerWindow: Window;
	private readonly ownerDocument: Document;

	constructor(selection: PdfSelection, onTranslate: () => void, onAsk: () => void) {
		const win = selection.ownerWindow ?? window;
		const doc = selection.ownerDocument ?? win.document;
		this.ownerWindow = win;
		this.ownerDocument = doc;
		const el = createDiv();
		el.className = 'pst-bubble';

		const translate = createBubbleAction('译', '翻译', onTranslate);
		const ask = createBubbleAction('✦', '提问 AI', onAsk);
		el.append(translate, ask);

		// 阻止 pointerdown 抢走焦点/清除选区，保证 click 能稳定触发。
		el.addEventListener('pointerdown', (event) => event.preventDefault());

		doc.body.appendChild(el);
		this.el = el;
		positionBelowAnchor(el, selection.anchorRect, win);
	}

	/** 滚动后让气泡跟随仍可见的选区，而不是立即销毁。 */
	reposition(anchorRect: DOMRect): void {
		positionBelowAnchor(this.el, anchorRect, this.ownerWindow);
	}

	destroy(): void {
		this.el.remove();
	}
}

function createBubbleAction(glyphText: string, labelText: string, onClick: () => void): HTMLButtonElement {
	const button = createEl('button');
	button.className = 'pst-bubble-action';
	button.type = 'button';

	const glyph = createSpan();
	glyph.className = 'pst-bubble-glyph';
	glyph.textContent = glyphText;

	const label = createSpan();
	label.textContent = labelText;
	button.append(glyph, label);

	button.addEventListener('click', (event) => {
		event.preventDefault();
		event.stopPropagation();
		onClick();
	});
	return button;
}

function positionBelowAnchor(el: HTMLElement, anchor: DOMRect, win: Window = window): void {
	const width = el.offsetWidth;
	const height = el.offsetHeight;

	let left = anchor.right - width;
	if (left < VIEWPORT_MARGIN) left = anchor.left;
	left = clamp(left, VIEWPORT_MARGIN, win.innerWidth - width - VIEWPORT_MARGIN);

	let top = anchor.bottom + GAP;
	if (top + height > win.innerHeight - VIEWPORT_MARGIN) {
		top = anchor.top - height - GAP;
	}
	top = clamp(top, VIEWPORT_MARGIN, win.innerHeight - height - VIEWPORT_MARGIN);

	el.style.left = `${Math.round(left)}px`;
	el.style.top = `${Math.round(top)}px`;
}

function clamp(value: number, min: number, max: number): number {
	return Math.min(Math.max(value, min), Math.max(min, max));
}
