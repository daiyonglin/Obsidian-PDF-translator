(() => {
	const pages = [...document.querySelectorAll('.page[data-page-number="2"]')];
	const page = pages.find((p) => p.getBoundingClientRect().width > 0) ?? pages[0];
	if (!page) return 'page 2 missing';
	page.scrollIntoView({ block: 'center' });
	const rect = page.getBoundingClientRect();
	return JSON.stringify({ top: Math.round(rect.top), bottom: Math.round(rect.bottom), spans: page.querySelectorAll('.textLayer span').length });
})();
