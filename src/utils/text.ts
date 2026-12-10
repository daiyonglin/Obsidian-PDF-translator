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
