/**
 * 归一化用户填写的 OpenAI 兼容 Chat Completions 地址。
 *
 * 用户可能填写：
 * - base URL：https://api.deepseek.com / https://api.openai.com/v1
 * - 完整地址：https://api.openai.com/v1/chat/completions
 * - 带末尾斜杠、查询参数或省略协议
 *
 * 规则保持向后兼容：已有 base URL 仍按原来的方式追加 `/chat/completions`；
 * 已经是 `/chat/completions` 的地址不会重复追加。
 */
export function normalizeChatCompletionsEndpoint(raw: string): string {
	const input = (raw ?? '').trim();
	if (!input) throw new Error('API 地址为空，请填写 OpenAI 兼容的接口地址。');

	let candidate = input;
	if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(candidate)) {
		// 允许用户粘贴不带协议的地址；本地服务默认 http，其余默认 https。
		const isLocal = /^(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])(?::\d+)?(?:\/|$)/i.test(candidate);
		candidate = `${isLocal ? 'http' : 'https'}://${candidate}`;
	}

	let url: URL;
	try {
		url = new URL(candidate);
	} catch {
		throw new Error(`API 地址无法解析：${input}`);
	}
	if (url.protocol !== 'http:' && url.protocol !== 'https:') {
		throw new Error(`API 地址只支持 http/https：${input}`);
	}

	const path = url.pathname.replace(/\/+$/, '');
	const lowerPath = path.toLowerCase();
	const chatSuffix = '/chat/completions';

	if (lowerPath.endsWith(chatSuffix)) {
		// 完整 Chat Completions 地址：保留原路径和查询参数，只去掉末尾斜杠。
		url.pathname = path;
		return url.toString();
	}

	if (
		lowerPath.endsWith('/responses') ||
		lowerPath.endsWith('/messages') ||
		lowerPath.endsWith('/api/chat')
	) {
		throw new Error(
			'当前只支持 OpenAI 兼容的 Chat Completions 接口；检测到 /responses、/messages 或 /api/chat 端点。请填写 base URL 或 .../chat/completions 地址。',
		);
	}

	if (!path || path === '/') {
		// OpenAI 官方裸域名需要 /v1；其他服务保持原有行为，避免破坏已有自定义网关。
		const prefix = url.hostname.toLowerCase() === 'api.openai.com' ? '/v1' : '';
		url.pathname = `${prefix}${chatSuffix}`;
		return url.toString();
	}

	// base URL 带有路径（/v1、/openai、/proxy 等）：只追加资源路径。
	url.pathname = `${path}${chatSuffix}`;
	return url.toString();
}
