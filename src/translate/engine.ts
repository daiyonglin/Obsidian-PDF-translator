import { requestUrl } from 'obsidian';

import type { PdfTranslatorSettings } from '../types';
import { TARGET_LANGUAGES } from '../types';

const REQUEST_TIMEOUT_MS = 30_000;

/** 实际参与请求的引擎（去掉 auto 之后的结果）。 */
export type ResolvedEngine = 'openai' | 'google';

export interface TranslationOutput {
	text: string;
	/** 供卡片展示的引擎名，例如 “DeepSeek · deepseek-chat”。 */
	engineLabel: string;
	engineId: ResolvedEngine;
}

export interface TranslateOptions {
	signal?: AbortSignal;
	/** 流式回调：delta 为本次增量，full 为当前完整译文。 */
	onChunk?: (delta: string, full: string) => void;
}

/**
 * 根据设置解析实际使用的引擎。
 *
 * - `google`：始终用免费接口；
 * - `openai`：必须配置 Key，否则给出明确错误；
 * - `auto`：有 Key 用 DeepSeek，否则用 Google。
 */
export function resolveEngine(settings: PdfTranslatorSettings): ResolvedEngine {
	if (settings.engine === 'google') return 'google';
	if (settings.engine === 'openai') {
		if (!settings.apiKey.trim()) {
			throw new Error(
				'当前翻译引擎为 OpenAI 兼容接口，但还没有配置 API Key。请在「设置 → PDF Scholar」中填写翻译 API 密钥，或把引擎切换为「自动 / Google 免费翻译」。',
			);
		}
		return 'openai';
	}
	return settings.apiKey.trim() ? 'openai' : 'google';
}

/** 请求开始前先展示在卡片上的引擎名（用于占位）。 */
export function previewEngineLabel(settings: PdfTranslatorSettings): string {
	if (settings.engine === 'google') return 'Google 免费翻译';
	if (settings.engine === 'openai') {
		return settings.apiKey.trim() ? openAiLabel(settings) : 'OpenAI 兼容 API（未配置 Key）';
	}
	return settings.apiKey.trim() ? openAiLabel(settings) : 'Google 免费翻译';
}

function providerLabel(settings: PdfTranslatorSettings): string {
	const baseUrl = settings.baseUrl.toLowerCase();
	if (baseUrl.includes('deepseek')) return 'DeepSeek';
	if (baseUrl.includes('openai.com')) return 'OpenAI';
	return 'API';
}

function openAiLabel(settings: PdfTranslatorSettings): string {
	return `${providerLabel(settings)} · ${settings.model}`;
}

/** 翻译一段文本（不含缓存与 UI 逻辑）。 */
export async function translateText(
	settings: PdfTranslatorSettings,
	text: string,
	options: TranslateOptions = {},
): Promise<TranslationOutput> {
	const input = text.trim();
	if (!input) throw new Error('选区为空');
	throwIfAborted(options.signal);

	const engine = resolveEngine(settings);
	if (engine === 'openai') return translateWithOpenAiCompatible(settings, input, options);
	return translateWithGoogleFree(settings, input, options);
}

async function translateWithOpenAiCompatible(
	settings: PdfTranslatorSettings,
	text: string,
	options: TranslateOptions,
): Promise<TranslationOutput> {
	if (settings.streaming && options.onChunk) {
		try {
			return await translateWithOpenAiStream(settings, text, options);
		} catch (error) {
			// 仅对网络/CORS 层错误回退非流式；HTTP 错误与用户取消直接抛出。
			if (isAbortError(error) || options.signal?.aborted) throw error;
			if (!(error instanceof TypeError)) throw error;
		}
	}
	return translateWithOpenAiRequest(settings, text, options);
}

async function translateWithOpenAiRequest(
	settings: PdfTranslatorSettings,
	text: string,
	options: TranslateOptions,
): Promise<TranslationOutput> {
	const url = `${settings.baseUrl.replace(/\/+$/, '')}/chat/completions`;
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
				messages: buildMessages(settings, text),
			}),
			throw: false,
		}),
		options.signal,
	);

	throwIfAborted(options.signal);
	if (response.status < 200 || response.status >= 300) {
		throw new Error(describeHttpError(response.status, response.text));
	}

	const content = extractOpenAiContent(response.json);
	if (!content) throw new Error('翻译接口返回了空结果。');

	return {
		text: content,
		engineLabel: openAiLabel(settings),
		engineId: 'openai',
	};
}

