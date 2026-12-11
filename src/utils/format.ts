const pad = (value: number): string => String(value).padStart(2, '0');

/** 历史条目使用的短时间：MM-DD HH:mm。 */
export function formatShortTime(timestamp: number): string {
	const date = new Date(timestamp);
	return `${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** 笔记页脚使用的完整时间：YYYY-MM-DD HH:mm。 */
export function formatLongTime(date: Date = new Date()): string {
	return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
