(async () => {
	const layer = document.querySelector('.page[data-page-number="1"] .textLayer');
	const spans = [...layer.querySelectorAll('span')].filter((s) => s.textContent && s.textContent.trim().length > 0);
	const start = spans[6];
	const end = spans[12];
	const range = document.createRange();
	range.setStart(start.firstChild, 0);
	range.setEnd(end.firstChild, end.textContent.length);
	const selection = window.getSelection();
	selection.removeAllRanges();
	selection.addRange(range);

	window.__pstTestCount = 0;
	const testListener = () => {
		window.__pstTestCount += 1;
	};
	document.addEventListener('pointerup', testListener, true);

	const before = selection.toString().length;
	end.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, button: 0, clientX: 500, clientY: 400 }));

	const immediate = window.getSelection()?.toString().length ?? -1;
	await new Promise((resolve) => setTimeout(resolve, 250));
	const after = window.getSelection()?.toString().length ?? -1;
	document.removeEventListener('pointerup', testListener, true);

	return JSON.stringify(
		{
			activeDocumentIsDocument: activeDocument === document,
			activeWindowIsWindow: activeWindow === window,
			testListenerFired: window.__pstTestCount,
			selectionBefore: before,
			selectionImmediate: immediate,
			selectionAfter: after,
			bubble: !!document.querySelector('.pst-bubble'),
		},
		null,
		2,
	);
})();
