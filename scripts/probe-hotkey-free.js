(() => {
	const keys = app.hotkeyManager?.defaultKeys ?? {};
	const combos = new Map();
	for (const [id, hotkeys] of Object.entries(keys)) {
		for (const hotkey of hotkeys ?? []) {
			const combo = [...(hotkey.modifiers ?? [])].sort().join('+') + '+' + hotkey.key;
			if (!combos.has(combo)) combos.set(combo, []);
			combos.get(combo).push(id);
		}
	}
	const wanted = ['Mod+Shift+Y', 'Mod+Shift+U', 'Mod+Shift+K', 'Mod+Shift+J', 'Mod+Shift+O', 'Mod+Shift+P', 'Mod+Shift+L', 'Mod+Shift+E'];
	const result = {};
	for (const combo of wanted) result[combo] = combos.get(combo) ?? null;
	return JSON.stringify(result, null, 2);
})();
