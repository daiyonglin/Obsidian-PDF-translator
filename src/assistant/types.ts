/** 阅读助手核心数据类型。 */

export interface PdfTextItemLike {
	str?: string;
	transform?: number[];
	width?: number;
	height?: number;
	fontName?: string;
	hasEOL?: boolean;
}

export interface PdfPageProxyLike {
	getTextContent(): Promise<{ items: PdfTextItemLike[] }>;
}

export interface PdfDocumentProxyLike {
	numPages: number;
	getPage(pageNumber: number): Promise<PdfPageProxyLike>;
	getMetadata?: () => Promise<unknown>;
	getOutline?: () => Promise<unknown>;
	getPageIndex?: (ref: unknown) => Promise<number>;
}

export interface PaperLine {
	text: string;
	page: number;
	size: number;
	y: number;
}

export interface PaperPage {
	page: number;
	text: string;
	chars: number;
}

export interface PaperChunk {
	id: string;
	page: number;
	endPage: number;
	section: string;
	text: string;
	tokens: number;
}

export interface PaperSection {
	id: string;
	title: string;
	startPage: number;
	endPage: number;
	summary: string[];
}

export interface PaperSummary {
	summary: string;
	contributions: string[];
	method: string;
	experiments: string;
	limitations: string;
	questions: string[];
}

export interface PaperIndex {
	id: string;
	indexVersion: number;
	filePath: string;
	fileName: string;
	mtime: number;
	title: string;
	numPages: number;
	charCount: number;
	createdAt: number;
	summaryVersion: number;
	pages: PaperPage[];
	lines: PaperLine[];
	sections: PaperSection[];
	chunks: PaperChunk[];
	summary: PaperSummary | null;
	summaryModel: string;
	summaryAt: number | null;
}

export type ChatRole = 'user' | 'assistant';

export interface ChatMessage {
	role: ChatRole;
	content: string;
	ts: number;
	/** 本次回答引用的页码（用于展示）。 */
	pages?: number[];
	/** 用户提问时附加的选中文本。 */
	selection?: string;
	/** 选中文本所在页码。 */
	page?: number | null;
}

export interface MemoryItem {
	id: string;
	text: string;
	kind: 'fact' | 'concept' | 'question';
	status: 'active' | 'candidate';
	importance: number;
	confidence: number;
	page: number | null;
	quote: string;
	createdAt: number;
}

export interface SessionDigestEntry {
	question: string;
	answer: string;
	pages: number[];
	ts: number;
}

export interface PaperSession {
	paperId: string;
	messages: ChatMessage[];
	digest: SessionDigestEntry[];
	memories: MemoryItem[];
	lastPage: number | null;
	updatedAt: number;
}

export interface AssistantProgress {
	stage: 'extract' | 'sections' | 'summary' | 'ready' | 'error';
	message: string;
	current?: number;
	total?: number;
}

export interface AssistantContext {
	/** 当前 PDF 页码。 */
	page: number | null;
	/** 用户刚划选的文本。 */
	selection: string;
	/** 是否自动带上当前页文本。 */
	includePage: boolean;
}

export interface AssistantRequestOptions {
	signal?: AbortSignal;
	onChunk?: (delta: string, full: string) => void;
	onProgress?: (progress: AssistantProgress) => void;
}

export interface AssistantAnswer {
	text: string;
	pages: number[];
}
