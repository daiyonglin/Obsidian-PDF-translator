import type { TFile } from 'obsidian';

import { hashString } from '../utils/hash';
import type {
	PaperChunk,
	PaperIndex,
	PaperLine,
	PaperPage,
	PaperSection,
	PdfDocumentProxyLike,
	PdfTextItemLike,
} from './types';

const CHUNK_CHARS = 2400;
const CHUNK_OVERLAP = 260;
const MAX_PAGES = 400;
export const INDEX_VERSION = 2;

export function paperIdFor(filePath: string, mtime: number, numPages: number): string {
	return hashString(`${filePath}|${mtime}|${numPages}`);
}

export function estimateTokens(text: string): number {
	return Math.max(1, Math.ceil(text.length / 3.5));
}

function textSeparator(previous: string, next: string): string {
	if (!previous || !next) return '';
	const left = previous[previous.length - 1] ?? '';
	const right = next[0] ?? '';
	if (/[A-Za-z0-9]$/.test(left) && /^[A-Za-z0-9]/.test(right)) return ' ';
	return '';
}

function appendItem(parts: string[], value: string): void {
	if (!value) return;
	const previous = parts.length > 0 ? (parts[parts.length - 1] ?? '') : '';
	if (previous && textSeparator(previous, value)) parts.push(' ');
	parts.push(value);
}

interface PageLines {
	lines: PaperLine[];
	text: string;
}

function buildPageLines(items: PdfTextItemLike[], page: number): PageLines {
	const lines: PaperLine[] = [];
	let parts: string[] = [];
	let lineY = Number.NaN;
	let lineSize = 10;

	const flush = (): void => {
		const text = parts.join('').replace(/\s+/g, ' ').trim();
		if (text) {
			lines.push({ text, page, size: lineSize, y: Number.isFinite(lineY) ? lineY : 0 });
		}
		parts = [];
		lineY = Number.NaN;
	};

	for (const item of items) {
		const value = typeof item.str === 'string' ? item.str : '';
		if (!value) continue;
		const transform = item.transform ?? [];
		const y = typeof transform[5] === 'number' ? transform[5] : Number.NaN;
		const size = Math.abs(typeof transform[3] === 'number' ? transform[3] : item.height ?? 10);
		const sameLine =
			parts.length > 0 && Number.isFinite(y) && Number.isFinite(lineY) && Math.abs(y - lineY) < 3;
		if (parts.length > 0 && !sameLine) flush();
		if (!Number.isFinite(lineY) && Number.isFinite(y)) {
			lineY = y;
			lineSize = size > 0 ? size : 10;
		}
		appendItem(parts, value);
		if (item.hasEOL) flush();
	}
	flush();

	const text = lines.map((line) => line.text).join('\n');
	return { lines, text };
}

function normalizeHeading(title: string): string {
	return title.replace(/\s+/g, ' ').replace(/^[0-9.\s]+/, '').trim();
}

function looksLikeHeading(line: PaperLine, bodySize: number): boolean {
	const text = line.text.trim();
	if (!text || text.length > 80) return false;
	if (/FID|PSNR|SSIM|LPIPS|Precision|Recall|Table\s+\d/i.test(text)) return false;
	if (
		/^(Abstract|Introduction|Related Work|Background|Method|Methods|Approach|Experiments?|Results?|Discussion|Conclusion|References|Appendix)\b/.test(
			text,
		)
	) {
		return true;
	}
	if (/^\d+(\.\d+)*[\s.:]+[A-Z][a-z]/.test(text) && text.length <= 60) return true;
	const words = text.split(/\s+/).length;
	return (
		line.page > 1 &&
		line.size >= bodySize + 2.5 &&
		!/[.;,]$/.test(text) &&
		/^[A-Z]/.test(text) &&
		words <= 9
	);
}

function median(values: number[]): number {
	if (values.length === 0) return 10;
	const sorted = [...values].sort((a, b) => a - b);
	return sorted[Math.floor(sorted.length / 2)] ?? 10;
}

function heuristicSections(pages: PaperPage[], lines: PaperLine[], numPages: number): PaperSection[] {
	const bodySize = median(lines.map((line) => line.size).filter((size) => size > 0));
	const starts: Array<{ title: string; page: number }> = [];
	for (const line of lines) {
		if (!looksLikeHeading(line, bodySize)) continue;
		const title = normalizeHeading(line.text);
		if (!title || starts.some((start) => start.title === title && start.page === line.page)) continue;
		starts.push({ title, page: line.page });
	}
	if (starts.length < 2) {
		return pages.map((page) => ({
			id: `page-${page.page}`,
			title: `Page ${page.page}`,
			startPage: page.page,
			endPage: page.page,
			summary: [],
		}));
	}
	return starts.map((start, index) => {
		const next = starts[index + 1];
		return {
			id: `sec-${index + 1}`,
			title: start.title,
			startPage: start.page,
			endPage: next ? Math.max(start.page, next.page - 1) : numPages,
			summary: [],
		};
	});
}

