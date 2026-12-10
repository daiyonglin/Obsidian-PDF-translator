(async () => {
	// 拦截 console，收集插件日志
	window.__pstLogs = [];
	for (const level of ['log', 'warn', 'error']) {
		if (!console['__pst_' + level]) {
			const original = console[level].bind(console);
			console['__pst_' + level] = original;
			console[level] = (...args) => {
				window.__pstLogs.push(level + ': ' + args.map((a) => (typeof a === 'string' ? a : JSON.stringify(a))).join(' '));
				original(...args);
			};
		}
	}

	const layer = document.querySelector('.page[data-page-number="1"] .textLayer');
	const spans = [...layer.querySelectorAll('span')].filter((s) => s.textContent && s.textContent.trim().length > 0);
	const start = spans[6];
	const end = spans[12];
	const range = document.createRange();
	range.setStart(start.firstChild, 0);
	range.setEnd(end.firstChild, end.textContent.length);
	const selection = window.getSelection();
	selection.removeAllRanges();
	selection.addRange(range);

	end.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, button: 0, clientX: 500, clientY: 400 }));
	await new Promise((resolve) => setTimeout(resolve, 500));

	return JSON.stringify(
		{
			logs: window.__pstLogs,
			bubble: !!document.querySelector('.pst-bubble'),
			selectionLength: window.getSelection()?.toString().length,
		},
		null,
		2,
	);
})();
