const DEBUG = false;

/** 开发期调试日志；发布版本保持静默。 */
export function logDebug(...args: unknown[]): void {
	if (!DEBUG) return;
	globalThis.console.debug('[pst]', ...args);
}

/** 记录异常，便于在开发者工具中排查；用户可见的错误会显示在译文卡片中。 */
export function logError(...args: unknown[]): void {
	globalThis.console.error('[pst]', ...args);
}
