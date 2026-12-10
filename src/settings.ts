import { App, Notice, PluginSettingTab, Setting } from 'obsidian';

import type PdfTranslatorPlugin from './main';
import { ENGINE_OPTIONS, TARGET_LANGUAGES } from './types';
import type { EngineId, GlossaryEntry } from './types';
import { GlossaryImportModal } from './ui/glossary-modal';

/** 插件设置页：引擎、Key、语言、缓存。 */
export class PdfTranslatorSettingTab extends PluginSettingTab {
	private readonly plugin: PdfTranslatorPlugin;
	private glossaryQuery = '';
	private glossaryListEl: HTMLElement | null = null;

	constructor(app: App, plugin: PdfTranslatorPlugin) {
		super(app, plugin);
		this.plugin = plugin;
	}

	display(): void {
		const { containerEl } = this;
		containerEl.empty();

		const currentEngine = ENGINE_OPTIONS.find((option) => option.id === this.plugin.settings.engine);

		new Setting(containerEl)
			.setName('翻译引擎')
			.setDesc(currentEngine?.description ?? '选择翻译服务')
			.addDropdown((dropdown) => {
				for (const option of ENGINE_OPTIONS) {
					dropdown.addOption(option.id, option.label);
				}
				dropdown.setValue(this.plugin.settings.engine).onChange(async (value) => {
					this.plugin.settings.engine = value as EngineId;
					await this.plugin.saveSettings();
					this.display();
				});
			});

		if (this.plugin.settings.engine !== 'google') {
			new Setting(containerEl)
				.setName('接口地址')
				.setDesc('OpenAI 兼容接口的 base URL。DeepSeek 默认为 https://api.deepseek.com。')
				.addText((text) =>
					text
						.setPlaceholder('https://api.deepseek.com')
						.setValue(this.plugin.settings.baseUrl)
						.onChange((value) => {
							this.plugin.settings.baseUrl = value.trim() || 'https://api.deepseek.com';
							this.plugin.scheduleSaveSettings();
						}),
				);

			new Setting(containerEl)
				.setName('模型')
				.setDesc('例如 deepseek-chat；换成其他 OpenAI 兼容模型也可以。')
				.addText((text) =>
					text
						.setPlaceholder('deepseek-chat')
						.setValue(this.plugin.settings.model)
						.onChange((value) => {
							this.plugin.settings.model = value.trim() || 'deepseek-chat';
							this.plugin.scheduleSaveSettings();
						}),
				);

			new Setting(containerEl)
				.setName('API Key')
				.setDesc(
					this.plugin.hasSecretStorage()
						? '保存在 Obsidian 的密钥存储（SecretStorage）中，不会写入插件数据文件。留空则「自动」模式会使用 Google。'
						: '当前 Obsidian 版本不支持密钥存储，Key 会保存在插件数据文件中。留空则「自动」模式会使用 Google。',
				)
				.addText((text) => {
					text.inputEl.type = 'password';
					text.inputEl.autocomplete = 'off';
					text
						.setPlaceholder('sk-...')
						.setValue(this.plugin.settings.apiKey)
						.onChange(async (value) => {
							await this.plugin.updateApiKey(value);
						});
				});
		}

		new Setting(containerEl)
			.setName('目标语言')
			.setDesc('译文使用的语言。')
			.addDropdown((dropdown) => {
				for (const lang of TARGET_LANGUAGES) {
					dropdown.addOption(lang.code, lang.label);
				}
				dropdown.setValue(this.plugin.settings.targetLang).onChange(async (value) => {
					this.plugin.settings.targetLang = value;
					await this.plugin.saveSettings();
				});
			});

		const fileInput = document.createElement('input');
		fileInput.type = 'file';
		fileInput.accept = '.txt,.md,.csv,.json';
		fileInput.className = 'pst-hidden-file-input';
		fileInput.addEventListener('change', () => {
			const file = fileInput.files?.[0];
			if (file) void this.importGlossaryFile(file);
			fileInput.value = '';
		});
		containerEl.appendChild(fileInput);

		new Setting(containerEl)
			.setName('术语表')
			.setDesc('术语会注入 DeepSeek 提示词，并参与缓存键；修改后旧译文不会命中。')
			.addButton((button) =>
				button.setButtonText('添加术语').onClick(async () => {
					this.plugin.settings.glossary.push({ source: '', target: '' });
					await this.plugin.saveSettings();
					this.display();
				}),
			)
			.addButton((button) =>
				button.setButtonText('粘贴导入').onClick(() => {
					this.openImportModal();
				}),
			)
			.addButton((button) =>
				button.setButtonText('从文件导入').onClick(() => {
					fileInput.click();
				}),
			)
			.addButton((button) =>
				button.setButtonText('导出').onClick(() => {
					void this.exportGlossary();
				}),
			);

		new Setting(containerEl).setName('搜索术语').addSearch((search) =>
			search.setPlaceholder('按原词或译法搜索…').setValue(this.glossaryQuery).onChange((value) => {
				this.glossaryQuery = value;
				this.renderGlossaryRows();
			}),
		);

		this.glossaryListEl = containerEl.createDiv({ cls: 'pst-glossary-list' });
		this.renderGlossaryRows();

		new Setting(containerEl)
			.setName('流式输出')
			.setDesc('优先逐字显示译文；若接口不支持或受跨域限制，会自动回退为一次性返回。')
			.addToggle((toggle) =>
				toggle.setValue(this.plugin.settings.streaming).onChange(async (value) => {
					this.plugin.settings.streaming = value;
					await this.plugin.saveSettings();
				}),
			);

		new Setting(containerEl)
			.setName('使用翻译缓存')
			.setDesc('相同原文在同一引擎/模型/语言/术语表下只请求一次，命中缓存时立即返回。')
			.addToggle((toggle) =>
				toggle.setValue(this.plugin.settings.cacheEnabled).onChange(async (value) => {
					this.plugin.settings.cacheEnabled = value;
					await this.plugin.saveSettings();
				}),
			);

		new Setting(containerEl)
			.setName('清空翻译缓存')
			.setDesc('删除本机缓存文件中的全部译文。')
			.addButton((button) =>
				button.setButtonText('清空').onClick(async () => {
					await this.plugin.clearCache();
					new Notice('翻译缓存已清空');
				}),
			);

		new Setting(containerEl)
			.setName('清空译文历史')
			.setDesc('删除右侧边栏「译文历史」中的全部记录（不影响笔记中的内容）。')
			.addButton((button) =>
				button.setButtonText('清空').onClick(async () => {
					await this.plugin.clearHistory();
					new Notice('译文历史已清空');
				}),
			);

		containerEl.createEl('p', {
			text: '说明：本插件只在点击「翻译」或按下快捷键时发送选中文本，不会上传笔记或 PDF 文件。',
			cls: 'setting-item-description',
		});
	}

