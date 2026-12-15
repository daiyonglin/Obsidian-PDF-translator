import type { App, TFile, View } from 'obsidian';

import type { PdfTranslatorSettings } from '../types';
import { buildChatContext, inputBudget } from './context';
import { buildPaperIndex, estimateTokens, INDEX_VERSION, paperIdFor } from './indexer';
import { chatCompletion } from './llm';
import { extractPages, extractMemories } from './memory';
import { assistantModelError, hasAssistantModel } from './model-config';
import { getActivePdfView, getPdfDocument, getPdfViewFile, waitForPdfDocument } from './pdf-source';
import { expandQuery, searchChunks } from './retrieval';
import { AssistantStore } from './store';
import { summarizePaper } from './summarizer';
import { normalizeMathDelimiters } from '../utils/text';
import type {
	AssistantAnswer,
	AssistantContext,
	AssistantProgress,
	AssistantRequestOptions,
	PaperIndex,
	PaperSession,
	PaperSummary,
} from './types';

function fallbackSummary(index: PaperIndex): PaperSummary {
	const intro = index.pages.slice(0, 2).map((page) => page.text).join('\n').slice(0, 1800);
	return {
		summary: intro || `${index.title}：尚未生成摘要。`,
		contributions: [],
		method: '',
		experiments: '',
		limitations: '',
		questions: [],
	};
}

export interface AssistantSnapshot {
	file: TFile | null;
	index: PaperIndex | null;
	session: PaperSession | null;
	progress: AssistantProgress | null;
}

/** 单篇论文阅读助手的核心服务（索引、摘要、上下文、聊天、记忆）。 */
export class AssistantService {
	private readonly store: AssistantStore;
	private file: TFile | null = null;
	private index: PaperIndex | null = null;
	private session: PaperSession | null = null;
	private progress: AssistantProgress | null = null;
	private controller: AbortController | null = null;
	private readonly listeners = new Set<() => void>();
	private indexing: Promise<void> | null = null;
	private summaryPromise: Promise<void> | null = null;

	constructor(
		private readonly app: App,
		pluginId: string,
		private readonly getSettings: () => PdfTranslatorSettings,
	) {
		this.store = new AssistantStore(app, pluginId);
	}

	onChange(listener: () => void): () => void {
		this.listeners.add(listener);
		return () => this.listeners.delete(listener);
	}

	private notify(): void {
		for (const listener of this.listeners) listener();
	}

	snapshot(): AssistantSnapshot {
		return {
			file: this.file,
			index: this.index,
			session: this.session,
			progress: this.progress,
		};
	}

	async ensureForActivePdf(): Promise<boolean> {
		const active = getActivePdfView(this.app);
		if (!active) return false;
		return this.ensureForView(active);
	}

	async ensureForView(view: View): Promise<boolean> {
		const file = getPdfViewFile(view);
		if (!file) return false;
		if (this.file?.path === file.path && this.index && this.session) return true;
		if (this.indexing) {
			await this.indexing;
			return !!this.index;
		}
		this.indexing = this.buildForFile(view, file).finally(() => {
			this.indexing = null;
		});
		await this.indexing;
		return !!this.index;
	}

	private async buildForFile(view: View, file: TFile): Promise<void> {
		this.progress = { stage: 'extract', message: '正在读取 PDF…' };
		this.notify();
		const pdf = getPdfDocument(view) ?? (await waitForPdfDocument(view));
		if (!pdf) {
			this.progress = {
				stage: 'error',
				message: '没有读取到 PDF 文档对象；请先打开 PDF，等待渲染完成后重试。',
			};
			this.notify();
			return;
		}

		const mtime = file.stat.mtime;
		const id = paperIdFor(file.path, mtime, pdf.numPages);
		const cached = await this.store.loadPaper(id);
		if (cached && cached.mtime === mtime && cached.indexVersion === INDEX_VERSION) {
			this.index = cached;
			this.file = file;
			this.session = await this.store.loadSession(id);
			this.progress = { stage: 'ready', message: '已加载论文索引' };
			this.notify();
			void this.ensureSummary();
			return;
		}

		try {
			const index = await buildPaperIndex(file, pdf, mtime, (current, total) => {
				this.progress = {
					stage: 'sections',
					message: `正在提取论文文本… ${current}/${total}`,
					current,
					total,
				};
				this.notify();
			});
			this.index = index;
			this.file = file;
			this.session = await this.store.loadSession(index.id);
			await this.store.savePaper(index);
			this.progress = {
				stage: 'summary',
				message: '索引完成，后台生成整篇摘要…',
			};
			this.notify();
			void this.ensureSummary();
		} catch (error) {
			this.progress = {
				stage: 'error',
				message: error instanceof Error ? error.message : String(error),
			};
			this.notify();
		}
	}

