/** LLM 翻译请求的统一超时（毫秒）。 */
export const LLM_REQUEST_TIMEOUT_MS = 120_000;

export class StreamHttpError extends Error {
	constructor(
		readonly status: number,
		readonly responseBody: string,
	) {
		super(`HTTP ${status}`);
		this.name = 'StreamHttpError';
	}
}

export class StreamTimeoutError extends Error {
	constructor(timeoutMs: number) {
		super(`翻译请求超时（${Math.round(timeoutMs / 1000)} 秒）。`);
		this.name = 'StreamTimeoutError';
	}
}

export interface StreamChatRequest {
	url: string;
	headers: Record<string, string>;
	body: string;
	signal?: AbortSignal;
	timeoutMs?: number;
	onChunk?: (delta: string, full: string) => void;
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

/**
 * 流式调用 OpenAI 兼容 Chat Completions。
 *
 * 桌面端优先用 Electron remote.net，绕过 renderer 的 CORS 限制；
 * 不可用时退回 window.fetch；两者都失败时由调用方决定是否回退非流式。
 */
export async function streamChatCompletion(request: StreamChatRequest): Promise<string> {
	const net = getElectronNet();
	if (net) {
		try {
			return await streamWithElectronNet(net, request);
		} catch (error) {
			if (shouldRethrowStreamError(error, request.signal)) throw error;
			// Electron net 不可用（例如被禁用）时继续尝试 fetch。
		}
	}
	return streamWithFetch(request);
}

function shouldRethrowStreamError(error: unknown, signal?: AbortSignal): boolean {
	if (signal?.aborted) return true;
	if (error instanceof Error) {
		if (error.name === 'AbortError') return true;
		if (error.name === 'StreamHttpError' || error.name === 'StreamTimeoutError') return true;
	}
	return false;
}

function streamWithElectronNet(net: ElectronNetLike, request: StreamChatRequest): Promise<string> {
	const timeoutMs = request.timeoutMs ?? LLM_REQUEST_TIMEOUT_MS;
	return new Promise<string>((resolve, reject) => {
		if (request.signal?.aborted) {
			reject(new DOMException('翻译已取消', 'AbortError'));
			return;
		}
		const req = net.request({ method: 'POST', url: request.url });
		for (const [name, value] of Object.entries(request.headers)) req.setHeader(name, value);

		let buffer = '';
		let full = '';
		let settled = false;
		let timeout: number | undefined;

		const cleanup = (): void => {
			if (timeout !== undefined) window.clearTimeout(timeout);
			request.signal?.removeEventListener('abort', onAbort);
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
				req.abort();
			} catch {
				// ignore
			}
			finish(new DOMException('翻译已取消', 'AbortError'));
		};
		request.signal?.addEventListener('abort', onAbort, { once: true });
		timeout = window.setTimeout(() => {
			try {
				req.abort();
			} catch {
				// ignore
			}
			finish(new StreamTimeoutError(timeoutMs));
		}, timeoutMs);

		req.on('response', (response) => {
			let errorBody = '';
			if (response.statusCode < 200 || response.statusCode >= 300) {
				response.on('data', (chunk) => {
					errorBody += chunk.toString();
				});
				response.on('end', () => finish(new StreamHttpError(response.statusCode, errorBody)));
				response.on('error', (error) => finish(error));
				return;
			}

			response.on('data', (chunk) => {
				buffer += chunk.toString().replace(/\r\n/g, '\n');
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
								request.onChunk?.(delta, full);
							}
						} catch {
							// 忽略心跳/注释。
						}
					}
				}
			});
			response.on('end', () => {
				const result = full.trim();
				if (!result) finish(new Error('翻译接口返回了空结果。'));
				else finish(null, result);
			});
			response.on('error', (error) => finish(error));
		});
		req.on('error', (error) => finish(error));
		req.write(request.body);
		req.end();
	});
}

async function streamWithFetch(request: StreamChatRequest): Promise<string> {
	const timeoutMs = request.timeoutMs ?? LLM_REQUEST_TIMEOUT_MS;
	if (request.signal?.aborted) throw new DOMException('翻译已取消', 'AbortError');
	const controller = new AbortController();
	let timedOut = false;
	let timeout: number | undefined;
	const onAbort = (): void => controller.abort();
	request.signal?.addEventListener('abort', onAbort, { once: true });
	timeout = window.setTimeout(() => {
		timedOut = true;
		controller.abort();
	}, timeoutMs);

	try {
		const response = await window.fetch(request.url, {
			method: 'POST',
			headers: request.headers,
			body: request.body,
			signal: controller.signal,
		});
		if (!response.ok) {
			const body = await response.text().catch(() => '');
			throw new StreamHttpError(response.status, body);
		}
		if (!response.body) throw new Error('流式响应不可用。');

		const reader = response.body.getReader();
		const decoder = new TextDecoder();
		let buffer = '';
		let full = '';
		while (true) {
			const { done, value } = await reader.read();
			if (done) break;
			buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, '\n');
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
							request.onChunk?.(delta, full);
						}
					} catch {
						// 忽略心跳/注释。
					}
				}
			}
		}
		const result = full.trim();
		if (!result) throw new Error('翻译接口返回了空结果。');
		return result;
	} catch (error) {
		if (timedOut) throw new StreamTimeoutError(timeoutMs);
		if (request.signal?.aborted) throw new DOMException('翻译已取消', 'AbortError');
		throw error;
	} finally {
		if (timeout !== undefined) window.clearTimeout(timeout);
		request.signal?.removeEventListener('abort', onAbort);
	}
}
