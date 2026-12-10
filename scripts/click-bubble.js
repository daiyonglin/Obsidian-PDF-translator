(async () => {
	const bubble = document.querySelector('.pst-bubble');
	if (!bubble) return 'no bubble';
	bubble.click();
	await new Promise((resolve) => setTimeout(resolve, 5000));
	const card = document.querySelector('.pst-card');
	const translation = document.querySelector('.pst-translation');
	return JSON.stringify(
		{
			card: !!card,
			error: translation?.classList.contains('pst-error') ?? null,
			translation: translation?.textContent?.slice(0, 200) ?? null,
			source: document.querySelector('.pst-source')?.textContent?.slice(0, 80) ?? null,
			meta: document.querySelector('.pst-card-meta')?.textContent ?? null,
			cardRect: card
				? Object.fromEntries(
						['left', 'top', 'width', 'height'].map((k) => [k, Math.round(card.getBoundingClientRect()[k])]),
					)
				: null,
		},
		null,
		2,
	);
})();