	private renderGlossaryRows(): void {
		const list = this.glossaryListEl;
		if (!list) return;
		list.empty();

		const query = this.glossaryQuery.trim().toLowerCase();
		const entries = this.plugin.settings.glossary
			.map((entry, index) => ({ entry, index }))
			.filter(
				({ entry }) =>
					!query ||
					entry.source.toLowerCase().includes(query) ||
					entry.target.toLowerCase().includes(query),
			);

		if (entries.length === 0) {
			list.createEl('p', {
				text: query
					? '没有匹配的术语。'
					: '还没有术语。点「添加术语」或「导入」开始维护。',
				cls: 'setting-item-description',
			});
			return;
		}

		for (const { entry, index } of entries) {
			new Setting(list)
				.setClass('pst-glossary-row')
				.addText((text) =>
					text
						.setPlaceholder('原词，例如 attention')
						.setValue(entry.source)
						.onChange((value) => {
							entry.source = value;
							this.plugin.scheduleSaveSettings();
						}),
				)
				.addText((text) =>
					text
						.setPlaceholder('译法，例如 注意力')
						.setValue(entry.target)
						.onChange((value) => {
							entry.target = value;
							this.plugin.scheduleSaveSettings();
						}),
				)
				.addExtraButton((button) =>
					button
						.setIcon('trash')
						.setTooltip('删除这条术语')
						.onClick(async () => {
							this.plugin.settings.glossary.splice(index, 1);
							await this.plugin.saveSettings();
							this.display();
						}),
				);
		}
	}

