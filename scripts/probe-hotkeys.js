(() => {
	const manager = app.hotkeyManager;
	const keys = manager?.defaultKeys ?? {};
	const hits = [];
	for (const [id, hotkeys] of Object.entries(keys)) {
		for (const hotkey of hotkeys ?? []) {
			if (hotkey.key?.toUpperCase() === 'T' && hotkey.modifiers?.includes('Mod') && hotkey.modifiers?.includes('Shift')) {
				hits.push(id + ' :: ' + JSON.stringify(hotkey));
			}
		}
	}
	return JSON.stringify(
		{
			defaultKeyCount: Object.keys(keys).length,
			ctrlShiftT: hits,
			reopenClosedTab: keys['app:reopen-closed-tab'] ?? null,
			pdfCommand: keys['pdf-translator:translate-selection'] ?? null,
		},
		null,
		2,
	);
})();
