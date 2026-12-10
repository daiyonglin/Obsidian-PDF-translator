export interface HistoryEntry {
	id: string;
	/** 原文。 */
	text: string;
	/** 译文。 */
	translation: string;
	/** 页码。 */
	page: number | null;
	/** PDF 文件名（用于展示）。 */
	fileName: string;
	/** PDF 在仓库中的路径（用于生成链接）。 */
	filePath: string;
	/** 引擎名。 */
	engineLabel: string;
	/** 时间戳。 */
	ts: number;
}

interface HistoryIO {
	load(): Promise<string | null>;
	save(data: string): Promise<void>;
}

const MAX_ENTRIES = 200;

/** 译文历史：内存列表 + 防抖落盘。 */
export class HistoryStore {
	private entries: HistoryEntry[] = [];
	private saveTimer: number | null = null;

	constructor(
		private readonly io: HistoryIO,
		private readonly maxEntries = MAX_ENTRIES,
	) {}

	async load(): Promise<void> {
		const raw = await this.io.load();
		if (!raw) return;
		try {
			const parsed = JSON.parse(raw) as unknown;
			if (!Array.isArray(parsed)) return;
			this.entries = parsed.filter(isHistoryEntry).slice(0, this.maxEntries);
		} catch {
			// 历史文件损坏时忽略。
		}
	}

	getAll(): HistoryEntry[] {
		return this.entries;
	}

	search(query: string): HistoryEntry[] {
		const keyword = query.trim().toLowerCase();
		if (!keyword) return this.entries;
		return this.entries.filter(
			(entry) =>
				entry.text.toLowerCase().includes(keyword) ||
				entry.translation.toLowerCase().includes(keyword) ||
				entry.fileName.toLowerCase().includes(keyword),
		);
	}

	add(entry: Omit<HistoryEntry, 'id' | 'ts'>): HistoryEntry {
		const record: HistoryEntry = {
			...entry,
			id: createId(),
			ts: Date.now(),
		};
		this.entries.unshift(record);
		if (this.entries.length > this.maxEntries) this.entries.length = this.maxEntries;
		this.scheduleSave();
		return record;
	}

	async remove(id: string): Promise<void> {
		this.entries = this.entries.filter((entry) => entry.id !== id);
		await this.flush();
	}

	async clear(): Promise<void> {
		this.entries = [];
		await this.flush();
	}

	dispose(): void {
		if (this.saveTimer !== null) {
			window.clearTimeout(this.saveTimer);
			this.saveTimer = null;
		}
		void this.flush();
	}

	private scheduleSave(): void {
		if (this.saveTimer !== null) return;
		this.saveTimer = window.setTimeout(() => {
			this.saveTimer = null;
			void this.flush();
		}, 2000);
	}

	async flush(): Promise<void> {
		try {
			await this.io.save(JSON.stringify(this.entries));
		} catch {
			// 写盘失败不影响使用。
		}
	}
}

function createId(): string {
	if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
		return crypto.randomUUID();
	}
	return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function isHistoryEntry(value: unknown): value is HistoryEntry {
	if (!value || typeof value !== 'object') return false;
	const entry = value as Partial<HistoryEntry>;
	return (
		typeof entry.id === 'string' &&
		typeof entry.text === 'string' &&
		typeof entry.translation === 'string' &&
		typeof entry.fileName === 'string' &&
		typeof entry.filePath === 'string' &&
		typeof entry.engineLabel === 'string' &&
		typeof entry.ts === 'number'
	);
}
