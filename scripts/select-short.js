(async () => {
	const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
	const page = [...document.querySelectorAll('.page[data-page-number="1"]')].find(
		(p) => p.getBoundingClientRect().width > 0,
	);
	if (!page) return 'visible page 1 not found';
	const spans = [...page.querySelectorAll('.textLayer span')].filter((s) => s.textContent.trim());
	if (spans.length < 9) return 'not enough spans';
	const start = spans[6];
	const end = spans[8];
	const range = document.createRange();
	range.setStart(start.firstChild, 0);
	range.setEnd(end.firstChild, end.textContent.length);
	const selection = window.getSelection();
	selection.removeAllRanges();
	selection.addRange(range);
	const rect = range.getBoundingClientRect();
	end.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, button: 0, clientX: rect.right, clientY: rect.bottom }));
	await sleep(400);
	const bubble = document.querySelector('.pst-bubble');
	return JSON.stringify({ selected: selection.toString(), bubble: !!bubble });
})();
