(() => {
	const pages = [...document.querySelectorAll('.page[data-page-number="1"]')];
	const page = pages.find((p) => p.getBoundingClientRect().width > 0) ?? pages[0];
	if (!page) return 'page 1 missing';
	page.scrollIntoView({ block: 'start' });
	const rect = page.getBoundingClientRect();
	return JSON.stringify({ top: Math.round(rect.top), bottom: Math.round(rect.bottom), visible: Math.round(rect.width) > 0 });
})();
