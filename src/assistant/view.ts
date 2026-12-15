import {
	ItemView,
	MarkdownRenderer,
	Modal,
	Notice,
	WorkspaceLeaf,
	setIcon,
} from 'obsidian';
import type { App } from 'obsidian';

import type PdfTranslatorPlugin from '../main';
import { normalizeMathDelimiters } from '../utils/text';
import { getActivePdfView, getPdfCurrentPage } from './pdf-source';
import type { AssistantService } from './service';
import type { AssistantContext, AssistantProgress, ChatMessage, MemoryItem } from './types';

export const ASSISTANT_VIEW_TYPE = 'pst-assistant';

export class AssistantView extends ItemView {
	private readonly plugin: PdfTranslatorPlugin;
	private readonly service: AssistantService;
	private messagesEl: HTMLElement | null = null;
	private inputEl: HTMLTextAreaElement | null = null;
	private statusEl: HTMLElement | null = null;
	private attachmentEl: HTMLElement | null = null;
	private sendButton: HTMLButtonElement | null = null;
	private stopButton: HTMLButtonElement | null = null;
	private memoryButton: HTMLButtonElement | null = null;
	private busy = false;
	private attachedSelection = '';
	private attachedPage: number | null = null;
	private unsubscribe: (() => void) | null = null;
	private pendingStreamEl: HTMLElement | null = null;

	constructor(leaf: WorkspaceLeaf, plugin: PdfTranslatorPlugin) {
		super(leaf);
		this.plugin = plugin;
		this.service = plugin.assistant;
	}

	getViewType(): string {
		return ASSISTANT_VIEW_TYPE;
	}

	getDisplayText(): string {
		return '阅读助手';
	}

	getIcon(): string {
		return 'pdf-scholar';
	}

	async onOpen(): Promise<void> {
		this.renderShell();
		this.unsubscribe = this.service.onChange(() => this.refresh());
		await this.ensurePaper();
		this.refresh();
	}

	async onClose(): Promise<void> {
		this.unsubscribe?.();
		this.unsubscribe = null;
		this.service.cancel();
	}

	/** 让助手加载当前 PDF，并显示索引进度。 */
	async ensurePaper(): Promise<void> {
		if (this.service.snapshot().index) return;
		const pdfView = getActivePdfView(this.app);
		if (!pdfView) {
			this.setStatus('打开一篇 PDF 后，助手会自动建立整篇论文索引。');
			return;
		}
		await this.service.ensureForView(pdfView);
	}

	/** 由 PDF 气泡「提问 AI」或卡片「加入提问」调用：附加选中文本，等待用户输入问题。 */
	async attachSelection(selection: string, page: number | null): Promise<void> {
		this.attachedSelection = selection.trim();
		this.attachedPage = page;
		await this.ensurePaper();
		this.renderAttachment();
		this.inputEl?.focus();
	}

	private renderShell(): void {
		const container = this.containerEl.children[1] as HTMLElement;
		container.empty();
		container.addClass('pst-assistant');

		const header = container.createDiv({ cls: 'pst-assistant-head' });
		const titleRow = header.createDiv({ cls: 'pst-assistant-title-row' });
		const icon = titleRow.createSpan({ cls: 'pst-assistant-icon' });
		setIcon(icon, 'pdf-scholar');
		titleRow.createSpan({ text: '阅读助手', cls: 'pst-assistant-title' });
		const actions = titleRow.createDiv({ cls: 'pst-assistant-actions' });
		this.memoryButton = actions.createEl('button', {
			cls: 'pst-icon-btn',
			attr: { 'aria-label': '记忆审阅', title: '记忆审阅' },
		});
		setIcon(this.memoryButton, 'brain');
		this.memoryButton.addEventListener('click', () => this.openMemoryModal());
		const clear = actions.createEl('button', {
			cls: 'pst-icon-btn',
			attr: { 'aria-label': '清空对话', title: '清空对话' },
		});
		setIcon(clear, 'trash-2');
		clear.addEventListener('click', () => {
			void this.clearConversation();
		});

		this.statusEl = header.createDiv({ cls: 'pst-assistant-status' });
		container.createDiv({ cls: 'pst-assistant-divider' });

		this.messagesEl = container.createDiv({ cls: 'pst-assistant-messages' });
		const composer = container.createDiv({ cls: 'pst-assistant-composer' });
		this.attachmentEl = composer.createDiv({ cls: 'pst-assistant-attachment-container' });
		this.inputEl = composer.createEl('textarea', {
			cls: 'pst-assistant-input',
			attr: { placeholder: '针对这篇论文提问…', rows: '3' },
		});
		const footer = composer.createDiv({ cls: 'pst-assistant-composer-actions' });
		const hint = footer.createSpan({ cls: 'pst-assistant-hint', text: 'Enter 发送 · Shift+Enter 换行' });
		void hint;
		this.stopButton = footer.createEl('button', { cls: 'pst-btn', text: '停止' });
		this.stopButton.hide();
		this.stopButton.addEventListener('click', () => {
			this.service.cancel();
		});
		this.sendButton = footer.createEl('button', {
			cls: 'pst-btn pst-btn-primary',
			text: '发送',
		});
		this.sendButton.addEventListener('click', () => {
			void this.send();
		});
		this.inputEl.addEventListener('keydown', (event) => {
			if (event.key === 'Enter' && !event.shiftKey) {
				event.preventDefault();
				void this.send();
			}
		});

		this.renderAttachment();
	}

