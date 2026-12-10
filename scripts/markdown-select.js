(async () => {
	const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
	const path = 'test-note.md';
	let file = app.vault.getAbstractFileByPath(path);
	if (!file) {
		file = await app.vault.create(
			path,
			'# Test note\n\nThis is a markdown paragraph used to verify that the plugin ignores non-PDF selections.\n',
		);
	}
	await app.workspace.getLeaf(true).openFile(file);
	await sleep(800);

	const content = document.querySelector('.cm-content');
	if (!content) return 'no cm-content';
	const walker = document.createTreeWalker(content, NodeFilter.SHOW_TEXT);
	const node = walker.nextNode();
	const range = document.createRange();
	range.setStart(node, 0);
	range.setEnd(node, Math.min(20, node.length));
	const selection = window.getSelection();
	selection.removeAllRanges();
	selection.addRange(range);

	content.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, button: 0 }));
	await sleep(500);

	return JSON.stringify({
		selected: selection.toString(),
		bubble: !!document.querySelector('.pst-bubble'),
		card: !!document.querySelector('.pst-card'),
	});
})();
