import type { App } from 'obsidian';

import type { PaperIndex, PaperSession } from './types';

const DEFAULT_SESSION = (paperId: string): PaperSession => ({
	paperId,
	messages: [],
	digest: [],
	memories: [],
	lastPage: null,
	updatedAt: Date.now(),
});

/** 本地记忆存储：插件数据目录下的 assistant/，不写入 vault 根目录。 */
export class AssistantStore {
	private readonly dir: string;
	private readonly sessionsDir: string;

	constructor(
		private readonly app: App,
		pluginId: string,
	) {
		this.dir = `${app.vault.configDir}/plugins/${pluginId}/assistant`;
		this.sessionsDir = `${this.dir}/sessions`;
	}

	async ensureDir(): Promise<void> {
		await this.ensure(this.dir);
		await this.ensure(this.sessionsDir);
	}

	private async ensure(path: string): Promise<void> {
		if (!(await this.app.vault.adapter.exists(path))) {
			await this.app.vault.adapter.mkdir(path);
		}
	}

	private async readJson<T>(path: string): Promise<T | null> {
		try {
			if (!(await this.app.vault.adapter.exists(path))) return null;
			const raw = await this.app.vault.adapter.read(path);
			return JSON.parse(raw) as T;
		} catch {
			return null;
		}
	}

	private async writeJson(path: string, data: unknown): Promise<void> {
		await this.ensureDir();
		await this.app.vault.adapter.write(path, JSON.stringify(data));
	}

	async loadPaper(id: string): Promise<PaperIndex | null> {
		const paper = await this.readJson<PaperIndex>(`${this.dir}/papers/${id}.json`);
		if (!paper) return null;
		if (!Array.isArray(paper.pages) || !Array.isArray(paper.chunks)) return null;
		return paper;
	}

	async savePaper(paper: PaperIndex): Promise<void> {
		await this.ensure(`${this.dir}/papers`);
		await this.writeJson(`${this.dir}/papers/${paper.id}.json`, paper);
	}

	async loadSession(paperId: string): Promise<PaperSession> {
		const session = await this.readJson<PaperSession>(`${this.sessionsDir}/${paperId}.json`);
		if (!session || !Array.isArray(session.messages)) return DEFAULT_SESSION(paperId);
		return {
			...DEFAULT_SESSION(paperId),
			...session,
			digest: Array.isArray(session.digest) ? session.digest : [],
			memories: Array.isArray(session.memories) ? session.memories : [],
		};
	}

	async saveSession(session: PaperSession): Promise<void> {
		await this.ensure(this.sessionsDir);
		await this.writeJson(`${this.sessionsDir}/${session.paperId}.json`, session);
	}

	async deletePaper(paperId: string): Promise<void> {
		for (const path of [
			`${this.dir}/papers/${paperId}.json`,
			`${this.sessionsDir}/${paperId}.json`,
		]) {
			try {
				if (await this.app.vault.adapter.exists(path)) {
					await this.app.vault.adapter.remove(path);
				}
			} catch {
				// 忽略删除失败，不阻断主流程。
			}
		}
	}
}
