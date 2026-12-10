import { App, Modal, Setting } from 'obsidian';

/** 术语表批量导入：粘贴「原词 = 译法」多行文本。 */
export class GlossaryImportModal extends Modal {
	private value = '';

	constructor(
		app: App,
		private readonly onSubmit: (text: string) => void,
	) {
		super(app);
	}

	onOpen(): void {
		const { contentEl } = this;
		contentEl.empty();
		contentEl.createEl('h2', { text: '导入术语表' });
		contentEl.createEl('p', {
			text: '每行一条，支持「原词 = 译法」或「原词 <TAB> 译法」。已存在的原词会被更新。',
			cls: 'setting-item-description',
		});

		const textarea = contentEl.createEl('textarea', {
			cls: 'pst-glossary-import-textarea',
			attr: { rows: '8', placeholder: 'attention = 注意力\ntransformer = Transformer' },
		});
		textarea.addEventListener('input', () => {
			this.value = textarea.value;
		});

		new Setting(contentEl)
			.addButton((button) =>
				button.setButtonText('取消').onClick(() => {
					this.close();
				}),
			)
			.addButton((button) =>
				button
					.setButtonText('导入')
					.setCta()
					.onClick(() => {
						this.onSubmit(this.value);
						this.close();
					}),
			);
	}

	onClose(): void {
		this.contentEl.empty();
	}
}
