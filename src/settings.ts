import { App, Notice, PluginSettingTab, Setting } from 'obsidian';
import type { SettingDefinition, SettingDefinitionItem, SettingGroupItem } from 'obsidian';

import type PdfTranslatorPlugin from './main';
import { ENGINE_OPTIONS, TARGET_LANGUAGES } from './types';
import type { AssistantModelSource, EngineId, GlossaryEntry } from './types';
import { GlossaryImportModal } from './ui/glossary-modal';

/** 插件设置页：引擎、Key、语言、术语表、缓存。 */
export class PdfTranslatorSettingTab extends PluginSettingTab {
	private readonly plugin: PdfTranslatorPlugin;

	constructor(app: App, plugin: PdfTranslatorPlugin) {
		super(app, plugin);
		this.plugin = plugin;
	}

	getSettingDefinitions(): SettingDefinitionItem[] {
		const all = this.buildDefinitions();
		const pick = (names: string[]): SettingGroupItem[] =>
			all.filter(
				(item): item is SettingDefinition =>
					!('type' in item) && names.includes(item.name),
			);
		return [
			{
				type: 'group',
				heading: '翻译与引擎',
				items: pick([
					'翻译引擎',
					'翻译接口地址',
					'翻译模型',
					'翻译 API 密钥',
					'目标语言',
					'流式输出',
					'使用翻译缓存',
				]),
			},
			{
				type: 'group',
				heading: '术语表',
				items: pick([
					'术语表',
					'粘贴导入术语',
					'从文件导入术语',
					'导出术语到剪贴板',
				]),
			},
			{
				type: 'group',
				heading: '阅读助手',
				items: pick([
					'阅读助手',
					'助手模型来源',
					'助手 API 地址',
					'助手模型',
					'助手 API 密钥',
					'打开 PDF 时建立索引',
					'上下文上限',
					'自动记忆',
				]),
			},
			{
				type: 'group',
				heading: '数据与维护',
				items: pick(['清空翻译缓存', '清空译文历史', '说明']),
			},
		];
	}

