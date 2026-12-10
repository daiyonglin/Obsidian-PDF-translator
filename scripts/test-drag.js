(async () => {
	const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
	const card = document.querySelector('.pst-card');
	if (!card) return 'no card';
	const head = card.querySelector('.pst-card-head');
	const headRect = head.getBoundingClientRect();
	const before = card.getBoundingClientRect();
	const startX = headRect.x + 40;
	const startY = headRect.y + 10;
	head.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: startX, clientY: startY }));
	window.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, button: 0, clientX: startX + 160, clientY: startY + 120 }));
	window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, button: 0, clientX: startX + 160, clientY: startY + 120 }));
	await sleep(200);
	const after = card.getBoundingClientRect();
	return JSON.stringify({
		before: { left: Math.round(before.left), top: Math.round(before.top) },
		after: { left: Math.round(after.left), top: Math.round(after.top) },
		moved: Math.round(after.left) !== Math.round(before.left) || Math.round(after.top) !== Math.round(before.top),
	});
})();