	private refresh(): void {
		if (!this.messagesEl) return;
		const snapshot = this.service.snapshot();
		if (snapshot.progress) this.applyProgress(snapshot.progress);
		const session = snapshot.session;
		if (!session) {
			this.renderEmpty();
			return;
		}
		this.updateMemoryButton(session.memories);
		if (this.busy) return;
		this.renderMessages(session.messages);
		this.renderAttachment();
		this.updateComposer();
		window.setTimeout(() => this.scrollToBottom(), 80);
	}

	private updateComposer(): void {
		const ready = !!this.service.snapshot().index;
		if (this.inputEl) this.inputEl.disabled = !ready || this.busy;
		if (this.sendButton) this.sendButton.disabled = !ready || this.busy;
		if (this.stopButton) this.stopButton.toggle(this.busy);
	}

	private applyProgress(progress: AssistantProgress): void {
		if (!this.statusEl) return;
		if (progress.stage === 'ready') {
			this.statusEl.setText('');
			this.statusEl.removeClass('is-error');
			return;
		}
		this.statusEl.setText(progress.message);
		this.statusEl.toggleClass('is-error', progress.stage === 'error');
	}

	private setStatus(message: string): void {
		if (this.statusEl) this.statusEl.setText(message);
	}

	private renderEmpty(): void {
		if (!this.messagesEl) return;
		this.messagesEl.empty();
		const wrap = this.messagesEl.createDiv({ cls: 'pst-assistant-empty' });
		wrap.createEl('p', { text: '打开一篇带文本层的 PDF，助手会索引整篇论文。' });
		wrap.createEl('p', {
			text: '在 PDF 中选中文字后点「提问 AI」，或从译文卡片点「加入提问」。',
			cls: 'pst-assistant-muted',
		});
	}

	private renderMessages(messages: ChatMessage[]): void {
		if (!this.messagesEl) return;
		if (messages.length === 0) {
			this.renderSuggestions();
			return;
		}
		this.messagesEl.empty();
		messages.forEach((message, index) => {
			this.renderMessage(message);
		});
		this.scrollToBottom();
	}

	private renderSuggestions(): void {
		if (!this.messagesEl) return;
		this.messagesEl.empty();
		const index = this.service.snapshot().index;
		const questions =
			index?.summary?.questions && index.summary.questions.length > 0
				? index.summary.questions.slice(0, 4)
				: ['这篇论文的核心贡献是什么？', '解释一下这篇论文的方法。', '实验部分说明了什么？'];
		const wrap = this.messagesEl.createDiv({ cls: 'pst-assistant-empty' });
		wrap.createEl('p', { text: '可以这样开始：' });
		const grid = wrap.createDiv({ cls: 'pst-assistant-suggestion-grid' });
		for (const question of questions) {
			const button = grid.createEl('button', { cls: 'pst-assistant-suggestion', text: question });
			button.addEventListener('click', () => {
				if (this.inputEl) this.inputEl.value = question;
				void this.send();
			});
		}
	}

