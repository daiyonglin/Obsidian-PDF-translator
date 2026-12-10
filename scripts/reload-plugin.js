(async () => {
	if (!console.__pst_patched) {
		console.__pst_patched = true;
		window.__pstLogs = [];
		for (const level of ['log', 'warn', 'error']) {
			const original = console[level].bind(console);
			console[level] = (...args) => {
				window.__pstLogs.push(
					level + ': ' + args.map((a) => (typeof a === 'string' ? a : JSON.stringify(a))).join(' '),
				);
				original(...args);
			};
		}
	}
	window.__pstLogs.length = 0;
	await app.plugins.disablePlugin('pdf-translator');
	await new Promise((resolve) => setTimeout(resolve, 200));
	await app.plugins.enablePlugin('pdf-translator');
	await new Promise((resolve) => setTimeout(resolve, 600));
	const plugin = app.plugins.plugins['pdf-translator'];
	return JSON.stringify(
		{
			logs: window.__pstLogs,
			loaded: !!plugin,
			events: plugin?._events?.length ?? 'n/a',
		},
		null,
		2,
	);
})();
