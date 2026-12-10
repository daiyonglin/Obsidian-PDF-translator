import type { PdfSelection } from '../types';

const VIEWPORT_MARGIN = 12;
const GAP = 8;

/**
 * 选区旁的「翻译」气泡。
 *
 * 使用 `position: fixed` 挂在 body 上，避免被 PDF 容器的 overflow 裁剪。
 */
export class TranslateBubble {
	readonly el: HTMLDivElement;

	constructor(selection: PdfSelection, onTranslate: () => void) {
		const el = document.createElement('div');
		el.className = 'pst-bubble';
		el.setAttribute('role', 'button');
		el.setAttribute('aria-label', '翻译选中的文本');

		const glyph = document.createElement('span');
		glyph.className = 'pst-bubble-glyph';
		glyph.textContent = '译';

		const label = document.createElement('span');
		label.textContent = '翻译';

		const kbd = document.createElement('span');
		kbd.className = 'pst-bubble-kbd';
		kbd.textContent = 'Ctrl+Shift+Y';

		el.append(glyph, label, kbd);

		// 阻止 pointerdown 抢走焦点/清除选区，保证 click 能稳定触发。
		el.addEventListener('pointerdown', (event) => event.preventDefault());
		el.addEventListener('click', (event) => {
			event.preventDefault();
			event.stopPropagation();
			onTranslate();
		});

		document.body.appendChild(el);
		this.el = el;
		positionBelowAnchor(el, selection.anchorRect);
	}

	destroy(): void {
		this.el.remove();
	}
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
