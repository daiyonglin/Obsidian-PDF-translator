export interface PdfPageInfo {
	pageNumber: number;
	pageEl: HTMLElement;
	containerEl: HTMLElement;
}

export interface PageParagraph {
	id: string;
	text: string;
	/** 段落类型提示：heading / body。 */
	kind: 'heading' | 'body';
}

interface SpanInfo {
	text: string;
	left: number;
	right: number;
	top: number;
	bottom: number;
	height: number;
	fontSize: number;
}

interface LineInfo {
	left: number;
	right: number;
	top: number;
	bottom: number;
	text: string;
	fontSize: number;
}

/**
 * 找到当前视口里可见面积最大的 PDF 页面。
 */
export function getVisiblePdfPage(): PdfPageInfo | null {
	const containers = Array.from(document.querySelectorAll('.pdf-container'))
		.filter((el): el is HTMLElement => el instanceof HTMLElement)
		.filter((el) => {
			const rect = el.getBoundingClientRect();
			return rect.width > 0 && rect.height > 0;
		});
	if (containers.length === 0) return null;

	let best: { pageEl: HTMLElement; containerEl: HTMLElement; area: number; pageNumber: number } | null =
		null;

	for (const containerEl of containers) {
		const pageEls = Array.from(
			containerEl.querySelectorAll('.page[data-page-number]'),
		).filter((el): el is HTMLElement => el instanceof HTMLElement);

		for (const pageEl of pageEls) {
			const rect = pageEl.getBoundingClientRect();
			const visibleWidth = Math.max(
				0,
				Math.min(rect.right, window.innerWidth) - Math.max(rect.left, 0),
			);
			const visibleHeight = Math.max(
				0,
				Math.min(rect.bottom, window.innerHeight) - Math.max(rect.top, 0),
			);
			const area = visibleWidth * visibleHeight;
			if (area <= 0) continue;
			if (!best || area > best.area) {
				const pageNumber = Number.parseInt(pageEl.dataset.pageNumber ?? '', 10);
				if (!Number.isFinite(pageNumber)) continue;
				best = { pageEl, containerEl, area, pageNumber };
			}
		}
	}

	if (!best) return null;
	return { pageNumber: best.pageNumber, pageEl: best.pageEl, containerEl: best.containerEl };
}

/**
 * 把一页 PDF 文本层还原成段落。
 *
 * 处理思路：
 * 1. 收集文本 span（过滤 0 宽度的重复项）；
 * 2. 按 y 坐标聚合成行；
 * 3. 简单识别双栏：页面中线两侧都有较多行且没有跨栏行时，按「通栏 → 左栏 → 右栏」排序；
 * 4. 按行间距 / 首行缩进 / 字号识别段落与标题。
 */
export function extractPageParagraphs(pageEl: HTMLElement): PageParagraph[] {
	const pageRect = pageEl.getBoundingClientRect();
	const spans = collectSpans(pageEl);
	if (spans.length === 0) return [];

	const lines = groupLines(spans);
	if (lines.length === 0) return [];

	const groups = splitColumns(lines, pageRect);
	const paragraphs: PageParagraph[] = [];
	for (const group of groups) {
		paragraphs.push(...groupLinesIntoParagraphs(group));
	}

	const seen = new Set<string>();
	return paragraphs
		.filter((paragraph) => paragraph.text.length >= 2)
		.filter((paragraph) => {
			if (seen.has(paragraph.text)) return false;
			seen.add(paragraph.text);
			return true;
		})
		.map((paragraph, index) => ({ ...paragraph, id: `p${index}-${hash(paragraph.text)}` }));
}

function collectSpans(pageEl: HTMLElement): SpanInfo[] {
	const result: SpanInfo[] = [];
	const spanEls = Array.from(pageEl.querySelectorAll('.textLayer span')).filter(
		(el): el is HTMLElement => el instanceof HTMLElement,
	);

	for (const span of spanEls) {
		const text = span.textContent ?? '';
		if (!text.trim()) continue;
		const rect = span.getBoundingClientRect();
		if (rect.width <= 0 || rect.height <= 0) continue;
		const fontSize = Number.parseFloat(getComputedStyle(span).fontSize) || rect.height;
		result.push({
			text,
			left: rect.left,
			right: rect.right,
			top: rect.top,
			bottom: rect.bottom,
			height: rect.height,
			fontSize,
		});
	}
	return result;
}