async function outlineSections(
	pdf: PdfDocumentProxyLike,
	numPages: number,
): Promise<PaperSection[]> {
	if (typeof pdf.getOutline !== 'function' || typeof pdf.getPageIndex !== 'function') return [];
	let outline: unknown;
	try {
		outline = await pdf.getOutline();
	} catch {
		return [];
	}
	if (!Array.isArray(outline)) return [];
	const entries: Array<{ title: string; page: number }> = [];

	const walk = async (items: unknown[]): Promise<void> => {
		for (const item of items) {
			if (!item || typeof item !== 'object') continue;
			const record = item as { title?: unknown; dest?: unknown; items?: unknown };
			const title = typeof record.title === 'string' ? normalizeHeading(record.title) : '';
			let page = 0;
			const dest = record.dest;
			if (Array.isArray(dest) && dest.length > 0) {
				try {
					const index = await pdf.getPageIndex?.(dest[0]);
					if (typeof index === 'number') page = index + 1;
				} catch {
					page = 0;
				}
			}
			if (title && page >= 1 && page <= numPages) entries.push({ title, page });
			if (Array.isArray(record.items)) await walk(record.items);
		}
	};
	await walk(outline);
	if (entries.length < 2) return [];
	entries.sort((a, b) => a.page - b.page);
	return entries.map((entry, index) => {
		const next = entries[index + 1];
		return {
			id: `outline-${index + 1}`,
			title: entry.title,
			startPage: entry.page,
			endPage: next ? Math.max(entry.page, next.page - 1) : numPages,
			summary: [],
		};
	});
}

function sectionForPage(sections: PaperSection[], page: number): PaperSection | undefined {
	return sections.find((section) => page >= section.startPage && page <= section.endPage);
}

function buildChunks(pages: PaperPage[], sections: PaperSection[]): PaperChunk[] {
	const chunks: PaperChunk[] = [];
	for (const page of pages) {
		const section = sectionForPage(sections, page.page);
		const sectionTitle = section?.title ?? `Page ${page.page}`;
		const text = page.text;
		if (!text.trim()) continue;
		let start = 0;
		while (start < text.length) {
			const end = Math.min(text.length, start + CHUNK_CHARS);
			const slice = text.slice(start, end).trim();
			if (slice) {
				chunks.push({
					id: `chunk-${chunks.length + 1}`,
					page: page.page,
					endPage: page.page,
					section: sectionTitle,
					text: slice,
					tokens: estimateTokens(slice),
				});
			}
			if (end >= text.length) break;
			start = Math.max(start + 1, end - CHUNK_OVERLAP);
		}
	}
	return chunks;
}

async function readMetadataTitle(pdf: PdfDocumentProxyLike, pages: PaperPage[], pending: PaperLine[]): Promise<string> {
	if (typeof pdf.getMetadata === 'function') {
		try {
			const metadata = (await pdf.getMetadata()) as { info?: { Title?: unknown } };
			const title = metadata.info?.Title;
			if (typeof title === 'string' && title.trim()) return title.trim();
		} catch {
			// metadata 不可用时继续用首页字号推断。
		}
	}
	const firstPageLines = pending.filter((line) => line.page === 1);
	if (firstPageLines.length > 0) {
		const largest = [...firstPageLines].sort((a, b) => b.size - a.size)[0];
		if (largest && largest.text.length > 3) return largest.text;
	}
	return pages[0]?.text.split('\n')[0]?.slice(0, 120) ?? '未命名论文';
}

export async function buildPaperIndex(
	file: TFile,
	pdf: PdfDocumentProxyLike,
	mtime: number,
	onProgress?: (current: number, total: number) => void,
): Promise<PaperIndex> {
	const total = Math.min(pdf.numPages, MAX_PAGES);
	const pages: PaperPage[] = [];
	const lines: PaperLine[] = [];

	for (let pageNumber = 1; pageNumber <= total; pageNumber += 1) {
		const page = await pdf.getPage(pageNumber);
		const content = await page.getTextContent();
		const built = buildPageLines(content.items ?? [], pageNumber);
		pages.push({ page: pageNumber, text: built.text, chars: built.text.length });
		lines.push(...built.lines);
		onProgress?.(pageNumber, total);
	}

	const outline = await outlineSections(pdf, total);
	const sections = outline.length >= 2 ? outline : heuristicSections(pages, lines, total);
	const title = await readMetadataTitle(pdf, pages, lines);
	const charCount = pages.reduce((sum, page) => sum + page.chars, 0);

	return {
		id: paperIdFor(file.path, mtime, total),
		indexVersion: INDEX_VERSION,
		filePath: file.path,
		fileName: file.name,
		mtime,
		title,
		numPages: total,
		charCount,
		createdAt: Date.now(),
		summaryVersion: 1,
		pages,
		lines,
		sections,
		chunks: buildChunks(pages, sections),
		summary: null,
		summaryModel: '',
		summaryAt: null,
	};
}
