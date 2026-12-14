import type { AssistantModelSource, PdfTranslatorSettings } from '../types';

export interface AssistantModelConfig {
	baseUrl: string;
	model: string;
	apiKey: string;
	/** 模型配置来源：跟随翻译 / 阅读助手独立配置。 */
	source: AssistantModelSource;
}

/**
 * 解析阅读助手实际使用的模型配置。
 *
 * - translation：沿用翻译的 OpenAI 兼容接口；翻译设为 Google 时助手没有可用模型；
 * - custom：使用阅读助手独立填写的接口地址、模型和密钥；三项必须完整。
 */
export function assistantModelConfig(
	settings: PdfTranslatorSettings,
): AssistantModelConfig | null {
	if (settings.assistantModelSource === 'custom') {
		const baseUrl = settings.assistantBaseUrl.trim();
		const model = settings.assistantModel.trim();
		const apiKey = settings.assistantApiKey.trim();
		if (!baseUrl || !model || !apiKey) return null;
		return { baseUrl, model, apiKey, source: 'custom' };
	}
	if (settings.engine === 'google') return null;
	const apiKey = settings.apiKey.trim();
	if (!apiKey) return null;
	return {
		baseUrl: settings.baseUrl.trim() || 'https://api.deepseek.com',
		model: settings.model.trim() || 'deepseek-chat',
		apiKey,
		source: 'translation',
	};
}

export function hasAssistantModel(settings: PdfTranslatorSettings): boolean {
	return assistantModelConfig(settings) !== null;
}

/** 未配置助手模型时，根据当前来源给出可操作的提示。 */
export function assistantModelError(settings: PdfTranslatorSettings): string {
	if (settings.assistantModelSource === 'custom') {
		return '阅读助手独立模型配置不完整：请在「设置 → PDF Scholar → 阅读助手」填写助手 API 地址、助手模型和助手 API 密钥。';
	}
	if (settings.engine === 'google') {
		return '当前翻译使用 Google 免费翻译，阅读助手没有可用 API。请在「设置 → PDF Scholar → 阅读助手」把模型来源切换为「独立配置」，并填写 API 地址、模型和密钥；或把翻译引擎改为 OpenAI 兼容接口。';
	}
	return '阅读助手需要 OpenAI 兼容的 API Key，请先在「设置 → PDF Scholar → 阅读助手」中配置模型来源与密钥。';
}

/** 供摘要元数据等展示使用的模型名；未配置时返回空字符串。 */
export function assistantModelName(settings: PdfTranslatorSettings): string {
	return assistantModelConfig(settings)?.model ?? '';
}
