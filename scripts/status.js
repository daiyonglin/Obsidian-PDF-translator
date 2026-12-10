(() => {
	const pages = [...document.querySelectorAll('.page[data-page-number]')].map((p) => {
		const r = p.getBoundingClientRect();
		return {
			n: p.dataset.pageNumber,
			x: Math.round(r.x),
			y: Math.round(r.y),
			w: Math.round(r.width),
			spans: p.querySelectorAll('.textLayer span').length,
		};
	});
	return JSON.stringify({
		vault: app.vault.getName(),
		plugin: !!app.plugins.plugins['pdf-translator'],
		view: app.workspace.activeLeaf?.view?.getViewType?.(),
		containers: document.querySelectorAll('.pdf-container').length,
		bubble: !!document.querySelector('.pst-bubble'),
		card: !!document.querySelector('.pst-card'),
		pages,
	});
})();
