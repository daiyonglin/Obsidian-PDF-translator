(async () => {
	const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

	const noteFile = app.vault.getAbstractFileByPath('test-note.md');
	if (!noteFile) return 'test-note.md missing';
	await app.workspace.getLeaf(true).openFile(noteFile);
	await sleep(700);

	const pdfFile = app.vault.getAbstractFileByPath('sample-paper.pdf');
	if (!pdfFile) return 'sample-paper.pdf missing';
	await app.workspace.getLeaf(true).openFile(pdfFile);
	await sleep(1600);

	const page = [...document.querySelectorAll('.page[data-page-number="1"]')].find(
		(p) => p.getBoundingClientRect().width > 0,
	);
	if (!page) return 'visible page 1 not found';
	const spans = [...page.querySelectorAll('.textLayer span')].filter((s) => s.textContent.trim());
	const startNode = spans[6].firstChild;
	const endNode = spans[7].firstChild;
	if (!startNode || !endNode) return 'span text node missing';
	const range = document.createRange();
	range.setStart(startNode, 0);
	range.setEnd(endNode, endNode.textContent.length);
	const selection = window.getSelection();
	selection.removeAllRanges();
	selection.addRange(range);
	const rect = range.getBoundingClientRect();
	spans[7].dispatchEvent(
		new PointerEvent('pointerup', { bubbles: true, button: 0, clientX: rect.right, clientY: rect.bottom }),
	);
	await sleep(500);

	const bubble = document.querySelector('.pst-bubble');
	if (!bubble) return 'bubble missing';
	bubble.click();
	await sleep(5000);

	const card = document.querySelector('.pst-card');
	if (!card) return 'card missing: ' + (document.querySelector('.pst-translation')?.textContent ?? '');
	const insert = card.querySelector('.pst-btn-primary');
	if (!insert) return 'insert button missing';
	insert.click();
	await sleep(1200);

	const content = await app.vault.read(noteFile);
	return JSON.stringify(
		{
			insertButtonText: insert.textContent,
			noteTail: content.slice(-420),
		},
		null,
		2,
	);
})();
