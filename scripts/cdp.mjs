// 开发辅助脚本：通过 Chrome DevTools Protocol 控制隔离的 Obsidian 开发实例。
// 用法：
//   node scripts/cdp.mjs targets
//   node scripts/cdp.mjs eval "app.vault.getName()"
//   node scripts/cdp.mjs shot "path/to/screenshot.png"
// 环境变量：CDP_PORT（默认 9223）

import { readFileSync, writeFileSync } from 'node:fs';

const port = process.env.CDP_PORT ?? '9223';
const command = process.argv[2] ?? 'targets';
const arg = process.argv[3] ?? '';

const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
const pages = targets.filter((t) => t.type === 'page');
const titleFilter = process.env.CDP_TARGET_TITLE;
const page = titleFilter
	? (pages.find((t) => t.title.includes(titleFilter)) ?? pages[0])
	: (pages.find((t) => t.url.includes('index.html')) ??
		pages.find((t) => t.title.includes('Obsidian')) ??
		pages[0]);

if (!page) {
	console.error('没有找到可调试的页面目标');
	process.exit(1);
}

if (command === 'targets') {
	for (const t of targets) {
		console.log(`${t.type}\t${t.title}\t${t.url}`);
	}
	process.exit(0);
}

const ws = new WebSocket(page.webSocketDebuggerUrl);
const pending = new Map();
let nextId = 1;

ws.addEventListener('message', (event) => {
	const message = JSON.parse(event.data);
	const resolver = pending.get(message.id);
	if (!resolver) return;
	pending.delete(message.id);
	if (message.error) resolver.reject(new Error(JSON.stringify(message.error)));
	else resolver.resolve(message.result);
});

await new Promise((resolve, reject) => {
	ws.addEventListener('open', resolve, { once: true });
	ws.addEventListener('error', reject, { once: true });
});

function send(method, params = {}) {
	const id = nextId++;
	return new Promise((resolve, reject) => {
		pending.set(id, { resolve, reject });
		ws.send(JSON.stringify({ id, method, params }));
	});
}

try {
	if (command === 'reload') {
		try {
			await send('Page.reload', { ignoreCache: true });
		} catch {
			// 页面在导航时会断开连接，属正常现象
		}
		console.log('reload requested');
	} else if (command === 'eval' || command === 'evalfile') {
		const expression = command === 'evalfile' ? readFileSync(arg, 'utf8') : arg;
		const result = await send('Runtime.evaluate', {
			expression,
			awaitPromise: true,
			returnByValue: true,
			userGesture: true,
		});
		if (result.exceptionDetails) {
			console.error(JSON.stringify(result.exceptionDetails, null, 2));
			process.exitCode = 1;
		} else {
			const value = result.result?.value;
			console.log(typeof value === 'string' ? value : JSON.stringify(value, null, 2));
		}
	} else if (command === 'show') {
		const { windowId } = await send('Browser.getWindowForTarget');
		await send('Browser.setWindowBounds', { windowId, bounds: { windowState: 'normal' } });
		await send('Page.bringToFront');
		console.log(`window ${windowId} shown`);
	} else if (command === 'shot') {
		const result = await send('Page.captureScreenshot', { format: 'png' });
		writeFileSync(arg, Buffer.from(result.data, 'base64'));
		console.log(arg);
	} else if (command === 'hotkey') {
		// 用法：hotkey ctrl+shift+y
		const parts = (arg || '').toLowerCase().split('+');
		const key = parts.at(-1) ?? '';
		const modifiers = (parts.includes('ctrl') ? 2 : 0) + (parts.includes('shift') ? 8 : 0) + (parts.includes('alt') ? 1 : 0);
		const code = `Key${key.toUpperCase()}`;
		const keyCode = key.toUpperCase().charCodeAt(0);
		await send('Input.dispatchKeyEvent', {
			type: 'keyDown',
			modifiers,
			key: key.toUpperCase(),
			code,
			windowsVirtualKeyCode: keyCode,
			nativeVirtualKeyCode: keyCode,
		});
		await send('Input.dispatchKeyEvent', {
			type: 'keyUp',
			modifiers,
			key: key.toUpperCase(),
			code,
			windowsVirtualKeyCode: keyCode,
			nativeVirtualKeyCode: keyCode,
		});
		console.log(`pressed ${arg}`);
	} else if (command === 'click') {
		const [x, y] = [Number(process.argv[3]), Number(process.argv[4])];
		await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
		await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
		console.log(`clicked ${x},${y}`);
	} else if (command === 'dragselect') {
		const pageNumber = arg || '1';
		const coords = await send('Runtime.evaluate', {
			expression: `(() => {
				const page = [...document.querySelectorAll('.page[data-page-number="${pageNumber}"]')].find(
					(p) => p.getBoundingClientRect().width > 0,
				);
				const layer = page?.querySelector('.textLayer');
				if (!layer) return null;
				const spans = [...layer.querySelectorAll('span')].filter((s) => s.textContent.trim());
				const fits = spans.filter((s) => {
					const r = s.getBoundingClientRect();
					return r.width > 4 && r.right < window.innerWidth - 30 && r.top > 100;
				});
				if (fits.length < 3) return null;
				const first = fits[0];
				const lineTop = first.getBoundingClientRect().top;
				const line = fits.filter((s) => Math.abs(s.getBoundingClientRect().top - lineTop) < 3);
				const a = line[0].getBoundingClientRect();
				const b = line[Math.min(line.length - 1, 2)].getBoundingClientRect();
				return { x1: a.x + 3, y1: a.y + a.height / 2, x2: b.right - 3, y2: b.y + b.height / 2 };
			})()`,
			returnByValue: true,
		});
		const coords2 = coords.result.value;
		if (!coords2) {
			console.error('找不到文本层');
			process.exit(1);
		}
		await send('Input.dispatchMouseEvent', {
			type: 'mousePressed',
			x: coords2.x1,
			y: coords2.y1,
			button: 'left',
			clickCount: 1,
		});
		for (let i = 1; i <= 6; i++) {
			await send('Input.dispatchMouseEvent', {
				type: 'mouseMoved',
				x: coords2.x1 + ((coords2.x2 - coords2.x1) * i) / 6,
				y: coords2.y1 + ((coords2.y2 - coords2.y1) * i) / 6,
				button: 'left',
				buttons: 1,
			});
		}
		await send('Input.dispatchMouseEvent', {
			type: 'mouseReleased',
			x: coords2.x2,
			y: coords2.y2,
			button: 'left',
			clickCount: 1,
		});
		await new Promise((resolve) => setTimeout(resolve, 800));
		const state = await send('Runtime.evaluate', {
			expression: `JSON.stringify({
				selected: window.getSelection().toString().slice(0, 100),
				bubble: !!document.querySelector('.pst-bubble'),
				bubbleText: document.querySelector('.pst-bubble')?.textContent ?? null
			})`,
			returnByValue: true,
		});
		console.log(state.result.value);
	} else if (command === 'winshot') {
		const result = await send('Runtime.evaluate', {
			expression:
				'(async () => { const win = window.electron.remote.getCurrentWindow(); const image = await win.capturePage(); return image.toPNG().toString("base64"); })()',
			awaitPromise: true,
			returnByValue: true,
		});
		writeFileSync(arg, Buffer.from(result.result.value, 'base64'));
		console.log(arg);
	} else {
		console.error(`未知命令：${command}`);
		process.exitCode = 1;
	}
} finally {
	ws.close();
}
