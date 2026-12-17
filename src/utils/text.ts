/**
 * 把多段不连续选区拼成一段可翻译的文本。
 *
 * 适用于：公式把句子拆开、句子跨栏/跨页、图表打断段落等场景。
 */
export function joinFragments(fragments: string[]): string {
	let text = '';
	for (const raw of fragments) {
		const part = raw
			.replace(/\u00a0/g, ' ')
			.replace(/[\u200b-\u200d\ufeff]/g, '')
			.replace(/\s+/g, ' ')
			.trim();
		if (!part) continue;

		if (!text) {
			text = part;
		} else if (/[A-Za-z]-$/.test(text) && /^[a-z]/.test(part)) {
			// 跨行断词：trans- + former → transformer
			text = text.slice(0, -1) + part;
		} else {
			text += ` ${part}`;
		}
	}
	return text;
}

/**
 * 把模型常用的 LaTeX 定界符 `\(...\)` / `\[...\]` 统一成 Obsidian MathJax 支持的
 * `$...$` / `$$...$$`。
 *
 * Obsidian 的 Markdown 渲染器不会把 `\(...\)` 识别为行内公式；在 callout 里还会被
 * 当作转义括号，导致公式以原始 LaTeX 文本显示。笔记插入和助手渲染前都先归一化。
 */
export function normalizeMathDelimiters(text: string): string {
	if (!text.includes('\\(') && !text.includes('\\[')) return text;
	const display = text.replace(/\\\[([\s\S]*?)\\\]/g, (_match, body: string) => {
		return `$$${body.trim()}$$`;
	});
	return display.replace(/\\\(([\s\S]*?)\\\)/g, (_match, body: string) => {
		return `$${body.trim()}$`;
	});
}

/** 是否包含值得交给 Markdown/MathJax 渲染的公式定界符。 */
export function containsMathDelimiters(text: string): boolean {
	if (!text) return false;
	return /\$\$[\s\S]*?\$\$|\\\[[\s\S]*?\\\]|\\\([\s\S]*?\\\)|(^|[^\\$])\$(?!\$)[^\n$]+?\$(?!\$)/m.test(
		text,
	);
}
