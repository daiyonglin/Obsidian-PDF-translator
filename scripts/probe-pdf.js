(() => {
	const page = document.querySelector('.page[data-page-number="1"]');
	const layer = page?.querySelector('.textLayer');
	const spans = layer ? [...layer.querySelectorAll('span')] : [];
	const sample = spans[0];
	const rect = sample?.getBoundingClientRect();
	let chain = [];
	let el = sample;
	while (el && chain.length < 6) {
		chain.push(el.tagName + '.' + (typeof el.className === 'string' ? el.className : ''));
		el = el.parentElement;
	}
	return JSON.stringify(
		{
			pages: [...document.querySelectorAll('.page')].map((p) => p.dataset.pageNumber),
			spans: spans.length,
			firstTexts: spans.slice(0, 4).map((s) => s.textContent),
			rect: rect ? { x: Math.round(rect.x), y: Math.round(rect.y), w: Math.round(rect.width), h: Math.round(rect.height) } : null,
			chain,
		},
		null,
		2,
	);
})();