	private async ensureSummary(): Promise<void> {
		if (this.summaryPromise) return this.summaryPromise;
		this.summaryPromise = this.runSummary().finally(() => {
			this.summaryPromise = null;
		});
		await this.summaryPromise;
	}

	private async runSummary(): Promise<void> {
		const index = this.index;
		if (!index) return;
		const settings = this.getSettings();
		if (!hasAssistantModel(settings)) {
			if (!index.summary) {
				index.summary = fallbackSummary(index);
				index.summaryModel = 'fallback';
				index.summaryAt = Date.now();
				await this.store.savePaper(index);
			}
			this.progress = {
				stage: 'ready',
				message: '索引完成（未配置问答模型，暂使用基础摘要）',
			};
			this.notify();
			return;
		}
		const needSummary =
			!index.summary || (index.summaryModel === 'fallback' && index.summaryAt === null);
		if (needSummary) {
			try {
				const result = await summarizePaper(settings, index, (message) => {
					this.progress = { stage: 'summary', message };
					this.notify();
				});
				if (result) {
					index.summary = result.summary;
					index.summaryModel = result.model;
					index.summaryAt = Date.now();
					await this.store.savePaper(index);
				} else if (!index.summary) {
					index.summary = fallbackSummary(index);
					index.summaryModel = 'fallback';
					index.summaryAt = Date.now();
					await this.store.savePaper(index);
				}
			} catch (error) {
				if (!index.summary) index.summary = fallbackSummary(index);
				index.summaryModel = 'fallback';
				index.summaryAt = Date.now();
				await this.store.savePaper(index);
				this.progress = {
					stage: 'ready',
					message: `摘要生成失败，已使用基础摘要：${error instanceof Error ? error.message : String(error)}`,
				};
				this.notify();
				return;
			}
		}
		this.progress = {
			stage: 'ready',
			message: `已建立整篇索引 · ${index.numPages} 页 · 约 ${estimateTokens(index.pages.map((page) => page.text).join(' '))} tokens`,
		};
		this.notify();
	}

