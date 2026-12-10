(async () => {
	const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
	const before = {
		card: document.querySelectorAll('.pst-card').length,
		bubble: document.querySelectorAll('.pst-bubble').length,
	};
	await app.plugins.disablePlugin('pdf-translator');
	await sleep(400);
	const after = {
		card: document.querySelectorAll('.pst-card').length,
		bubble: document.querySelectorAll('.pst-bubble').length,
		plugin: !!app.plugins.plugins['pdf-translator'],
	};
	await app.plugins.enablePlugin('pdf-translator');
	await sleep(600);
	return JSON.stringify({ before, after, reenabled: !!app.plugins.plugins['pdf-translator'] }, null, 2);
})();
