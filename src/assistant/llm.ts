import { requestUrl } from 'obsidian';

import type { PdfTranslatorSettings } from '../types';

export type LlmRole = 'system' | 'user' | 'assistant';

export interface LlmMessage {
	role: LlmRole;
	content: string;
}

export interface LlmOptions {
	signal?: AbortSignal;
	onChunk?: (delta: string, full: string) => void;
	temperature?: number;
	maxTokens?: number;
}

const REQUEST_TIMEOUT_MS = 120_000;

export function hasAssistantModel(settings: PdfTranslatorSettings): boolean {
	return !!settings.apiKey.trim() && settings.engine !== 'google';
}

function endpoint(settings: PdfTranslatorSettings): string {
	return `${settings.baseUrl.replace(/\/+$/, '')}/chat/completions`;
}

function headers(settings: PdfTranslatorSettings): Record<string, string> {
	return {
		'Content-Type': 'application/json',
		Authorization: `Bearer ${settings.apiKey.trim()}`,
	};
}

function body(settings: PdfTranslatorSettings, messages: LlmMessage[], options: LlmOptions, stream: boolean): string {
	return JSON.stringify({
		model: settings.model,
		temperature: options.temperature ?? 0.2,
		max_tokens: options.maxTokens ?? 2000,
		stream,
		messages,
	});
}

/** 非流式/流式聊天补全；流式失败时自动回退非流式。 */
export async function chatCompletion(
	settings: PdfTranslatorSettings,
	messages: LlmMessage[],
	options: LlmOptions = {},
): Promise<string> {
	if (!hasAssistantModel(settings)) {
		throw new Error('阅读助手需要 OpenAI 兼容的 API Key，请先在设置中配置。');
	}
	if (settings.streaming && options.onChunk) {
		try {
			return await streamCompletion(settings, messages, options);
		} catch (error) {
			if (isAbortError(error) || options.signal?.aborted) throw error;
			if (!(error instanceof TypeError)) throw error;
		}
	}
	return requestCompletion(settings, messages, options);
}

async function requestCompletion(
	settings: PdfTranslatorSettings,
	messages: LlmMessage[],
	options: LlmOptions,
): Promise<string> {
	const response = await withTimeout(
		requestUrl({
			url: endpoint(settings),
			method: 'POST',
			contentType: 'application/json',
			headers: headers(settings),
			body: body(settings, messages, options, false),
			throw: false,
		}),
		options.signal,
	);

	throwIfAborted(options.signal);
	if (response.status < 200 || response.status >= 300) {
		throw new Error(describeError(response.status, response.text));
	}
	const content = extractContent(response.json);
	if (!content) throw new Error('阅读助手返回了空结果。');
	return content;
}

async function streamCompletion(
	settings: PdfTranslatorSettings,
	messages: LlmMessage[],
	options: LlmOptions,
): Promise<string> {
	const response = await window.fetch(endpoint(settings), {
		method: 'POST',
		headers: headers(settings),
		body: body(settings, messages, options, true),
		signal: options.signal,
	});
	if (!response.ok) {
		const text = await response.text().catch(() => '');
		throw new Error(describeError(response.status, text));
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
					// 忽略心跳/注释。
				}
			}
		}
	}
	const result = full.trim();
	if (!result) throw new Error('阅读助手返回了空结果。');
	return result;
}

function extractContent(json: unknown): string | null {
	const content = (json as { choices?: Array<{ message?: { content?: unknown } }> })?.choices?.[0]
		?.message?.content;
	if (typeof content !== 'string') return null;
	const trimmed = content.trim();
	return trimmed || null;
}

function describeError(status: number, body: string): string {
	if (status === 401 || status === 403) {
		return `API Key 无效或没有权限（HTTP ${status}）。`;
	}
	if (status === 429) return '请求过于频繁（HTTP 429），请稍后再试。';
	const detail = body.trim().slice(0, 300);
	return `阅读助手请求失败（HTTP ${status}）${detail ? `：${detail}` : ''}`;
}

function isAbortError(error: unknown): boolean {
	return error instanceof Error && error.name === 'AbortError';
}

function throwIfAborted(signal: AbortSignal | undefined): void {
	if (signal?.aborted) throw new DOMException('请求已取消', 'AbortError');
}

async function withTimeout<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T> {
	let timer: number | undefined;
	const timeout = new Promise<never>((_resolve, reject) => {
		timer = window.setTimeout(() => {
			reject(new Error(`阅读助手请求超时（${REQUEST_TIMEOUT_MS / 1000} 秒）。`));
		}, REQUEST_TIMEOUT_MS);
	});
	try {
		return await Promise.race([promise, timeout]);
	} finally {
		if (timer !== undefined) window.clearTimeout(timer);
		void signal;
	}
}
