import { App, Notice, PluginSettingTab, Setting } from 'obsidian';

import type PdfTranslatorPlugin from './main';
import { ENGINE_OPTIONS, TARGET_LANGUAGES } from './types';
import type { EngineId } from './types';

/** 插件设置页：引擎、Key、语言、缓存。 */
export class PdfTranslatorSettingTab extends PluginSettingTab {
	private readonly plugin: PdfTranslatorPlugin;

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
						.onChange(async (value) => {
							this.plugin.settings.baseUrl = value.trim() || 'https://api.deepseek.com';
							await this.plugin.saveSettings();
						}),
				);

			new Setting(containerEl)
				.setName('模型')
				.setDesc('例如 deepseek-chat；换成其他 OpenAI 兼容模型也可以。')
				.addText((text) =>
					text
						.setPlaceholder('deepseek-chat')
						.setValue(this.plugin.settings.model)
						.onChange(async (value) => {
							this.plugin.settings.model = value.trim() || 'deepseek-chat';
							await this.plugin.saveSettings();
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

		new Setting(containerEl)
			.setName('术语表')
			.setDesc('术语会注入 DeepSeek 提示词，并参与缓存键；修改后旧译文不会命中。')
			.addButton((button) =>
				button.setButtonText('添加术语').onClick(async () => {
					this.plugin.settings.glossary.push({ source: '', target: '' });
					await this.plugin.saveSettings();
					this.display();
				}),
			);

		this.plugin.settings.glossary.forEach((entry, index) => {
			new Setting(containerEl)
				.setClass('pst-glossary-row')
				.addText((text) =>
					text
						.setPlaceholder('原词，例如 attention')
						.setValue(entry.source)
						.onChange(async (value) => {
							entry.source = value;
							await this.plugin.saveSettings();
						}),
				)
				.addText((text) =>
					text
						.setPlaceholder('译法，例如 注意力')
						.setValue(entry.target)
						.onChange(async (value) => {
							entry.target = value;
							await this.plugin.saveSettings();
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
		});

		if (this.plugin.settings.glossary.length === 0) {
			containerEl.createEl('p', {
				text: '还没有术语。点「添加术语」开始维护，例如 attention = 注意力。',
				cls: 'setting-item-description',
			});
		}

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
}