	async ask(
		question: string,
		context: AssistantContext,
		options: AssistantRequestOptions = {},
	): Promise<AssistantAnswer> {
		const trimmed = question.trim();
		if (!trimmed) throw new Error('问题为空。');
		const index = this.index;
		const session = this.session;
		if (!index || !session) throw new Error('请先打开一篇 PDF，等待论文索引完成。');
		const settings = this.getSettings();
		if (!hasAssistantModel(settings)) {
			throw new Error(assistantModelError(settings));
		}

		this.controller = new AbortController();
		const signal = options.signal ?? this.controller.signal;
		session.messages.push({
			role: 'user',
			content: trimmed,
			ts: Date.now(),
			selection: context.selection.trim() || undefined,
			page: context.page,
		});
		if (context.page) session.lastPage = context.page;
		await this.store.saveSession(session);
		this.notify();

		const expandedTerms = await expandQuery(settings, `${trimmed} ${context.selection}`);
		const chunks = searchChunks(index, `${trimmed} ${context.selection}`, expandedTerms, context.page, 10);
		let request = buildChatContext({
			settings,
			index,
			session,
			question: trimmed,
			context,
			chunks,
		});
		const budget = inputBudget(settings);
		if (request.estimatedTokens > budget) {
			for (const limit of [8, 6, 4, 2]) {
				const fewer = chunks.slice(0, limit);
				const retry = buildChatContext({
					settings,
					index,
					session,
					question: trimmed,
					context,
					chunks: fewer,
				});
				if (retry.estimatedTokens <= budget) {
					request = retry;
					break;
				}
			}
		}

		let full = '';
		try {
			try {
				full = await chatCompletion(settings, request.messages, {
					signal,
					onChunk: (delta, value) => {
						options.onChunk?.(delta, value);
					},
					temperature: 0.25,
					maxTokens: 6000,
				});
			} catch (error) {
				if (!isContextLengthError(error)) throw error;
				const fallback = buildChatContext({
					settings,
					index,
					session,
					question: trimmed,
					context,
					chunks: chunks.slice(0, 2),
					recentLimit: 4,
				});
				full = await chatCompletion(settings, fallback.messages, {
					signal,
					onChunk: (delta, value) => {
						options.onChunk?.(delta, value);
					},
					temperature: 0.25,
					maxTokens: 6000,
				});
			}
		} finally {
			if (this.controller?.signal === signal) this.controller = null;
		}

		const pages = extractPages(full).filter((page) => page <= index.numPages);
		const answerPages = pages.length > 0 ? pages : request.pages;
		const now = Date.now();
		session.messages.push({
			role: 'assistant',
			content: full,
			ts: now,
			pages: answerPages,
		});
		session.digest.push({
			question: trimmed,
			answer: full.replace(/\s+/g, ' ').slice(0, 360),
			pages: answerPages,
			ts: now,
		});
		session.updatedAt = now;
		await this.store.saveSession(session);
		this.notify();

		void extractMemories(settings, index, trimmed, full, context)
			.then(async (memories) => {
				if (memories.length === 0) return;
				const existing = new Set(session.memories.map((memory) => memory.text));
				for (const memory of memories) {
					if (!existing.has(memory.text)) session.memories.push(memory);
				}
				session.updatedAt = Date.now();
				await this.store.saveSession(session);
				this.notify();
			})
			.catch(() => {
				// 记忆抽取失败不应影响回答。
			});

		return { text: full, pages: answerPages };
	}

	/** 额外调用一次模型，把完整回答压缩成适合记入笔记的精简总结。 */
	async summarizeForNote(question: string, answer: string): Promise<string> {
		const settings = this.getSettings();
		if (!hasAssistantModel(settings)) {
			throw new Error(assistantModelError(settings));
		}
		const prompt = `请把下面的论文问答压缩成适合写入阅读笔记的精简总结。

问题：
${question}

完整回答：
${answer.slice(0, 12_000)}

要求：
1. 用中文，保留关键结论、公式/符号和必要条件；
2. 3-6 个要点，总长度 200-500 字；
3. 保留回答中的页码引用（如 p.3），不要编造；
4. 数学公式必须使用 Obsidian MathJax 的定界符：行内用 $...$，独立公式用 $$...$$；不要使用 \\(...\\) 或 \\[...\\]；
5. 不要开头问候，不要重复问题；直接输出可粘贴的 Markdown 总结。`;
		const summary = await chatCompletion(
			settings,
			[
				{ role: 'system', content: '你负责把论文问答压缩成可追溯的阅读笔记总结。' },
				{ role: 'user', content: prompt },
			],
			{ temperature: 0.2, maxTokens: 2500 },
		);
		return normalizeMathDelimiters(summary);
	}

	cancel(): void {
		this.controller?.abort();
		this.controller = null;
	}

	async clearConversation(): Promise<void> {
		if (!this.session) return;
		this.session.messages = [];
		this.session.digest = [];
		this.session.updatedAt = Date.now();
		await this.store.saveSession(this.session);
		this.notify();
	}

	async approveMemory(id: string): Promise<void> {
		const memory = this.session?.memories.find((item) => item.id === id);
		if (!memory || !this.session) return;
		memory.status = 'active';
		await this.store.saveSession(this.session);
		this.notify();
	}

	async deleteMemory(id: string): Promise<void> {
		if (!this.session) return;
		this.session.memories = this.session.memories.filter((item) => item.id !== id);
		await this.store.saveSession(this.session);
		this.notify();
	}
}

function isContextLengthError(error: unknown): boolean {
	const message = error instanceof Error ? error.message : String(error);
	return /context|token|length|maximum|too long|超出/i.test(message);
}
