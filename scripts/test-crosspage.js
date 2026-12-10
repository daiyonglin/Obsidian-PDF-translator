(async () => {
	const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
	document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));

	const page1 = document.querySelector('.page[data-page-number="1"]');
	const page2 = document.querySelector('.page[data-page-number="2"]');
	if (!page1 || !page2) return 'pages missing';
	page2.scrollIntoView({ block: 'center' });
	await sleep(600);

	const spans1 = [...page1.querySelectorAll('.textLayer span')].filter((s) => s.textContent.trim());
	const spans2 = [...page2.querySelectorAll('.textLayer span')].filter((s) => s.textContent.trim());
	if (!spans1.length || !spans2.length) return 'spans missing';

	const textNodeOf = (span) => {
		let node = span.firstChild;
		while (node && node.nodeType !== Node.TEXT_NODE) node = node.firstChild;
		return node;
	};
	const start = textNodeOf(spans1[spans1.length - 1]);
	const end = textNodeOf(spans2[0]);
	if (!start || !end) return 'text node missing';
	const range = document.createRange();
	range.setStart(start, 0);
	range.setEnd(end, end.textContent.length);
	const selection = window.getSelection();
	selection.removeAllRanges();
	selection.addRange(range);

	const rect = range.getBoundingClientRect();
	spans2[0].dispatchEvent(
		new PointerEvent('pointerup', { bubbles: true, button: 0, clientX: rect.right, clientY: rect.bottom }),
	);
	await sleep(700);

	return JSON.stringify({
		selectedLength: selection.toString().length,
		bubble: !!document.querySelector('.pst-bubble'),
		notices: [...document.querySelectorAll('.notice')].map((notice) => notice.textContent),
	});
})();
