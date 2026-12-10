(async () => {
	const source = await (await fetch('app://obsidian.md/starter.js')).text();
	const channels = [...source.matchAll(/(?:invoke|send|sendSync)\(\s*["'`]([^"'`]+)["'`]/g)].map((m) => m[1]);
	const vaultHits = [...source.matchAll(/.{50}(openVault|open-vault|vaultOpen|vault-open|selectVault|openFolder|vault-picker|vaultPicker).{80}/g)]
		.map((m) => m[0])
		.slice(0, 20);
	return JSON.stringify({ channels: [...new Set(channels)], vaultHits }, null, 2);
})();