	private buildDefinitions(): SettingDefinitionItem[] {
		const settings = this.plugin.settings;
		const languageOptions = Object.fromEntries(
			TARGET_LANGUAGES.map((language) => [language.code, language.label]),
		);

		return [
			{
				name: '翻译引擎',
				desc: '选择翻译服务；「自动」优先使用 OpenAI 兼容接口，未配置 Key 时回退 Google。',
				render: (setting) => {
					setting.addDropdown((dropdown) => {
						for (const option of ENGINE_OPTIONS) {
							dropdown.addOption(option.id, option.label);
						}
						dropdown.setValue(this.plugin.settings.engine).onChange(async (value) => {
							this.plugin.settings.engine = value as EngineId;
							await this.plugin.saveSettings();
							this.update();
						});
					});
				},
			},
			{
				name: '翻译接口地址',
				desc: '翻译使用的 OpenAI 兼容接口地址，例如 https://api.deepseek.com 或 https://api.openai.com/v1。',
				visible: () => this.plugin.settings.engine !== 'google',
				render: (setting) => this.renderBaseUrl(setting),
			},
			{
				name: '翻译模型',
				desc: '翻译使用的模型，例如 deepseek-chat、gpt-4o-mini，或你所用服务的模型 ID。',
				visible: () => this.plugin.settings.engine !== 'google',
				render: (setting) => this.renderModel(setting),
			},
			{
				name: '翻译 API 密钥',
				desc: this.plugin.hasSecretStorage()
					? '保存在 Obsidian 密钥存储中，不写入插件数据文件。留空时「自动」模式会使用 Google。'
					: '当前 Obsidian 版本不支持密钥存储，密钥会保存在插件数据文件中。',
				visible: () => this.plugin.settings.engine !== 'google',
				render: (setting) => this.renderApiKey(setting),
			},
			{
				name: '目标语言',
				desc: '译文使用的语言。',
				control: {
					type: 'dropdown',
					key: 'targetLang',
					defaultValue: 'zh',
					options: languageOptions,
				},
			},
			{
				type: 'list',
				heading: '术语表',
				emptyState: '还没有术语。点 + 添加，或使用下面的导入功能。',
				search: {
					placeholder: '按原词或译法搜索…',
					match: (definition, query) => {
						const value = query.trim().toLowerCase();
						return !value || definition.name.toLowerCase().includes(value);
					},
				},
				addItem: {
					name: '添加术语',
					action: () => {
						this.plugin.settings.glossary.push({ source: '', target: '' });
						void this.plugin.saveSettings().then(() => this.update());
					},
				},
				onDelete: (index) => {
					this.plugin.settings.glossary.splice(index, 1);
					void this.plugin.saveSettings().then(() => this.update());
				},
				items: settings.glossary.map((entry) => ({
					name: `${entry.source.trim() || '新术语'}${
						entry.target.trim() ? ` → ${entry.target.trim()}` : ''
					}`,
					render: (setting) => this.renderGlossaryItem(setting, entry),
				})),
			},
			{
				name: '粘贴导入术语',
				desc: '支持「原词 = 译法」「原词 => 译法」或 Tab 分隔的多行文本。',
				action: () => this.openImportModal(),
			},
			{
				name: '从文件导入术语',
				desc: '支持 txt、md、csv、json 文件；同名词条会更新译法。',
				action: () => this.pickGlossaryFile(),
			},
			{
				name: '导出术语到剪贴板',
				desc: '按「原词 = 译法」格式复制全部术语。',
				action: () => {
					void this.exportGlossary();
				},
			},
			{
				name: '流式输出',
				desc: '优先逐字显示译文；接口不支持或受跨域限制时会自动回退。',
				control: {
					type: 'toggle',
					key: 'streaming',
					defaultValue: true,
				},
			},
			{
				name: '使用翻译缓存',
				desc: '相同原文在同一引擎、模型、语言和术语表下只请求一次。',
				control: {
					type: 'toggle',
					key: 'cacheEnabled',
					defaultValue: true,
				},
			},
			{
				name: '清空翻译缓存',
				desc: '删除本机缓存文件中的全部译文。',
				action: () => {
					void this.plugin.clearCache().then(() => new Notice('翻译缓存已清空'));
				},
			},
			{
				name: '清空译文历史',
				desc: '删除右侧边栏「译文历史」中的全部记录，不影响笔记中的内容。',
				action: () => {
					void this.plugin.clearHistory().then(() => new Notice('译文历史已清空'));
				},
			},
			{
				name: '阅读助手',
				desc: '在右侧边栏中针对当前论文提问。翻译和阅读助手的模型可以分开配置：翻译可用 Google，助手可单独用 DeepSeek / OpenAI 等接口。',
				control: {
					type: 'toggle',
					key: 'assistantEnabled',
					defaultValue: true,
				},
			},
			{
				name: '助手模型来源',
				desc: '跟随翻译：与翻译共用 API 地址、模型和密钥（翻译为 Google 时助手不可用）；独立配置：翻译和助手各用各的模型，适合「Google 翻译 + DeepSeek/OpenAI 讲解」。',
				render: (setting) => {
					setting.addDropdown((dropdown) => {
						dropdown
							.addOption('translation', '跟随翻译的 API 配置')
							.addOption('custom', '独立配置（翻译 / 助手不同模型）')
							.setValue(this.plugin.settings.assistantModelSource)
							.onChange(async (value) => {
								this.plugin.settings.assistantModelSource = value as AssistantModelSource;
								if (value === 'custom') await this.prepareAssistantCustomConfig();
								await this.plugin.saveSettings();
								this.update();
							});
					});
				},
			},
			{
				name: '助手 API 地址',
				desc: 'DeepSeek：https://api.deepseek.com；OpenAI：https://api.openai.com/v1；也可填写其他 OpenAI 兼容地址。',
				visible: () => this.plugin.settings.assistantModelSource === 'custom',
				render: (setting) => this.renderAssistantBaseUrl(setting),
			},
			{
				name: '助手模型',
				desc: '例如 deepseek-chat、gpt-4o-mini，或你所用服务的模型 ID。',
				visible: () => this.plugin.settings.assistantModelSource === 'custom',
				render: (setting) => this.renderAssistantModel(setting),
			},
			{
				name: '助手 API 密钥',
				desc: this.plugin.hasSecretStorage()
					? '阅读助手专用密钥，保存在 Obsidian 密钥存储中，与翻译密钥分开；不会写入插件数据文件。'
					: '当前 Obsidian 版本不支持密钥存储，助手密钥会保存在插件数据文件中。',
				visible: () => this.plugin.settings.assistantModelSource === 'custom',
				render: (setting) => this.renderAssistantApiKey(setting),
			},
			{
				name: '打开 PDF 时建立索引',
				desc: '后台提取整篇论文并生成摘要；关闭后仍可在打开助手时手动索引。',
				control: {
					type: 'toggle',
					key: 'assistantAutoIndex',
					defaultValue: true,
				},
			},
			{
				name: '上下文上限',
				desc: '单次问答可使用的最大上下文；越大越不容易忘记较早的问答，但请求成本更高。',
				render: (setting) => {
					const values = ['32000', '64000', '96000', '128000'];
					setting.addDropdown((dropdown) => {
						for (const value of values) {
							dropdown.addOption(value, `${Number(value) / 1000}k tokens`);
						}
						dropdown
							.setValue(String(this.plugin.settings.assistantContextTokens))
							.onChange(async (value) => {
								this.plugin.settings.assistantContextTokens = Number(value);
								await this.plugin.saveSettings();
								this.update();
							});
					});
				},
			},
			{
				name: '自动记忆',
				desc: '自动提取：有页码/引文的记忆直接保存；先审阅：全部进入待审列表；关闭：不写入记忆。',
				control: {
					type: 'dropdown',
					key: 'assistantAutoMemory',
					defaultValue: 'auto',
					options: {
						auto: '自动提取',
						review: '先审阅',
						off: '关闭',
					},
				},
			},
			{
				name: '说明',
				desc: '本插件只在点击「翻译」或使用快捷键时发送选中文本，不会上传笔记或 PDF 文件。',
			},
		];
	}