async function translateWithOpenAiStream(
	settings: PdfTranslatorSettings,
	text: string,
	options: TranslateOptions,
): Promise<TranslationOutput> {
	const url = `${settings.baseUrl.replace(/\/+$/, '')}/chat/completions`;
	const response = await window.fetch(url, {
		method: 'POST',
		headers: {
			'Content-Type': 'application/json',
			Authorization: `Bearer ${settings.apiKey.trim()}`,
		},
		body: JSON.stringify({
			model: settings.model,
			temperature: 0.2,
			stream: true,
			messages: buildMessages(settings, text),
		}),
		signal: options.signal,
	});

	if (!response.ok) {
		const body = await response.text().catch(() => '');
		throw new Error(describeHttpError(response.status, body));
	}
	if (!response.body) throw new Error('流式响应不可用。');

	const reader = response.body.getReader();
	const decoder = new TextDecoder();
	let buffer = '';
	let full = '';

	while (true) {
		const { done, value } = await reader.read();
		if (done) break;

		buffer += decoder.decode(value, { stream: true });
		const events = buffer.split('\n\n');
		buffer = events.pop() ?? '';

		for (const event of events) {
			for (const line of event.split('\n')) {
				if (!line.startsWith('data:')) continue;
				const data = line.slice(5).trim();
				if (!data || data === '[DONE]') continue;
				try {
					const json = JSON.parse(data) as {
						choices?: Array<{ delta?: { content?: unknown } }>;
					};
					const delta = json.choices?.[0]?.delta?.content;
					if (typeof delta === 'string' && delta) {
						full += delta;
						options.onChunk?.(delta, full);
					}
				} catch {
					// 忽略无法解析的心跳/注释行。
				}
			}
		}
	}

	const result = full.trim();
	if (!result) throw new Error('翻译接口返回了空结果。');

	return {
		text: result,
		engineLabel: openAiLabel(settings),
		engineId: 'openai',
	};
}

async function translateWithGoogleFree(
	settings: PdfTranslatorSettings,
	text: string,
	options: TranslateOptions,
): Promise<TranslationOutput> {
	const url =
		'https://clients5.google.com/translate_a/t?client=dict-chrome-ex' +
		`&sl=auto&tl=${encodeURIComponent(settings.targetLang)}&q=${encodeURIComponent(text)}`;

	const response = await withTimeout(
		requestUrl({ url, method: 'GET', throw: false }),
		options.signal,
	);

	throwIfAborted(options.signal);
	if (response.status < 200 || response.status >= 300) {
		throw new Error(
			`免费翻译接口请求失败（HTTP ${response.status}）。可以在设置中填写 API Key，或稍后重试。`,
		);
	}

	const translated = extractGoogleFreeText(response.json);
	if (!translated) throw new Error('免费翻译接口返回了空结果。');

	return { text: translated, engineLabel: 'Google 免费翻译', engineId: 'google' };
}

function buildMessages(
	settings: PdfTranslatorSettings,
	text: string,
): Array<{ role: 'system' | 'user'; content: string }> {
	return [
		{ role: 'system', content: buildSystemPrompt(languageLabel(settings.targetLang), settings) },
		{ role: 'user', content: text },
	];
}

function buildSystemPrompt(targetLabel: string, settings: PdfTranslatorSettings): string {
	const terms = settings.glossary
		.map((entry) => ({ source: entry.source.trim(), target: entry.target.trim() }))
		.filter((entry) => entry.source && entry.target);

	const glossaryLine =
		terms.length > 0
			? `\n术语表（必须优先采用以下译法）：\n${terms.map((term) => `- ${term.source} → ${term.target}`).join('\n')}`
			: '';

	return `你是专业的学术论文译者。请把用户提供的文本翻译成${targetLabel}。
要求：
1. 准确、忠实，不增删信息；术语使用领域通用译法；
2. 公式、变量名、引用标记（如 [12]）、希腊字母与上下标保持原样；
3. 长句先直译再润色，保持学术书面语，不口语化；
4. 原文可能因公式、图表、分栏或换页而被截断，或由多段不连续文字合并而成；请先理解完整语义，再输出连贯译文，不要逐段硬译、不要遗漏片段；
5. 只输出译文，不要解释、不要加引号。${glossaryLine}`;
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

function isAbortError(error: unknown): boolean {
	return error instanceof Error && error.name === 'AbortError';
}

function throwIfAborted(signal: AbortSignal | undefined): void {
	if (signal?.aborted) {
		throw new DOMException('翻译已取消', 'AbortError');
	}
}

async function withTimeout<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T> {
	let timer: number | undefined;
	let abortHandler: (() => void) | undefined;

	const timeout = new Promise<never>((_resolve, reject) => {
		timer = window.setTimeout(() => {
			reject(new Error(`翻译请求超时（${REQUEST_TIMEOUT_MS / 1000} 秒）。`));
		}, REQUEST_TIMEOUT_MS);
	});

	const aborted = new Promise<never>((_resolve, reject) => {
		if (!signal) return;
		abortHandler = () => reject(new DOMException('翻译已取消', 'AbortError'));
		signal.addEventListener('abort', abortHandler, { once: true });
	});

	try {
		return await Promise.race([promise, timeout, aborted]);
	} finally {
		if (timer !== undefined) window.clearTimeout(timer);
		if (signal && abortHandler) signal.removeEventListener('abort', abortHandler);
	}
}
