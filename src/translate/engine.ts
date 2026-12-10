import { requestUrl } from 'obsidian';

import type { PdfTranslatorSettings } from '../types';
import { TARGET_LANGUAGES } from '../types';

const REQUEST_TIMEOUT_MS = 30_000;

export interface TranslationOutput {
	text: string;
	/** 供卡片展示的引擎名，例如 “DeepSeek · deepseek-chat”。 */
	engine: string;
}

/**
 * 翻译一段文本。
 *
 * 优先使用用户配置的 OpenAI 兼容接口；未配置 Key 时，按设置使用免费翻译兜底。
 */
export async function translateSelection(
	settings: PdfTranslatorSettings,
	text: string,
): Promise<TranslationOutput> {
	const input = text.trim();
	if (!input) throw new Error('选区为空');

	if (settings.apiKey.trim()) {
		return translateWithOpenAiCompatible(settings, input);
	}
	if (settings.useFreeFallbackWhenNoKey) {
		return translateWithGoogleFree(settings, input);
	}
	throw new Error('尚未配置 API Key。请在「设置 → PDF 划词翻译」中填写 DeepSeek API Key。');
}

async function translateWithOpenAiCompatible(
	settings: PdfTranslatorSettings,
	text: string,
): Promise<TranslationOutput> {
	const url = `${settings.baseUrl.replace(/\/+$/, '')}/chat/completions`;
	const targetLabel = languageLabel(settings.targetLang);

	const response = await withTimeout(
		requestUrl({
			url,
			method: 'POST',
			contentType: 'application/json',
			headers: {
				Authorization: `Bearer ${settings.apiKey.trim()}`,
			},
			body: JSON.stringify({
				model: settings.model,
				temperature: 0.2,
				stream: false,
				messages: [
					{ role: 'system', content: buildSystemPrompt(targetLabel) },
					{ role: 'user', content: text },
				],
			}),
			throw: false,
		}),
	);

	if (response.status < 200 || response.status >= 300) {
		throw new Error(describeHttpError(response.status, response.text));
	}

	const content = extractOpenAiContent(response.json);
	if (!content) throw new Error('翻译接口返回了空结果。');

	return { text: content, engine: `DeepSeek · ${settings.model}` };
}

async function translateWithGoogleFree(
	settings: PdfTranslatorSettings,
	text: string,
): Promise<TranslationOutput> {
	const url =
		'https://clients5.google.com/translate_a/t?client=dict-chrome-ex' +
		`&sl=auto&tl=${encodeURIComponent(settings.targetLang)}&q=${encodeURIComponent(text)}`;

	const response = await withTimeout(requestUrl({ url, method: 'GET', throw: false }));

	if (response.status < 200 || response.status >= 300) {
		throw new Error(
			`免费翻译接口请求失败（HTTP ${response.status}）。可以在设置中填写 API Key，或稍后重试。`,
		);
	}

	const translated = extractGoogleFreeText(response.json);
	if (!translated) throw new Error('免费翻译接口返回了空结果。');

	return { text: translated, engine: 'Google 免费翻译' };
}

function buildSystemPrompt(targetLabel: string): string {
	return `你是专业的学术论文译者。请把用户提供的文本翻译成${targetLabel}。
要求：
1. 准确、忠实，不增删信息；术语使用领域通用译法；
2. 公式、变量名、引用标记（如 [12]）、专有名词保持原样；
3. 长句先直译再润色，保持学术书面语，不口语化；
4. 只输出译文，不要解释、不要加引号。`;
}

function languageLabel(code: string): string {
	return TARGET_LANGUAGES.find((lang) => lang.code === code)?.label ?? code;
}

function extractOpenAiContent(json: unknown): string | null {
	const content = (json as { choices?: Array<{ message?: { content?: unknown } }> })?.choices?.[0]
		?.message?.content;
	return typeof content === 'string' && content.trim() ? content.trim() : null;
}

/**
 * 解析 Google 免费接口的返回：`[["译文", "en"], ["译文二", "en"]]`。
 */
function extractGoogleFreeText(json: unknown): string | null {
	if (!Array.isArray(json)) return null;
	const segments = json
		.map((segment) => (Array.isArray(segment) && typeof segment[0] === 'string' ? segment[0] : ''))
		.filter((segment) => segment.length > 0);
	return segments.length > 0 ? segments.join('') : null;
}

function describeHttpError(status: number, body: string): string {
	if (status === 401 || status === 403) {
		return `API Key 无效或没有权限（HTTP ${status}）。请检查设置中的 Key。`;
	}
	if (status === 429) {
		return '请求过于频繁（HTTP 429），请稍后再试。';
	}
	const detail = body.trim().slice(0, 200);
	return `翻译请求失败（HTTP ${status}）${detail ? `：${detail}` : ''}`;
}

async function withTimeout<T>(promise: Promise<T>): Promise<T> {
	let timer: number | undefined;
	const timeout = new Promise<never>((_resolve, reject) => {
		timer = window.setTimeout(() => {
			reject(new Error(`翻译请求超时（${REQUEST_TIMEOUT_MS / 1000} 秒）。`));
		}, REQUEST_TIMEOUT_MS);
	});
	try {
		return await Promise.race([promise, timeout]);
	} finally {
		if (timer !== undefined) window.clearTimeout(timer);
	}
}