function groupLines(spans: SpanInfo[]): LineInfo[] {
	const sorted = [...spans].sort((a, b) => a.top - b.top || a.left - b.left);
	const lines: { top: number; bottom: number; right: number; spans: SpanInfo[] }[] = [];

	for (const span of sorted) {
		const tolerance = Math.max(2, span.height * 0.45);
		// 同一行、且水平方向连续（不是另一栏）才合并。
		const gapTolerance = Math.max(8, span.height * 2.2);
		const line = lines.find(
			(candidate) =>
				Math.abs(candidate.top - span.top) <= tolerance &&
				span.left - candidate.right <= gapTolerance,
		);
		if (line) {
			line.spans.push(span);
			line.top = Math.min(line.top, span.top);
			line.bottom = Math.max(line.bottom, span.bottom);
			line.right = Math.max(line.right, span.right);
		} else {
			lines.push({ top: span.top, bottom: span.bottom, right: span.right, spans: [span] });
		}
	}

	return lines
		.map((line) => {
			const spans = [...line.spans].sort((a, b) => a.left - b.left);
			return {
				left: Math.min(...spans.map((span) => span.left)),
				right: Math.max(...spans.map((span) => span.right)),
				top: line.top,
				bottom: line.bottom,
				text: joinSpans(spans),
				fontSize: Math.max(...spans.map((span) => span.fontSize)),
			};
		})
		.sort((a, b) => a.top - b.top || a.left - b.left);
}

function joinSpans(spans: SpanInfo[]): string {
	let text = '';
	let previousRight: number | null = null;
	for (const span of spans) {
		if (previousRight !== null && span.left - previousRight > 1.5) text += ' ';
		text += span.text;
		previousRight = span.right;
	}
	return text.replace(/\s+/g, ' ').trim();
}

function splitColumns(lines: LineInfo[], pageRect: DOMRect): LineInfo[][] {
	const centerX = pageRect.left + pageRect.width / 2;
	const fullWidth = pageRect.width * 0.55;

	const full: LineInfo[] = [];
	const left: LineInfo[] = [];
	const right: LineInfo[] = [];

	for (const line of lines) {
		const width = line.right - line.left;
		if (width >= fullWidth || (line.left < centerX - 8 && line.right > centerX + 8)) {
			full.push(line);
		} else if (line.right <= centerX + 8) {
			left.push(line);
		} else if (line.left >= centerX - 8) {
			right.push(line);
		} else {
			full.push(line);
		}
	}

	// 只有两侧都有足够多的行时才按双栏处理，避免把单栏页面拆散。
	if (left.length >= 4 && right.length >= 4) {
		return [full, left, right].filter((group) => group.length > 0);
	}
	return [lines];
}

function groupLinesIntoParagraphs(lines: LineInfo[]): PageParagraph[] {
	if (lines.length === 0) return [];

	const heights = lines.map((line) => line.bottom - line.top).sort((a, b) => a - b);
	const medianHeight = heights[Math.floor(heights.length / 2)] || 14;
	const bodyFontSize = mode(lines.map((line) => Math.round(line.fontSize)));
	const groupLeft = Math.min(...lines.map((line) => line.left));

	const paragraphs: PageParagraph[] = [];
	let current: LineInfo[] = [];

	const flush = (): void => {
		if (current.length === 0) return;
		const text = mergeLines(current);
		if (text) paragraphs.push({ text, kind: 'body', id: '' });
		current = [];
	};

	for (const line of lines) {
		const isHeading = line.fontSize > bodyFontSize * 1.12;
		const previous = current[current.length - 1];

		if (previous) {
			const gap = line.top - previous.bottom;
			const indent = line.left - groupLeft;
			if (isHeading || gap > medianHeight * 0.8 || indent > medianHeight * 1.1) {
				flush();
			}
		}

		current.push(line);

		if (isHeading) {
			flush();
			paragraphs[paragraphs.length - 1]!.kind = 'heading';
		}
	}

	flush();
	return paragraphs;
}

function mergeLines(lines: LineInfo[]): string {
	let text = '';
	for (const line of lines) {
		const part = line.text.trim();
		if (!part) continue;
		if (!text) {
			text = part;
		} else if (/[A-Za-z]-$/.test(text) && /^[a-z]/.test(part)) {
			text = text.slice(0, -1) + part;
		} else {
			text += ` ${part}`;
		}
	}
	return text.replace(/\s+/g, ' ').trim();
}

function mode(values: number[]): number {
	const counts = new Map<number, number>();
	for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
	let best = values[0] ?? 14;
	let bestCount = 0;
	for (const [value, count] of counts) {
		if (count > bestCount) {
			best = value;
			bestCount = count;
		}
	}
	return best;
}

function hash(text: string): string {
	let value = 0x811c9dc5;
	for (let i = 0; i < text.length; i++) {
		value ^= text.charCodeAt(i);
		value = Math.imul(value, 0x01000193);
	}
	return (value >>> 0).toString(16);
}