	private renderMessage(message: ChatMessage): void {
		if (!this.messagesEl) return;
		const item = this.messagesEl.createDiv({
			cls: `pst-assistant-message is-${message.role}`,
		});
		const meta = item.createDiv({ cls: 'pst-assistant-message-meta' });
		meta.setText(message.role === 'user' ? '你' : 'AI 阅读助手');
		const body = item.createDiv({ cls: 'pst-assistant-message-body' });
		if (message.role === 'assistant') {
			void this.renderMarkdown(body, message.content);
		} else {
			if (message.selection) {
				const quote = body.createEl('blockquote', { cls: 'pst-assistant-quote' });
				quote.createDiv({
					cls: 'pst-assistant-quote-label',
					text: `选中${message.page ? ` p.${message.page}` : ''}`,
				});
				quote.createDiv({ text: message.selection.slice(0, 600) });
			}
			body.createDiv({ text: message.content });
		}
		if (message.role === 'assistant' && message.pages && message.pages.length > 0) {
			const pages = item.createDiv({ cls: 'pst-assistant-pages' });
			pages.createSpan({ text: '来源：' });
			for (const page of message.pages) {
				const button = pages.createEl('button', { cls: 'pst-page-chip', text: `p.${page}` });
				button.addEventListener('click', () => this.plugin.openPdfPage(page));
			}
		}
		if (message.role === 'assistant') {
			const actions = item.createDiv({ cls: 'pst-assistant-message-actions' });
			const insert = actions.createEl('button', {
				cls: 'pst-btn pst-tile-btn',
				text: '总结并插入',
				attr: { title: '额外调用一次模型生成精简总结，然后插入笔记' },
			});
			insert.addEventListener('click', () => {
				const previous = this.findPreviousQuestion(message);
				const original = insert.textContent ?? '总结并插入';
				insert.disabled = true;
				insert.setText('总结中…');
				void this.service
					.summarizeForNote(previous, message.content)
					.then((summary) => {
						this.plugin.insertAssistantAnswer(previous, summary, message.pages ?? []);
						new Notice('已生成精简总结并插入笔记');
					})
					.catch((error: unknown) => {
						new Notice(error instanceof Error ? error.message : String(error));
					})
					.finally(() => {
						insert.disabled = false;
						insert.setText(original);
					});
			});
			const copy = actions.createEl('button', { cls: 'pst-btn pst-tile-btn', text: '复制全文' });
			copy.addEventListener('click', () => {
				void navigator.clipboard.writeText(message.content).then(() => new Notice('已复制'));
			});
		}
	}

	private findPreviousQuestion(message: ChatMessage): string {
		const messages = this.service.snapshot().session?.messages ?? [];
		const index = messages.indexOf(message);
		for (let cursor = index - 1; cursor >= 0; cursor -= 1) {
			const candidate = messages[cursor];
			if (candidate?.role === 'user') return candidate.content;
		}
		return '选中内容';
	}

	private async renderMarkdown(el: HTMLElement, text: string): Promise<void> {
		el.empty();
		try {
			await MarkdownRenderer.render(this.app, normalizeMathDelimiters(text), el, '', this);
		} catch {
			el.setText(text);
		}
	}

	private renderAttachment(): void {
		if (!this.attachmentEl) return;
		this.attachmentEl.empty();
		if (!this.attachedSelection) return;
		const chip = this.attachmentEl.createDiv({ cls: 'pst-assistant-attachment' });
		const icon = chip.createSpan({ cls: 'pst-assistant-attachment-icon' });
		setIcon(icon, 'paperclip');
		const text = chip.createDiv({ cls: 'pst-assistant-attachment-text' });
		text.createDiv({
			cls: 'pst-assistant-attachment-label',
			text: `已添加选中${this.attachedPage ? ` · p.${this.attachedPage}` : ''}`,
		});
		text.createDiv({
			cls: 'pst-assistant-attachment-preview',
			text: this.attachedSelection.slice(0, 180),
		});
		const remove = chip.createEl('button', {
			cls: 'pst-assistant-attachment-remove',
			text: '×',
			attr: { 'aria-label': '移除选中文本' },
		});
		remove.addEventListener('click', () => {
			this.attachedSelection = '';
			this.attachedPage = null;
			this.renderAttachment();
			this.inputEl?.focus();
		});
	}

	private updateMemoryButton(memories: MemoryItem[]): void {
		if (!this.memoryButton) return;
		const candidates = memories.filter((memory) => memory.status === 'candidate').length;
		this.memoryButton.setAttribute(
			'aria-label',
			candidates > 0 ? `记忆审阅（${candidates} 条待审）` : '记忆审阅',
		);
		this.memoryButton.toggleClass('has-candidates', candidates > 0);
	}

	private context(): AssistantContext {
		const session = this.service.snapshot().session;
		const page =
			this.attachedPage ??
			getPdfCurrentPage(getActivePdfView(this.app)) ??
			session?.lastPage ??
			null;
		return {
			page,
			selection: this.attachedSelection,
			includePage: true,
		};
	}

