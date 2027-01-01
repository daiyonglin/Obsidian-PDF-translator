/** 翻译引擎。auto：有 Key 时用 OpenAI 兼容接口，否则用 Google。 */
export type EngineId = 'auto' | 'openai' | 'google';

/** 阅读助手模型来源：跟随翻译配置，或使用助手独立配置。 */
export type AssistantModelSource = 'translation' | 'custom';

/** 插件设置。`apiKey` 只保留在内存/SecretStorage 中，不写入 data.json。 */
export interface PdfTranslatorSettings {
	/** 当前选择的翻译引擎。 */
	engine: EngineId;
	/** OpenAI 兼容服务的 API Key（运行时值）。 */
	apiKey: string;
	/** OpenAI 兼容接口地址，例如 https://api.deepseek.com */
	baseUrl: string;
	/** 模型名，例如 deepseek-chat */
	model: string;
	/** 目标语言代码，例如 zh-CN */
	targetLang: string;
	/** 是否使用本地翻译缓存。 */
	cacheEnabled: boolean;
	/** 是否优先使用流式输出（失败自动回退非流式）。 */
	streaming: boolean;
	/** 术语表：优先采用的译法。 */
	glossary: GlossaryEntry[];
	/** 是否启用右侧阅读助手。 */
	assistantEnabled: boolean;
	/** 阅读助手模型来源：translation 跟随翻译；custom 使用独立接口/模型/密钥。 */
	assistantModelSource: AssistantModelSource;
	/** 阅读助手独立接口地址（assistantModelSource = custom 时使用）。 */
	assistantBaseUrl: string;
	/** 阅读助手独立模型名（assistantModelSource = custom 时使用）。 */
	assistantModel: string;
	/** 阅读助手独立 API 密钥（运行时值，独立 SecretStorage 条目）。 */
	assistantApiKey: string;
	/** 打开 PDF 时是否在后台建立论文索引。 */
	assistantAutoIndex: boolean;
	/** 阅读助手单次请求的上下文上限（token）。 */
	assistantContextTokens: number;
	/** 自动记忆模式。 */
	assistantAutoMemory: 'auto' | 'review' | 'off';
}

/** 术语表条目。 */
export interface GlossaryEntry {
	source: string;
	target: string;
}

export const DEFAULT_SETTINGS: PdfTranslatorSettings = {
	engine: 'auto',
	apiKey: '',
	baseUrl: 'https://api.deepseek.com',
	model: 'deepseek-chat',
	targetLang: 'zh-CN',
	cacheEnabled: true,
	streaming: true,
	glossary: [],
	assistantEnabled: true,
	assistantModelSource: 'translation',
	assistantBaseUrl: '',
	assistantModel: '',
	assistantApiKey: '',
	assistantAutoIndex: true,
	assistantContextTokens: 96_000,
	assistantAutoMemory: 'auto',
};

/** 设置页展示的引擎选项；新增引擎时在此追加。 */
export const ENGINE_OPTIONS: ReadonlyArray<{ id: EngineId; label: string; description: string }> = [
	{ id: 'auto', label: '自动', description: '有 API Key 时用 OpenAI 兼容接口，否则用 Google 免费翻译' },
	{ id: 'openai', label: 'OpenAI 兼容 API（DeepSeek / OpenAI 等）', description: '使用下面配置的翻译接口地址与模型' },
	{ id: 'google', label: 'Google 免费翻译', description: '无需 Key，非官方接口，可能限流' },
];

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
	/** 选区是否跨越了多页。 */
	crossPage: boolean;
	/** 选区最后一个字符的屏幕坐标，用于定位浮层。 */
	anchorRect: DOMRect;
	/** 选区所在窗口；popout PDF 窗口下与主窗口不同。 */
	ownerWindow?: Window;
	/** 选区所在 document；popout PDF 窗口下与主 document 不同。 */
	ownerDocument?: Document;
}

/** 术语表签名，用于让缓存键感知术语变化。 */
export function glossarySignature(glossary: GlossaryEntry[]): string {
	return glossary
		.map((entry) => `${entry.source.trim()}=>${entry.target.trim()}`)
		.sort()
		.join('|');
}
