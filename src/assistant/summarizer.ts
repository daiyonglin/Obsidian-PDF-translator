import type { PdfTranslatorSettings } from '../types';
import { chatCompletion } from './llm';
import { assistantModelName, hasAssistantModel } from './model-config';
import type { PaperIndex, PaperSection, PaperSummary } from './types';

export interface SummaryResult {
	summary: PaperSummary;
	sectionSummaries: Map<string, string[]>;
	model: string;
}

/**
 * 用较短的“结构 + 摘要/引言/结论 + 各节开头”生成论文卡片。
 * 不发送全文，避免摘要请求耗时过长；细节由检索 chunks 提供。
 */
function compactPaperText(index: PaperIndex): string {
	const pages = index.pages;
	const pageText = (page: number, limit: number): string =>
		pages.find((item) => item.page === page)?.text.slice(0, limit) ?? '';
	const firstPages = pages
		.slice(0, 2)
		.map((page) => `[p.${page.page}]\n${page.text.slice(0, 4500)}`)
		.join('\n')
		.slice(0, 9000);
	const lastPage = pages.length > 0 ? pages[pages.length - 1] : undefined;
	const conclusion = lastPage ? lastPage.text.slice(0, 3000) : '';
	const outline = index.sections
		.map((section) => {
			const pagesLabel =
				section.startPage === section.endPage
					? `p.${section.startPage}`
					: `p.${section.startPage}-${section.endPage}`;
			return `- ${section.title}（${pagesLabel}）：${pageText(section.startPage, 650)}`;
		})
		.filter((line) => !/References|Acknowledg/i.test(line))
		.slice(0, 14)
		.join('\n');
	return [
		`标题：${index.title}（${index.numPages} 页）`,
		`论文结构：\n${outline}`,
		`首页/摘要/引言：\n${firstPages}`,
		`结论/最后部分：\n${conclusion}`,
	].join('\n\n');
}

function parseJsonObject(raw: string): Record<string, unknown> | null {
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

function stringArray(value: unknown): string[] {
	if (!Array.isArray(value)) return [];
	return value.filter((item): item is string => typeof item === 'string' && !!item.trim()).map((item) => item.trim());
}

function stringValue(value: unknown): string {
	return typeof value === 'string' ? value.trim() : '';
}

function fallbackSummary(index: PaperIndex): PaperSummary {
	const firstText = index.pages.slice(0, 2).map((page) => page.text).join('\n').slice(0, 2200);
	return {
		summary: firstText || '尚未生成论文摘要。',
		contributions: [],
		method: '',
		experiments: '',
		limitations: '',
		questions: [],
	};
}

/**
 * 用当前模型生成整篇论文卡片和章节摘要。
 * 这是一次性索引成本；结果会按论文 hash 缓存。
 */
export async function summarizePaper(
	settings: PdfTranslatorSettings,
	index: PaperIndex,
	onProgress?: (message: string) => void,
): Promise<SummaryResult | null> {
	if (!hasAssistantModel(settings)) return null;
	onProgress?.('正在生成整篇论文摘要…');

	const text = compactPaperText(index);
	const prompt = `请阅读下面这篇论文的结构、摘要/引言、各节开头和结论，为阅读助手生成结构化论文卡片。

输出严格 JSON，不要 Markdown 代码块：
{
  "summary": "300-600 字中文总览：论文解决什么问题、核心思路、主要结论",
  "contributions": ["贡献1", "贡献2"],
  "method": "150-300 字：方法/架构/关键公式直觉",
  "experiments": "150-300 字：数据集、指标、主要结果、对比结论",
  "limitations": "100-200 字：作者承认或可从实验看出的局限",
  "questions": ["读者读这篇最值得追问的 3-5 个问题"]
}

要求：
- 只基于论文内容，不编造；
- 这是论文卡片，不是逐节摘要；细节留给后续问答检索；
- 如果输入只是部分章节，在 summary 里说明。

论文内容：
${text}`;

	const raw = await chatCompletion(
		settings,
		[
			{
				role: 'system',
				content: '你是一名严谨的科研论文阅读助手，只基于提供的论文原文生成结构化摘要。',
			},
			{ role: 'user', content: prompt },
		],
		{ temperature: 0.2, maxTokens: 4000 },
	);
	onProgress?.('正在整理章节摘要…');
	const parsed = parseJsonObject(raw);
	if (!parsed) {
		return {
			summary: fallbackSummary(index),
			sectionSummaries: new Map(),
			model: assistantModelName(settings),
		};
	}

	const summary: PaperSummary = {
		summary: stringValue(parsed.summary),
		contributions: stringArray(parsed.contributions),
		method: stringValue(parsed.method),
		experiments: stringValue(parsed.experiments),
		limitations: stringValue(parsed.limitations),
		questions: stringArray(parsed.questions),
	};
	if (!summary.summary) summary.summary = fallbackSummary(index).summary;

	const sectionSummaries = new Map<string, string[]>();
	if (Array.isArray(parsed.sections)) {
		for (const item of parsed.sections) {
			if (!item || typeof item !== 'object') continue;
			const record = item as { title?: unknown; summary?: unknown };
			const title = stringValue(record.title);
			const bullets = stringArray(record.summary);
			if (title && bullets.length > 0) sectionSummaries.set(title, bullets);
		}
	}

	applySectionSummaries(index.sections, sectionSummaries);
	return { summary, sectionSummaries, model: assistantModelName(settings) };
}

function applySectionSummaries(sections: PaperSection[], summaries: Map<string, string[]>): void {
	for (const section of sections) {
		const exact = summaries.get(section.title);
		if (exact) {
			section.summary = exact;
			continue;
		}
		const match = [...summaries.entries()].find(
			([title]) =>
				title.toLowerCase().includes(section.title.toLowerCase()) ||
				section.title.toLowerCase().includes(title.toLowerCase()),
		);
		if (match) section.summary = match[1];
	}
}