	private renderBaseUrl(setting: Setting): void {
		setting.addText((text) =>
			text
				.setPlaceholder('https://api.deepseek.com')
				.setValue(this.plugin.settings.baseUrl)
				.onChange((value) => {
					this.plugin.settings.baseUrl = value.trim() || 'https://api.deepseek.com';
					this.plugin.scheduleSaveSettings();
				}),
		);
	}

	private renderModel(setting: Setting): void {
		setting.addText((text) =>
			text
				.setPlaceholder('模型名称')
				.setValue(this.plugin.settings.model)
				.onChange((value) => {
					this.plugin.settings.model = value.trim() || 'deepseek-chat';
					this.plugin.scheduleSaveSettings();
				}),
		);
	}

	private renderApiKey(setting: Setting): void {
		setting.addText((text) => {
			text.inputEl.type = 'password';
			text.inputEl.autocomplete = 'off';
			text
				.setPlaceholder('粘贴 API 密钥')
				.setValue(this.plugin.settings.apiKey)
				.onChange((value) => {
					void this.plugin.updateApiKey(value);
			});
		});
	}

	private renderAssistantBaseUrl(setting: Setting): void {
		setting.addText((text) =>
			text
				.setPlaceholder('https://api.deepseek.com')
				.setValue(this.plugin.settings.assistantBaseUrl)
				.onChange((value) => {
					this.plugin.settings.assistantBaseUrl = value.trim();
					this.plugin.scheduleSaveSettings();
				}),
		);
	}

	private renderAssistantModel(setting: Setting): void {
		setting.addText((text) =>
			text
				.setPlaceholder('模型名称，例如 deepseek-chat')
				.setValue(this.plugin.settings.assistantModel)
				.onChange((value) => {
					this.plugin.settings.assistantModel = value.trim();
					this.plugin.scheduleSaveSettings();
				}),
		);
	}

	private renderAssistantApiKey(setting: Setting): void {
		setting.addText((text) => {
			text.inputEl.type = 'password';
			text.inputEl.autocomplete = 'off';
			text
				.setPlaceholder('粘贴阅读助手专用 API 密钥')
				.setValue(this.plugin.settings.assistantApiKey)
				.onChange((value) => {
					void this.plugin.updateAssistantApiKey(value);
				});
		});
	}

	/** 首次切换到独立配置时，用翻译的地址/模型和已有密钥作为起点，用户可再改。 */
	private async prepareAssistantCustomConfig(): Promise<void> {
		if (!this.plugin.settings.assistantBaseUrl.trim()) {
			this.plugin.settings.assistantBaseUrl = this.plugin.settings.baseUrl.trim();
		}
		if (!this.plugin.settings.assistantModel.trim()) {
			this.plugin.settings.assistantModel = this.plugin.settings.model.trim();
		}
		if (!this.plugin.settings.assistantApiKey.trim() && this.plugin.settings.apiKey.trim()) {
			await this.plugin.updateAssistantApiKey(this.plugin.settings.apiKey);
		}
	}

	private renderGlossaryItem(setting: Setting, entry: GlossaryEntry): void {
		setting.setClass('pst-glossary-row');
		setting.addText((text) =>
			text
				.setPlaceholder('原词，例如 attention')
				.setValue(entry.source)
				.onChange((value) => {
					entry.source = value;
					this.plugin.scheduleSaveSettings();
				}),
		);
		setting.addText((text) =>
			text
				.setPlaceholder('译法，例如 注意力')
				.setValue(entry.target)
				.onChange((value) => {
					entry.target = value;
					this.plugin.scheduleSaveSettings();
				}),
		);
	}

	private openImportModal(): void {
		new GlossaryImportModal(this.app, (text) => {
			void this.importGlossary(text);
		}).open();
	}

	private pickGlossaryFile(): void {
		const input = createEl('input');
		input.type = 'file';
		input.accept = '.txt,.md,.csv,.json';
		input.className = 'pst-hidden-file-input';
		input.addEventListener('change', () => {
			const file = input.files?.[0];
			if (file) void this.importGlossaryFile(file);
			input.remove();
		});
		input.click();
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
			new Notice('文件中没有识别到术语，支持 txt、CSV、JSON');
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
		this.update();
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