	private openImportModal(): void {
		new GlossaryImportModal(this.app, (text) => {
			void this.importGlossary(text);
		}).open();
	}

	private async importGlossary(text: string): Promise<void> {
		const parsed = parseGlossaryText(text);
		if (parsed.length === 0) {
			new Notice('没有识别到术语，请使用「原词 = 译法」格式。');
			return;
		}
		await this.mergeGlossary(parsed);
	}

	private async importGlossaryFile(file: File): Promise<void> {
		let text = '';
		try {
			text = await file.text();
		} catch {
			new Notice('读取文件失败');
			return;
		}

		const extension = file.name.split('.').pop()?.toLowerCase();
		let terms: GlossaryEntry[] = [];
		if (extension === 'json') {
			terms = parseGlossaryJson(text);
		} else if (extension === 'csv') {
			terms = parseGlossaryText(text, ',');
		} else {
			terms = parseGlossaryText(text);
		}

		if (terms.length === 0) {
			new Notice('文件中没有识别到术语（支持 txt / csv / json）');
			return;
		}
		await this.mergeGlossary(terms);
	}

	private async mergeGlossary(terms: GlossaryEntry[]): Promise<void> {
		let added = 0;
		let updated = 0;
		for (const term of terms) {
			const existing = this.plugin.settings.glossary.find(
				(entry) => entry.source.trim().toLowerCase() === term.source.toLowerCase(),
			);
			if (existing) {
				existing.target = term.target;
				updated += 1;
			} else {
				this.plugin.settings.glossary.push(term);
				added += 1;
			}
		}
		await this.plugin.saveSettings();
		this.display();
		new Notice(`术语表已更新：新增 ${added} 条，更新 ${updated} 条`);
	}

	private async exportGlossary(): Promise<void> {
		if (this.plugin.settings.glossary.length === 0) {
			new Notice('术语表为空');
			return;
		}
		const lines = this.plugin.settings.glossary
			.filter((entry) => entry.source.trim() && entry.target.trim())
			.map((entry) => `${entry.source} = ${entry.target}`)
			.join('\n');
		if (!lines) {
			new Notice('术语表为空');
			return;
		}
		try {
			await navigator.clipboard.writeText(lines);
			new Notice('术语表已复制到剪贴板');
		} catch {
			new Notice('复制失败');
		}
	}
}

function parseGlossaryText(text: string, delimiter?: string): GlossaryEntry[] {
	const lines = text
		.split(/\r?\n/)
		.map((line) => line.trim())
		.filter((line) => line && !line.startsWith('#'));

	const result: GlossaryEntry[] = [];
	for (const [index, line] of lines.entries()) {
		const separator = delimiter ?? (line.includes('=>') ? '=>' : line.includes('\t') ? '\t' : '=');
		const position = line.indexOf(separator);
		if (position < 0) continue;

		const source = line.slice(0, position).trim();
		const target = line.slice(position + separator.length).trim();
		if (!source || !target) continue;

		// 跳过 CSV 表头。
		if (
			index === 0 &&
			/^(source|term|word|原词|原文)$/i.test(source) &&
			/^(target|translation|meaning|译法|译文)$/i.test(target)
		) {
			continue;
		}
		result.push({ source, target });
	}
	return result;
}

function parseGlossaryJson(text: string): GlossaryEntry[] {
	try {
		const data = JSON.parse(text) as unknown;
		if (Array.isArray(data)) {
			return data
				.map((item) => {
					if (!item || typeof item !== 'object') return null;
					const record = item as Record<string, unknown>;
					const source = record.source ?? record.term ?? record.word;
					const target = record.target ?? record.translation ?? record.meaning;
					return typeof source === 'string' && typeof target === 'string'
						? { source: source.trim(), target: target.trim() }
						: null;
				})
				.filter((entry): entry is GlossaryEntry => !!entry && !!entry.source && !!entry.target);
		}
		if (data && typeof data === 'object') {
			return Object.entries(data as Record<string, unknown>)
				.map(([source, target]) =>
					typeof target === 'string'
						? { source: source.trim(), target: target.trim() }
						: null,
				)
				.filter((entry): entry is GlossaryEntry => !!entry && !!entry.source && !!entry.target);
		}
	} catch {
		return [];
	}
	return [];
}


