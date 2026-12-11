import { App, MarkdownView, TFile } from 'obsidian';
import { formatLongTime } from '../utils/format';

export interface TranslationBlockContext {
	original: string;
	translation: string;
	page: number | null;
	engineLabel: string;
	pdfFile: TFile | null;
}

/**
 * 生成写入 Markdown 的引用块：
 *
 * ```
 * > [!quote] p.3 · [[paper.pdf#page=3]]
 * > 原文……
 * >
 * > **译文**：中文……
 * > *DeepSeek · 2026-12-10 18:00*
 * ```
 */
export function buildTranslationBlock(
	app: App,
	context: TranslationBlockContext,
	sourcePath: string,
): string {
	const header = buildHeader(app, context, sourcePath);
	const original = context.original
		.split('\n')
		.map((line) => `> ${line}`)
		.join('\n');

	const translationLines = context.translation.split('\n');
	const translation = [
		`> **译文**：${translationLines[0] ?? ''}`,
		...translationLines.slice(1).map((line) => `> ${line}`),
	].join('\n');

	const footer = `> *${context.engineLabel} · ${formatLongTime()}*`;

	return [header, original, '>', translation, footer].join('\n');
}

function buildHeader(app: App, context: TranslationBlockContext, sourcePath: string): string {
	const pageLabel = context.page ? `p.${context.page}` : '页码未知';
	let link = '';
	if (context.pdfFile && context.page) {
		try {
			link = app.fileManager.generateMarkdownLink(context.pdfFile, sourcePath, `#page=${context.page}`);
		} catch {
			link = `[[${context.pdfFile.basename}#page=${context.page}]]`;
		}
	}
	return link ? `> [!quote] ${pageLabel} · ${link}` : `> [!quote] ${pageLabel}`;
}

/** 在编辑器光标处插入（可撤销）。 */
export function insertBlockAtCursor(view: MarkdownView, block: string): void {
	view.editor.replaceSelection(`${block}\n`);
}

/** 追加到笔记末尾（PDF 是当前视图时使用）。 */
export function appendBlockToNote(view: MarkdownView, block: string): void {
	const editor = view.editor;
	const lastLine = editor.lastLine();
	const lastText = editor.getLine(lastLine) ?? '';
	const emptyNote = editor.getValue().trim().length === 0;
	// callout 前需要空行，否则可能被当作普通引用而不是 callout。
	const prefix = emptyNote ? '' : lastText.trim() ? '\n\n' : '\n';
	editor.replaceRange(`${prefix}${block}`, {
		line: lastLine,
		ch: lastText.length,
	});
}
