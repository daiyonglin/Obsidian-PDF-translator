(async () => {
	window.__pstLogs = [];
	const layer = document.querySelector('.page[data-page-number="1"] .textLayer');
	if (!layer) return 'no layer';
	const spans = [...layer.querySelectorAll('span')].filter((s) => s.textContent && s.textContent.trim().length > 0);
	const start = spans[6];
	const end = spans[12];
	const range = document.createRange();
	range.setStart(start.firstChild, 0);
	range.setEnd(end.firstChild, end.textContent.length);
	const selection = window.getSelection();
	selection.removeAllRanges();
	selection.addRange(range);

	end.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, button: 0, clientX: 500, clientY: 400 }));
	await new Promise((resolve) => setTimeout(resolve, 600));

	return JSON.stringify(
		{
			logs: window.__pstLogs,
			bubble: !!document.querySelector('.pst-bubble'),
			selectionLength: selection.toString().length,
		},
		null,
		2,
	);
})();
