import type { PdfSelection } from '../types';

/** Obsidian PDF 视图容器的候选选择器（不同版本/嵌入场景可能不同）。 */
const PDF_CONTAINER_SELECTORS = ['.pdf-container', '.pdf-viewer', '.pdf-embed', '.pdf-embed-container'];

/** PDF.js 页面元素上记录页码的属性。 */
const PAGE_ATTRIBUTE = 'data-page-number';

const MIN_TEXT_LENGTH = 2;
const MAX_TEXT_LENGTH = 2000;

/**
 * 读取当前 PDF 视图中的选区。
 *
 * 只在选区起点位于 PDF 容器内时返回结果，避免影响 Markdown 编辑器的正常选择。
 */
export function getPdfSelection(win?: Window): PdfSelection | null {
	// 事件回调传入发生选区的具体窗口；命令/快捷键则优先当前焦点窗口，再回退主窗口。
	const candidates: Window[] = win
		? [win]
		: [...new Set([activeWindow, window].filter((candidate): candidate is Window => !!candidate))];
	for (const candidate of candidates) {
		const result = readPdfSelection(candidate);
		if (result) return result;
	}
	return null;
}

function readPdfSelection(win: Window): PdfSelection | null {
	const doc = win.document;
	const selection = win.getSelection();
	if (!selection || selection.isCollapsed || selection.rangeCount === 0) return null;

	const range = selection.getRangeAt(0);
	const startEl = toElement(range.startContainer);
	if (!startEl) return null;

	const pageEl = startEl.closest(`[${PAGE_ATTRIBUTE}]`);
	const container = pageEl ?? startEl.closest(PDF_CONTAINER_SELECTORS.join(','));
	if (!container) return null;

	const text = normalizeSelectedText(selection.toString());
	if (text.length < MIN_TEXT_LENGTH) return null;

	const endEl = toElement(range.endContainer);
	const endPageEl = endEl?.closest(`[${PAGE_ATTRIBUTE}]`) ?? null;

	const rects = Array.from(range.getClientRects()).filter((rect) => rect.width > 0 && rect.height > 0);
	const anchorRect = rects.length > 0 ? rects[rects.length - 1] : range.getBoundingClientRect();
	if (!anchorRect) return null;

	// 选区已经完全滚出视口时（例如切换页面后），不弹气泡。
	if (anchorRect.bottom < 0 || anchorRect.top > activeWindow.innerHeight) return null;

	const page = parsePage(pageEl);
	const endPage = parsePage(endPageEl);

	return {
		text: text.length > MAX_TEXT_LENGTH ? text.slice(0, MAX_TEXT_LENGTH) : text,
		page,
		crossPage: page !== null && endPage !== null && page !== endPage,
		anchorRect,
		ownerWindow: win,
		ownerDocument: doc,
	};
}

function toElement(node: Node): Element | null {
	if (node.nodeType === Node.ELEMENT_NODE) return node as Element;
	return node.parentElement;
}

function parsePage(el: Element | null): number | null {
	const raw = el?.getAttribute(PAGE_ATTRIBUTE);
	if (!raw) return null;
	const page = Number.parseInt(raw, 10);
	return Number.isFinite(page) ? page : null;
}

/**
 * 规范化从 PDF 文本层复制的文字：
 * - 去掉软连字符；
 * - 合并被换行拆开的英文单词（`trans-\nformer` → `transformer`）；
 * - 换行转为空格，压缩连续空白。
 */
export function normalizeSelectedText(raw: string): string {
	let text = raw
		.replace(/\u00ad/g, '')
		.replace(/\u00a0/g, ' ')
		.replace(/[\u200b-\u200d\ufeff]/g, '');
	text = text.replace(/([A-Za-z])-\s*\n\s*([a-z])/g, '$1$2');
	text = text.replace(/\s*\n\s*/g, ' ');
	text = text.replace(/[ \t]{2,}/g, ' ');
	return text.trim();
}
