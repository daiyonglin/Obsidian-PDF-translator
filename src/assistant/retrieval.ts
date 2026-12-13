import type { PdfTranslatorSettings } from '../types';
import { chatCompletion } from './llm';
import type { PaperChunk, PaperIndex } from './types';

const STOPWORDS = new Set([
	'the', 'a', 'an', 'of', 'to', 'and', 'or', 'in', 'on', 'for', 'with', 'is', 'are',
	'was', 'were', 'this', 'that', 'we', 'our', 'it', 'as', 'by', 'from', 'be', 'can',
]);

const queryCache = new Map<string, string[]>();

export function tokenize(text: string): string[] {
	const normalized = text.toLowerCase();
	const tokens: string[] = [];
	for (const match of normalized.matchAll(/[a-z0-9][a-z0-9_-]*/g)) {
		const token = match[0];
		if (token.length >= 2 && !STOPWORDS.has(token)) tokens.push(token);
	}
	for (const match of normalized.matchAll(/[\u4e00-\u9fff]+/g)) {
		const value = match[0];
		if (value.length === 1) tokens.push(value);
		for (let index = 0; index < value.length - 1; index += 1) {
			tokens.push(value.slice(index, index + 2));
		}
	}
	return [...new Set(tokens)];
}

function hasChinese(text: string): boolean {
	return /[\u4e00-\u9fff]/.test(text);
}

/** 把中文问题扩成英文关键词（同一个聊天模型，不引入 embedding）。 */
export async function expandQuery(settings: PdfTranslatorSettings, query: string): Promise<string[]> {
	if (!hasChinese(query)) return [];
	const cached = queryCache.get(query);
	if (cached) return cached;
	try {
		const raw = await chatCompletion(
			settings,
			[
				{
					role: 'system',
					content: 'Output only 8-12 English search keywords, comma separated, no explanation.',
				},
				{
					role: 'user',
					content: `Convert this Chinese question about a paper into English technical keywords:\n${query}`,
				},
			],
			{ temperature: 0, maxTokens: 500 },
		);
		const terms = raw
			.split(/[,，\n]/)
			.map((term) => term.trim().toLowerCase())
			.filter((term) => term.length >= 2 && /^[a-z0-9 -]+$/.test(term))
			.slice(0, 12);
		queryCache.set(query, terms);
		return terms;
	} catch {
		return [];
	}
}

interface ScoredChunk {
	chunk: PaperChunk;
	score: number;
}

/** BM25 + 页码邻近；chunk 数量通常 < 200，直接现算即可。 */
export function searchChunks(
	index: PaperIndex,
	query: string,
	expandedTerms: string[],
	page: number | null,
	limit = 8,
): PaperChunk[] {
	const queryTokens = tokenize(`${query} ${expandedTerms.join(' ')}`);
	if (queryTokens.length === 0) {
		return index.chunks
			.filter((chunk) => (page ? Math.abs(chunk.page - page) <= 1 : true))
			.slice(0, limit);
	}

	const documents = index.chunks.map((chunk) => tokenize(`${chunk.section} ${chunk.text}`));
	const docFreq = new Map<string, number>();
	for (const tokens of documents) {
		for (const token of new Set(tokens)) {
			docFreq.set(token, (docFreq.get(token) ?? 0) + 1);
		}
	}
	const averageLength = documents.reduce((sum, tokens) => sum + tokens.length, 0) / Math.max(1, documents.length);
	const k1 = 1.4;
	const b = 0.72;

	const scored: ScoredChunk[] = index.chunks.map((chunk, indexNumber) => {
		const tokens = documents[indexNumber] ?? [];
		const frequencies = new Map<string, number>();
		for (const token of tokens) frequencies.set(token, (frequencies.get(token) ?? 0) + 1);
		let score = 0;
		for (const token of queryTokens) {
			const frequency = frequencies.get(token) ?? 0;
			if (frequency === 0) continue;
			const df = docFreq.get(token) ?? 0;
			const idf = Math.log(1 + (index.chunks.length - df + 0.5) / (df + 0.5));
			score += idf * ((frequency * (k1 + 1)) / (frequency + k1 * (1 - b + (b * tokens.length) / Math.max(1, averageLength))));
		}
		if (page && chunk.page === page) score += 0.35;
		else if (page && Math.abs(chunk.page - page) === 1) score += 0.12;
		if (queryTokens.some((token) => chunk.section.toLowerCase().includes(token))) score += 0.08;
		return { chunk, score };
	});

	return scored
		.filter((entry) => entry.score > 0)
		.sort((a, bValue) => bValue.score - a.score)
		.slice(0, limit)
		.map((entry) => entry.chunk);
}

export function retrievePageText(index: PaperIndex, page: number | null, maxChars = 2200): string {
	if (!page) return '';
	const pageData = index.pages.find((item) => item.page === page);
	return pageData ? pageData.text.slice(0, maxChars) : '';
}
