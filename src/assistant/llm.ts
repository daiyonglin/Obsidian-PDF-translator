import { requestUrl } from 'obsidian';

import type { PdfTranslatorSettings } from '../types';
import { normalizeChatCompletionsEndpoint } from '../utils/llm-endpoint';
import type { AssistantModelConfig } from './model-config';
import { assistantModelConfig, assistantModelError } from './model-config';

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

function endpoint(config: AssistantModelConfig): string {
	return normalizeChatCompletionsEndpoint(config.baseUrl);
}

function headers(config: AssistantModelConfig): Record<string, string> {
	return {
		'Content-Type': 'application/json',
		Authorization: `Bearer ${config.apiKey.trim()}`,
	};
}

function body(config: AssistantModelConfig, messages: LlmMessage[], options: LlmOptions, stream: boolean): string {
	return JSON.stringify({
		model: config.model,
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
	const config = assistantModelConfig(settings);
	if (!config) throw new Error(assistantModelError(settings));
	if (settings.streaming && options.onChunk) {
		try {
			return await streamCompletion(config, messages, options);
		} catch (error) {
			if (isAbortError(error) || options.signal?.aborted) throw error;
			if (!(error instanceof TypeError)) throw error;
		}
	}
	return requestCompletion(config, messages, options);
}

async function requestCompletion(
	config: AssistantModelConfig,
	messages: LlmMessage[],
	options: LlmOptions,
): Promise<string> {
	const response = await withTimeout(
		requestUrl({
			url: endpoint(config),
			method: 'POST',
			contentType: 'application/json',
			headers: headers(config),
			body: body(config, messages, options, false),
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
	config: AssistantModelConfig,
	messages: LlmMessage[],
	options: LlmOptions,
): Promise<string> {
	const net = getElectronNet();
	if (net) {
		try {
			return await streamWithElectronNet(net, config, messages, options);
		} catch (error) {
			if (isAbortError(error) || options.signal?.aborted) throw error;
			if (error instanceof Error && error.name === 'HttpStatusError') throw error;
			// Electron net 不可用时继续尝试 renderer fetch。
		}
	}
	const response = await window.fetch(endpoint(config), {
		method: 'POST',
		headers: headers(config),
		body: body(config, messages, options, true),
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

interface ElectronRequestLike {
	on(event: 'response', listener: (response: ElectronResponseLike) => void): void;
	on(event: 'error', listener: (error: Error) => void): void;
	setHeader(name: string, value: string): void;
	write(data: string): void;
	end(): void;
	abort(): void;
}

interface ElectronResponseLike {
	statusCode: number;
	on(event: 'data', listener: (chunk: { toString(): string }) => void): void;
	on(event: 'end', listener: () => void): void;
	on(event: 'error', listener: (error: Error) => void): void;
}

interface ElectronNetLike {
	request(options: { method: string; url: string }): ElectronRequestLike;
}

function getElectronNet(): ElectronNetLike | null {
	const electron = (window as unknown as { electron?: { remote?: { net?: ElectronNetLike } } })
		.electron;
	return electron?.remote?.net ?? null;
}

/** Electron renderer 的 fetch 受 CORS 限制；桌面端用 remote.net 获得真正的流式响应。 */
function streamWithElectronNet(
	net: ElectronNetLike,
	config: AssistantModelConfig,
	messages: LlmMessage[],
	options: LlmOptions,
): Promise<string> {
	return new Promise<string>((resolve, reject) => {
		const request = net.request({ method: 'POST', url: endpoint(config) });
		for (const [name, value] of Object.entries(headers(config))) {
			request.setHeader(name, value);
		}
		let buffer = '';
		let full = '';
		let settled = false;
		const cleanup = (): void => {
			options.signal?.removeEventListener('abort', onAbort);
		};
		const finish = (error: Error | null, value?: string): void => {
			if (settled) return;
			settled = true;
			cleanup();
			if (error) reject(error);
			else resolve(value ?? '');
		};
		const onAbort = (): void => {
			try {
				request.abort();
			} catch {
				// ignore
			}
			finish(new DOMException('请求已取消', 'AbortError'));
		};
		options.signal?.addEventListener('abort', onAbort, { once: true });

		request.on('response', (response) => {
			let errorBody = '';
			if (response.statusCode < 200 || response.statusCode >= 300) {
				response.on('data', (chunk) => {
					errorBody += chunk.toString();
				});
				response.on('end', () => {
					const error = new Error(describeError(response.statusCode, errorBody));
					error.name = 'HttpStatusError';
					finish(error);
				});
				return;
			}

			response.on('data', (chunk) => {
				buffer += chunk.toString();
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
			});
			response.on('end', () => {
				const result = full.trim();
				if (!result) finish(new Error('阅读助手返回了空结果。'));
				else finish(null, result);
			});
			response.on('error', (error) => finish(error));
		});
		request.on('error', (error) => finish(error));
		request.write(body(config, messages, options, true));
		request.end();
	});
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
