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

	constructor(selection: PdfSelection, onTranslate: () => void, onAsk: () => void) {
		const el = createDiv();
		el.className = 'pst-bubble';

		const translate = createBubbleAction('译', '翻译', onTranslate);
		const ask = createBubbleAction('✦', '提问 AI', onAsk);
		el.append(translate, ask);

		// 阻止 pointerdown 抢走焦点/清除选区，保证 click 能稳定触发。
		el.addEventListener('pointerdown', (event) => event.preventDefault());

		document.body.appendChild(el);
		this.el = el;
		positionBelowAnchor(el, selection.anchorRect);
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

function positionBelowAnchor(el: HTMLElement, anchor: DOMRect): void {
	const width = el.offsetWidth;
	const height = el.offsetHeight;

	let left = anchor.right - width;
	if (left < VIEWPORT_MARGIN) left = anchor.left;
	left = clamp(left, VIEWPORT_MARGIN, window.innerWidth - width - VIEWPORT_MARGIN);

	let top = anchor.bottom + GAP;
	if (top + height > window.innerHeight - VIEWPORT_MARGIN) {
		top = anchor.top - height - GAP;
	}
	top = clamp(top, VIEWPORT_MARGIN, window.innerHeight - height - VIEWPORT_MARGIN);

	el.style.left = `${Math.round(left)}px`;
	el.style.top = `${Math.round(top)}px`;
}

function clamp(value: number, min: number, max: number): number {
	return Math.min(Math.max(value, min), Math.max(min, max));
}
