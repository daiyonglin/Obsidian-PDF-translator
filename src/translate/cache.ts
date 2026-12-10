const CACHE_VERSION = 1;
const MAX_ENTRIES = 500;
const TTL_MS = 30 * 24 * 60 * 60 * 1000;

export interface CachedTranslation {
	text: string;
	engineLabel: string;
	ts: number;
}

interface CacheFile {
	version: number;
	entries: Record<string, CachedTranslation>;
}

interface CacheIO {
	load(): Promise<string | null>;
	save(data: string): Promise<void>;
}

/**
 * 翻译缓存：内存 Map + 防抖落盘。
 *
 * Key 由「引擎 + 模型 + 目标语言 + 原文」组成，切换引擎或模型不会命中旧译文。
 */
export class TranslationCache {
	private readonly entries = new Map<string, CachedTranslation>();
	private saveTimer: number | null = null;

	constructor(private readonly io: CacheIO) {}

	static key(
		engineId: string,
		model: string,
		targetLang: string,
		glossarySignature: string,
		text: string,
	): string {
		return `${engineId}|${model}|${targetLang}|${hash(glossarySignature)}|${hash(text)}`;
	}

	async load(): Promise<void> {
		const raw = await this.io.load();
		if (!raw) return;

		try {
			const parsed = JSON.parse(raw) as Partial<CacheFile>;
			if (parsed.version !== CACHE_VERSION || !parsed.entries) return;
			for (const [key, entry] of Object.entries(parsed.entries)) {
				if (isValidEntry(entry) && Date.now() - entry.ts < TTL_MS) {
					this.entries.set(key, entry);
				}
			}
			this.trim();
		} catch {
			// 缓存文件损坏时直接忽略，不影响插件运行。
		}
	}

	get(key: string): CachedTranslation | undefined {
		const entry = this.entries.get(key);
		if (!entry) return undefined;
		if (Date.now() - entry.ts > TTL_MS) {
			this.entries.delete(key);
			return undefined;
		}
		return entry;
	}

	set(key: string, text: string, engineLabel: string): void {
		this.entries.set(key, { text, engineLabel, ts: Date.now() });
		this.trim();
		this.scheduleSave();
	}

	async clear(): Promise<void> {
		this.entries.clear();
		await this.flush();
	}

	dispose(): void {
		if (this.saveTimer !== null) {
			window.clearTimeout(this.saveTimer);
			this.saveTimer = null;
		}
		void this.flush();
	}

	private trim(): void {
		while (this.entries.size > MAX_ENTRIES) {
			const oldest = this.entries.keys().next().value;
			if (oldest === undefined) break;
			this.entries.delete(oldest);
		}
	}

	private scheduleSave(): void {
		if (this.saveTimer !== null) return;
		this.saveTimer = window.setTimeout(() => {
			this.saveTimer = null;
			void this.flush();
		}, 2000);
	}

	async flush(): Promise<void> {
		const data: CacheFile = {
			version: CACHE_VERSION,
			entries: Object.fromEntries(this.entries),
		};
		try {
			await this.io.save(JSON.stringify(data));
		} catch {
			// 写盘失败不阻塞翻译流程。
		}
	}
}

function isValidEntry(entry: unknown): entry is CachedTranslation {
	if (!entry || typeof entry !== 'object') return false;
	const value = entry as Partial<CachedTranslation>;
	return typeof value.text === 'string' && typeof value.engineLabel === 'string' && typeof value.ts === 'number';
}

/** 轻量哈希（FNV-1a 32 位），足够作为缓存键，避免把长原文当作键。 */
function hash(text: string): string {
	let value = 0x811c9dc5;
	for (let i = 0; i < text.length; i++) {
		value ^= text.charCodeAt(i);
		value = Math.imul(value, 0x01000193);
	}
	return `${(value >>> 0).toString(16)}-${text.length}`;
}
