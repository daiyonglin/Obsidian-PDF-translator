(async () => {
	const layer = document.querySelector('.page[data-page-number="1"] .textLayer');
	if (!layer) return 'no text layer';
	const spans = [...layer.querySelectorAll('span')].filter((s) => s.textContent && s.textContent.trim().length > 0);
	if (spans.length < 13) return 'not enough spans: ' + spans.length;

	const start = spans[6];
	const end = spans[12];
	const range = document.createRange();
	range.setStart(start.firstChild, 0);
	range.setEnd(end.firstChild, end.textContent.length);

	const selection = window.getSelection();
	selection.removeAllRanges();
	selection.addRange(range);

	const rect = range.getBoundingClientRect();
	end.dispatchEvent(
		new PointerEvent('pointerup', {
			bubbles: true,
			clientX: rect.right,
			clientY: rect.bottom,
			button: 0,
		}),
	);

	await new Promise((resolve) => setTimeout(resolve, 400));

	const bubble = document.querySelector('.pst-bubble');
	return JSON.stringify(
		{
			selectedRawLength: selection.toString().length,
			rect: { x: Math.round(rect.x), y: Math.round(rect.y), w: Math.round(rect.width), h: Math.round(rect.height) },
			bubble: !!bubble,
			bubbleText: bubble?.textContent ?? null,
			bubbleRect: bubble
				? Object.fromEntries(
						['left', 'top', 'right', 'bottom', 'width', 'height'].map((k) => [k, Math.round(bubble.getBoundingClientRect()[k])]),
					)
				: null,
		},
		null,
		2,
	);
})();