	private async send(question?: string): Promise<void> {
		if (this.busy || !this.inputEl) return;
		const text = (question ?? this.inputEl.value).trim();
		if (!text) return;
		if (!this.service.snapshot().index) {
			await this.ensurePaper();
			if (!this.service.snapshot().index) {
				new Notice('论文索引还没有完成。');
				return;
			}
		}
		this.inputEl.value = '';
		this.busy = true;
		this.updateComposer();
		this.showPendingQuestion(text);
		try {
			await this.service.ask(text, this.context(), {
				onChunk: (_delta, full) => {
					this.ensureStreamingBubble(full);
				},
			});
			this.busy = false;
			this.updateComposer();
			this.attachedSelection = '';
			this.attachedPage = null;
			this.renderAttachment();
			this.refresh();
			this.pendingStreamEl = null;
		} catch (error) {
			this.busy = false;
			this.updateComposer();
			if (this.pendingStreamEl) this.pendingStreamEl.detach();
			this.pendingStreamEl = null;
			const message = error instanceof Error ? error.message : String(error);
			if (error instanceof DOMException && error.name === 'AbortError') {
				this.setStatus('已停止');
			} else {
				new Notice(message);
				this.setStatus(message);
			}
			this.refresh();
		}
	}

	private showPendingQuestion(question: string): void {
		if (!this.messagesEl) return;
		const session = this.service.snapshot().session;
		const existing = session?.messages ?? [];
		this.messagesEl.empty();
		for (const message of existing) this.renderMessage(message);
		const user = this.messagesEl.createDiv({ cls: 'pst-assistant-message is-user' });
		user.createDiv({ cls: 'pst-assistant-message-meta', text: '你' });
		const userBody = user.createDiv({ cls: 'pst-assistant-message-body' });
		if (this.attachedSelection) {
			const quote = userBody.createEl('blockquote', { cls: 'pst-assistant-quote' });
			quote.createDiv({
				cls: 'pst-assistant-quote-label',
				text: `选中${this.attachedPage ? ` p.${this.attachedPage}` : ''}`,
			});
			quote.createDiv({ text: this.attachedSelection.slice(0, 600) });
		}
		userBody.createDiv({ text: question });
		const assistant = this.messagesEl.createDiv({ cls: 'pst-assistant-message is-assistant' });
		assistant.createDiv({ cls: 'pst-assistant-message-meta', text: 'AI 阅读助手' });
		this.pendingStreamEl = assistant.createDiv({
			cls: 'pst-assistant-message-body pst-streaming',
			text: '思考中…',
		});
		this.scrollToBottom();
	}

	private ensureStreamingBubble(full: string): void {
		if (!this.messagesEl) return;
		if (!this.pendingStreamEl) {
			this.showPendingQuestion('');
		}
		this.pendingStreamEl?.setText(full);
		this.scrollToBottom();
	}

	private scrollToBottom(): void {
		if (this.messagesEl) this.messagesEl.scrollTop = this.messagesEl.scrollHeight;
	}

	private openMemoryModal(): void {
		new AssistantMemoryModal(this.app, this.service).open();
	}

	private async clearConversation(): Promise<void> {
		await this.service.clearConversation();
		this.refresh();
	}
}

class AssistantMemoryModal extends Modal {
	constructor(
		app: App,
		private readonly service: AssistantService,
	) {
		super(app);
	}

	onOpen(): void {
		this.titleEl.setText('阅读记忆');
		const content = this.contentEl;
		content.empty();
		const session = this.service.snapshot().session;
		const memories = session?.memories ?? [];
		if (memories.length === 0) {
			content.createEl('p', { text: '还没有记忆。继续提问后，助手会自动提取。' });
			return;
		}
		for (const memory of memories) {
			const row = content.createDiv({ cls: 'pst-memory-row' });
			const main = row.createDiv({ cls: 'pst-memory-main' });
			main.createDiv({ cls: 'pst-memory-text', text: memory.text });
			const meta = main.createDiv({ cls: 'pst-memory-meta' });
			meta.setText(
				`${memory.status === 'candidate' ? '待审阅' : '已保存'} · ${memory.page ? `p.${memory.page}` : '无页码'} · 重要度 ${memory.importance}`,
			);
			const actions = row.createDiv({ cls: 'pst-memory-actions' });
			if (memory.status === 'candidate') {
				const approve = actions.createEl('button', { cls: 'pst-btn', text: '保存' });
				approve.addEventListener('click', () => {
					void this.service.approveMemory(memory.id).then(() => this.onOpen());
				});
			}
			const remove = actions.createEl('button', { cls: 'pst-btn', text: '删除' });
			remove.addEventListener('click', () => {
				void this.service.deleteMemory(memory.id).then(() => this.onOpen());
			});
		}
	}

	onClose(): void {
		this.contentEl.empty();
	}
}
