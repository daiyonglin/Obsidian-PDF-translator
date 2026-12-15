import type { TFile } from 'obsidian';

import { normalizeMathDelimiters } from '../utils/text';

/** 把阅读助手的问答整理成可插入笔记的 callout。 */
export function buildAssistantBlock(
	question: string,
	answer: string,
	pages: number[],
	pdfFile: TFile | null,
): string {
	question = normalizeMathDelimiters(question);
	answer = normalizeMathDelimiters(answer);
	const pageLabel = pages.length > 0 ? pages.map((page) => `p.${page}`).join(', ') : '页码未知';
	const link = pdfFile && pages.length > 0 ? ` · [[${pdfFile.basename}#page=${pages[0]}]]` : '';
	const questionLines = question
		.split('\n')
		.map((line) => `> **问**：${line}`.trimEnd())
		.join('\n');
	const answerLines = answer
		.split('\n')
		.map((line) => `> ${line}`.trimEnd())
		.join('\n');
	return `> [!note] AI 阅读助手 · ${pageLabel}${link}\n${questionLines}\n>\n${answerLines}`;
}
