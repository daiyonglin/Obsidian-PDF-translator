import { ItemView, Notice, WorkspaceLeaf, moment, setIcon } from 'obsidian';

import type PdfTranslatorPlugin from '../main';
import type { HistoryEntry } from './store';

export const HISTORY_VIEW_TYPE = 'pst-history';

/** 右侧边栏：译文历史。 */
export class TranslationHistoryView extends ItemView {
	private readonly plugin: PdfTranslatorPlugin;
	private query = '';
	private listEl: HTMLDivElement | null = null;
	private countEl: HTMLSpanElement | null = null;

	constructor(leaf: WorkspaceLeaf, plugin: PdfTranslatorPlugin) {
		super(leaf);
		this.plugin = plugin;
	}

	getViewType(): string {
		return HISTORY_VIEW_TYPE;
	}

	getDisplayText(): string {
		return '译文历史';
	}

	getIcon(): string {
		return 'languages';
	}

	async onOpen(): Promise<void> {
		this.buildShell();
		this.renderList();
	}

	/** 新译文写入后由插件调用。 */
	refresh(): void {
		this.renderList();
	}

	private buildShell(): void {
		const root = this.contentEl;
		root.empty();
		root.addClass('pst-history');

		const header = root.createDiv({ cls: 'pst-history-header' });
		const title = header.createDiv({ cls: 'pst-history-title', text: '译文历史' });
		this.countEl = title.createSpan({ cls: 'pst-history-count' });

		const actions = header.createDiv({ cls: 'pst-history-header-actions' });
		const clear = actions.createEl('button', {
			cls: 'pst-icon-btn',
			attr: { 'aria-label': '清空译文历史' },
		});
		setIcon(clear, 'trash');
		clear.addEventListener('click', () => {
			void this.clearAll();
		});

		const search = root.createEl('input', {
			cls: 'pst-history-search',
			attr: { type: 'search', placeholder: '搜索原文、译文或文件名…' },
		});
		search.addEventListener('input', () => {
			this.query = search.value;
			this.renderList();
		});

		this.listEl = root.createDiv({ cls: 'pst-history-list' });
	}

	private renderList(): void {
		const list = this.listEl;
		if (!list) return;
		list.empty();

		const entries = this.plugin.history.search(this.query);
		if (this.countEl) this.countEl.setText(`${entries.length}`);

		if (entries.length === 0) {
			list.createDiv({
				cls: 'pst-history-empty',
				text: this.query ? '没有匹配的记录' : '还没有译文。在 PDF 中划选文本翻译后会自动记录。',
			});
			return;
		}

		for (const entry of entries) {
			list.appendChild(this.buildItem(entry));
		}
	}

	private buildItem(entry: HistoryEntry): HTMLDivElement {
		const item = document.createElement('div');
		item.className = 'pst-history-item';

		const meta = document.createElement('div');
		meta.className = 'pst-history-meta';
		const pageLabel = entry.page ? `p.${entry.page}` : '页码未知';
		meta.textContent = [
			entry.fileName,
			pageLabel,
			entry.engineLabel,
			moment(entry.ts).format('MM-DD HH:mm'),
		].join(' · ');

		const source = document.createElement('div');
		source.className = 'pst-history-source';
		source.textContent = entry.text;

		const translation = document.createElement('div');
		translation.className = 'pst-history-translation';
		translation.textContent = entry.translation;

		const actions = document.createElement('div');
		actions.className = 'pst-history-actions';

		const copy = document.createElement('button');
		copy.className = 'pst-btn';
		copy.textContent = '复制';
		copy.addEventListener('click', () => {
			void navigator.clipboard.writeText(entry.translation).then(
				() => new Notice('已复制译文'),
				() => new Notice('复制失败'),
			);
		});

		const insert = document.createElement('button');
		insert.className = 'pst-btn';
		insert.textContent = '记入笔记';
		insert.addEventListener('click', () => {
			const ok = this.plugin.insertHistoryEntry(entry);
			if (ok) new Notice('已记入笔记');
		});

		const remove = document.createElement('button');
		remove.className = 'pst-btn';
		remove.textContent = '删除';
		remove.addEventListener('click', () => {
			void this.plugin.history.remove(entry.id).then(() => this.renderList());
		});

		actions.append(copy, insert, remove);
		item.append(meta, source, translation, actions);
		return item;
	}

	private async clearAll(): Promise<void> {
		await this.plugin.history.clear();
		this.renderList();
		new Notice('译文历史已清空');
	}
}
