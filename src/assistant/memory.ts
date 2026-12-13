import type { PdfTranslatorSettings } from '../types';
import { chatCompletion } from './llm';
import type { AssistantContext, MemoryItem, PaperIndex } from './types';
import { hashString } from '../utils/hash';

export function extractPages(text: string): number[] {
	const pages = new Set<number>();
	for (const match of text.matchAll(/\[(?:p\.)?(\d{1,4})\]/gi)) {
		const page = Number(match[1]);
		if (Number.isInteger(page) && page > 0) pages.add(page);
	}
	return [...pages].sort((a, b) => a - b);
}

function parseJson(raw: string): Record<string, unknown> | null {
	const start = raw.indexOf('{');
	const end = raw.lastIndexOf('}');
	if (start < 0 || end <= start) return null;
	try {
		const parsed = JSON.parse(raw.slice(start, end + 1)) as unknown;
		return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
	} catch {
		return null;
	}
}

/** 回答后异步抽取原子记忆；失败时静默跳过，不影响聊天。 */
export async function extractMemories(
	settings: PdfTranslatorSettings,
	index: PaperIndex,
	question: string,
	answer: string,
	context: AssistantContext,
): Promise<MemoryItem[]> {
	if (settings.assistantAutoMemory === 'off') return [];
	const source = context.selection.trim()
		? `用户选中的内容（p.${context.page ?? '?'}）：\n${context.selection.slice(0, 2000)}`
		: '';
	const prompt = `从下面这段论文问答中抽取值得长期记住的原子记忆。

问题：
${question}

回答：
${answer.slice(0, 6000)}

${source}

输出严格 JSON：
{
  "memories": [
    {
      "kind": "fact | concept | question",
      "text": "一句独立、可理解的事实/概念/问题",
      "importance": 1,
      "confidence": 0.9,
      "page": 3,
      "quote": "回答依据的原文片段（若没有就空字符串）"
    }
  ]
}

规则：
- 最多 5 条；只保留对后续阅读有帮助的内容；
- 必须基于回答/论文，不编造；
- page 是论文页码（整数）；
- 如果回答只是 translation/闲聊，可以返回空数组。

论文：${index.title}`;

	try {
		const raw = await chatCompletion(
			settings,
			[
				{ role: 'system', content: '你负责把阅读问答压缩成可追溯的长期记忆，只输出 JSON。' },
				{ role: 'user', content: prompt },
			],
			{ temperature: 0, maxTokens: 2500 },
		);
		const parsed = parseJson(raw);
		const list = Array.isArray(parsed?.memories) ? parsed.memories : [];
		const now = Date.now();
		const result: MemoryItem[] = [];
		for (const item of list.slice(0, 5)) {
			if (!item || typeof item !== 'object') continue;
			const record = item as Record<string, unknown>;
			const text = typeof record.text === 'string' ? record.text.trim() : '';
			if (!text) continue;
			const quote = typeof record.quote === 'string' ? record.quote.trim() : '';
			const page = typeof record.page === 'number' && record.page > 0 ? Math.round(record.page) : null;
			const confidence = typeof record.confidence === 'number' ? record.confidence : 0.8;
			const importance = typeof record.importance === 'number' ? record.importance : 3;
			const kind = record.kind === 'concept' || record.kind === 'question' ? record.kind : 'fact';
			const hasSource = !!quote || !!page;
			result.push({
				id: `mem-${hashString(`${text}|${now}`)}`,
				text,
				kind,
				status:
					settings.assistantAutoMemory === 'review' || !hasSource ? 'candidate' : 'active',
				importance: Math.max(1, Math.min(5, Math.round(importance))),
				confidence: Math.max(0, Math.min(1, confidence)),
				page,
				quote,
				createdAt: now,
			});
		}
		return result;
	} catch {
		return [];
	}
}
