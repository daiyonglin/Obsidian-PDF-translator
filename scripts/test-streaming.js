(async () => {
	const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
	document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));

	const page = [...document.querySelectorAll('.page[data-page-number="1"]')].find(
		(p) => p.getBoundingClientRect().width > 0,
	);
	if (!page) return 'visible page missing';
	const spans = [...page.querySelectorAll('.textLayer span')].filter((s) => s.textContent.trim());
	const startNode = spans[6].firstChild;
	const endNode = spans[8].firstChild;
	if (!startNode || !endNode) return 'span node missing';

	const range = document.createRange();
	range.setStart(startNode, 0);
	range.setEnd(endNode, endNode.textContent.length);
	const selection = window.getSelection();
	selection.removeAllRanges();
	selection.addRange(range);
	const rect = range.getBoundingClientRect();
	spans[8].dispatchEvent(
		new PointerEvent('pointerup', { bubbles: true, button: 0, clientX: rect.right, clientY: rect.bottom }),
	);
	await sleep(300);

	const bubble = document.querySelector('.pst-bubble');
	if (!bubble) return 'bubble missing';
	bubble.click();

	const samples = [];
	let stable = 0;
	let previous = 0;
	for (let i = 0; i < 120; i++) {
		await sleep(120);
		const el = document.querySelector('.pst-translation');
		const length = el ? (el.textContent ?? '').length : 0;
		const loading = el ? el.classList.contains('pst-loading') : false;
		samples.push({ ms: i * 120, length, loading });
		stable = length > 0 && length === previous && !loading ? stable + 1 : 0;
		previous = length;
		if (stable >= 5) break;
	}

	const el = document.querySelector('.pst-translation');
	return JSON.stringify(
		{
			meta: document.querySelector('.pst-card-meta')?.textContent,
			samples: samples.filter((s) => s.length > 0).slice(0, 20),
			firstNonZeroMs: samples.find((s) => s.length > 0)?.ms ?? null,
			finalLength: samples.at(-1)?.length ?? 0,
			text: el?.textContent,
		},
		null,
		2,
	);
})();
