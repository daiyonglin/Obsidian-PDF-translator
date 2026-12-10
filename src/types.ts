/** 插件设置。P1 阶段 API Key 暂存 data.json，P2 将迁移到 SecretStorage。 */
export interface PdfTranslatorSettings {
	/** DeepSeek（或其他 OpenAI 兼容服务）的 API Key。 */
	apiKey: string;
	/** OpenAI 兼容接口地址，例如 https://api.deepseek.com */
	baseUrl: string;
	/** 模型名，例如 deepseek-chat */
	model: string;
	/** 目标语言代码，例如 zh-CN */
	targetLang: string;
	/** 未配置 API Key 时是否使用免费翻译兜底。 */
	useFreeFallbackWhenNoKey: boolean;
}

export const DEFAULT_SETTINGS: PdfTranslatorSettings = {
	apiKey: '',
	baseUrl: 'https://api.deepseek.com',
	model: 'deepseek-chat',
	targetLang: 'zh-CN',
	useFreeFallbackWhenNoKey: true,
};

/** 目标语言选项，供设置页与提示词使用。 */
export const TARGET_LANGUAGES: ReadonlyArray<{ code: string; label: string }> = [
	{ code: 'zh-CN', label: '简体中文' },
	{ code: 'zh-TW', label: '繁體中文' },
	{ code: 'en', label: 'English' },
	{ code: 'ja', label: '日本語' },
];

/** 一次 PDF 划选的捕获结果。 */
export interface PdfSelection {
	/** 规范化后的选中文本。 */
	text: string;
	/** 页码（从 1 开始）；无法确定时为 null。 */
	page: number | null;
	/** 选区最后一个字符的屏幕坐标，用于定位浮层。 */
	anchorRect: DOMRect;
}
