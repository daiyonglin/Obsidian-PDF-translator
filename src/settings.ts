import { App, PluginSettingTab, Setting } from 'obsidian';

import type PdfTranslatorPlugin from './main';
import { TARGET_LANGUAGES } from './types';

/** 插件设置页。P1 阶段只暴露翻译链路需要的配置。 */
export class PdfTranslatorSettingTab extends PluginSettingTab {
	private readonly plugin: PdfTranslatorPlugin;

	constructor(app: App, plugin: PdfTranslatorPlugin) {
		super(app, plugin);
		this.plugin = plugin;
	}

	display(): void {
		const { containerEl } = this;
		containerEl.empty();

		new Setting(containerEl)
			.setName('API Key')
			.setDesc(
				'DeepSeek 或其他 OpenAI 兼容服务的 API Key。当前版本暂存于插件数据中，后续版本会改用系统密钥存储。',
			)
			.addText((text) => {
				text.inputEl.type = 'password';
				text.inputEl.autocomplete = 'off';
				text
					.setPlaceholder('sk-...')
					.setValue(this.plugin.settings.apiKey)
					.onChange(async (value) => {
						this.plugin.settings.apiKey = value.trim();
						await this.plugin.saveSettings();
					});
			});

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
			.setDesc('例如 deepseek-chat。')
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
			.setName('无 Key 时使用免费翻译')
			.setDesc('未填写 API Key 时，使用 Google 免费翻译接口作为兜底；该接口非官方，可能不稳定。')
			.addToggle((toggle) =>
				toggle.setValue(this.plugin.settings.useFreeFallbackWhenNoKey).onChange(async (value) => {
					this.plugin.settings.useFreeFallbackWhenNoKey = value;
					await this.plugin.saveSettings();
				}),
			);

		containerEl.createEl('p', {
			text: '说明：本插件只在点击「翻译」或按下快捷键时发送选中文本，不会上传笔记或 PDF 文件。',
			cls: 'setting-item-description',
		});
	}
}
