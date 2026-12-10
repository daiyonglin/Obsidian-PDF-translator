(() => {
	const page = document.querySelector('.page[data-page-number="2"]');
	const spans = [...page.querySelectorAll('.textLayer span')].filter((s) => s.textContent.trim());
	const rects = spans.map((s) => {
		const r = s.getBoundingClientRect();
		return { t: s.textContent.slice(0, 22), x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) };
	});
	const visible = rects.filter((r) => r.w > 4 && r.y > 100 && r.y < 800 && r.x + r.w < 1370);
	return JSON.stringify({ total: rects.length, visible: visible.length, sample: rects.slice(0, 6), sampleVisible: visible.slice(0, 5) }, null, 2);
})();
