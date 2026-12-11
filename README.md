# PDF Inline Translator · PDF 划词翻译

Select text in an Obsidian PDF, translate it in place, stitch selections broken by formulas or layout, and save the result to your Markdown notes.

![Translation card](docs/images/card.png)

[English](#english) · [简体中文](#简体中文)

---

<a id="english"></a>
## English

### Features

- **Inline translation** — select text in a PDF and a small “翻译” bubble appears; click it, or assign a hotkey in **Settings → Hotkeys** and use that.
- **Selection stitching** — for sentences interrupted by formulas, figures, tables or column/page breaks, click **追加选区** on the card and select the next fragment; the fragments are joined and re-translated as one passage.
- **Translation card** — original text (collapsible), streamed translation, page number, engine; retranslate, undo the last appended selection, drag the title bar to move it out of the way.
- **Save to notes** — insert a quote callout with the original text, translation, engine/time and a `[[paper.pdf#page=N]]` link. Undoable with `Ctrl+Z`.
- **Translation history** — searchable sidebar with copy / insert to note / delete.
- **Glossary** — manage term pairs (add, edit, delete, search); paste-import or file-import from `.txt` / `.csv` / `.json`; export to clipboard. Terms are injected into the LLM prompt and participate in the cache key.
- **Engines** — DeepSeek / any OpenAI-compatible endpoint (automatic, or fixed), with Google free translation as a no-key fallback.
- **Privacy-first** — the plugin only sends the selected text when you click translate or press the shortcut. No telemetry, no vault upload.

### Requirements

- Obsidian **1.13.0+** (desktop recommended).
- A PDF with a real text layer (scanned PDFs are not supported; the plugin will tell you).
- Optional: an API key for DeepSeek/OpenAI-compatible service, or use Google free fallback.

### Installation

**From the release (easiest)**

1. Download `main.js`, `manifest.json` and `styles.css` from the [latest release](https://github.com/daiyonglin/Obsidian-PDF-translator/releases/tag/0.1.2).
2. Put them in `<Vault>/.obsidian/plugins/pdf-translator/`.
3. Restart Obsidian (or reload the vault), then enable **PDF Inline Translator** in **Settings → Community plugins**.

**From source**

```bash
npm install
npm run build
# then copy main.js, manifest.json and styles.css into the plugin folder above
```

**BRAT** — after a GitHub release is published, add this repository as a beta plugin in [BRAT](https://github.com/TfTHacker/obsidian42-brat). The plugin is not in the community plugin list yet.

### Usage

1. Open a text-layer PDF.
2. Select a sentence — click **翻译**. To use a keyboard shortcut, assign one to the command **Translate PDF selection** in **Settings → Hotkeys** (for example `Ctrl+Shift+Y`). No default hotkey is set, to avoid conflicts with your existing shortcuts.
3. In the card you can:
   - **追加选区** — select more text (next column, next page, after a figure) to merge and re-translate;
   - **记入笔记** — append a quote callout to the last edited Markdown note;
   - **复制译文**, **重译** (re-select engine), drag the header, or `Esc` to close.
4. Ribbon icon **languages** opens **Translation history**.
5. Settings let you choose the engine, target language, glossary, streaming and cache.

### Selection stitching (important)

Real papers often break a sentence with math symbols, a figure, or a column/page boundary. Instead of trying to select an impossible range:

1. Select the first fragment and translate.
2. Click **追加选区** — the card shows “选择中…”.
3. Select the next fragment (you can scroll, cross columns or pages).
4. The plugin joins the fragments, updates the card and translates the combined passage.

![Append selection](docs/images/append.png)

### Save to notes

“记入笔记” writes:

```markdown
> [!quote] p.3 · [[paper.pdf#page=3]]
> original text…
>
> **译文**：translated text…
> *DeepSeek · 2026-12-10 18:00*
```

![Note output](docs/images/note.png)

### History and glossary

![Translation history](docs/images/history.png)

![Glossary settings](docs/images/glossary.png)

### Settings

| Setting | Description |
|---|---|
| Translation engine | Auto (API key → DeepSeek, otherwise Google), DeepSeek/OpenAI-compatible, or Google free |
| Base URL / Model | Any OpenAI-compatible endpoint, e.g. `https://api.deepseek.com` + `deepseek-chat` |
| API key | Stored in Obsidian SecretStorage, never written to `data.json` |
| Target language | 简体中文 / 繁體中文 / English / 日本語 |
| Glossary | Term pairs; search, paste import, file import (txt/csv/json), export to clipboard |
| Streaming | Stream DeepSeek output, fall back to non-streaming |
| Cache | Skip duplicate requests; clear cache |
| History | Clear translation history |

### Privacy

- Network requests happen only when you trigger a translation.
- Only the selected text is sent to the configured provider; no notes, PDFs or filenames are uploaded.
- API keys are kept in Obsidian SecretStorage; telemetry is not used.
- The system clipboard is accessed only when you click **Copy translation** or **Export glossary**.
- The free Google endpoint is unofficial and may be rate-limited.

### Limitations

- Scanned/image-only PDFs are not supported.
- Complex layouts (three columns, sidebars, formula-dense pages) may still need manual selection stitching.
- Google free translation is lower quality than LLM engines, especially for formulas.

### License

MIT

---

<a id="简体中文"></a>
## 简体中文

在 Obsidian 的 PDF 里划选文本，就地翻译，并可一键记入 Markdown 笔记。

### 功能

- **划词即译**：PDF 中选中文字，出现「翻译」气泡；点击翻译，或在 **设置 → 快捷键** 中为「翻译 PDF 选区」命令绑定快捷键。
- **选区拼接**：句子被公式、图表、分栏或换页打断时，点卡片上的「追加选区」，再选下一段，插件会自动合并并重新翻译。
- **译文卡片**：原文折叠、流式译文、页码、引擎；可重新翻译、撤销上一次追加选区；标题栏可拖动。
- **记入笔记**：生成包含原文、译文、引擎/时间与 `[[论文.pdf#page=N]]` 链接的引用块，支持 `Ctrl+Z` 撤销。
- **译文历史**：侧边栏搜索、复制、记入笔记、删除。
- **术语表**：增删改查、搜索；支持粘贴导入，或从 `.txt` / `.csv` / `.json` 文件导入；可导出到剪贴板。术语会注入提示词并参与缓存键。
- **多引擎**：DeepSeek / 任意 OpenAI 兼容接口（自动或固定），无 Key 时可用 Google 免费翻译兜底。
- **隐私优先**：只有点击翻译或按快捷键时才发送选中文本；无遥测、不上传笔记。

### 环境要求

- Obsidian **1.13.0+**（建议桌面端）。
- PDF 需要有文本层（扫描版不支持，插件会提示）。
- 可选：DeepSeek/OpenAI 兼容服务的 API Key；不填则使用 Google 免费翻译。

### 安装

**从 Release 安装（最简单）**

1. 从[最新 Release](https://github.com/daiyonglin/Obsidian-PDF-translator/releases/tag/0.1.2)下载 `main.js`、`manifest.json`、`styles.css`；
2. 放到 `<仓库>/.obsidian/plugins/pdf-translator/`；
3. 重启 Obsidian（或重新加载仓库），在 **设置 → 第三方插件** 中启用「PDF Inline Translator」。

**从源码构建**

```bash
npm install
npm run build
# 再把 main.js、manifest.json、styles.css 复制到上面的插件目录
```

发布 GitHub Release 后，也可以用 **BRAT** 添加本仓库作为 beta 插件；目前尚未上架社区插件市场。

### 使用

1. 打开一篇有文本层的 PDF。
2. 选中一段文字，点「翻译」。如需快捷键，在 **设置 → 快捷键** 中为「翻译 PDF 选区」命令绑定（例如 `Ctrl+Shift+Y`）；插件默认不占用快捷键，避免与现有快捷键冲突。
3. 在卡片上可以：
   - **追加选区**：继续选择下一段（可跨栏、跨页、跳过图表），合并后重新翻译；
   - **记入笔记**：把引用块追加到最近编辑的 Markdown 笔记；
   - **复制译文**、重新选择引擎、拖动标题栏、按 `Esc` 关闭。
4. 左侧 ribbon 的 **语言图标** 打开译文历史。
5. 设置中可切换引擎、目标语言、术语表、流式与缓存。

### 选区拼接（重要）

论文中的公式、图片、分栏或换页经常让一句话无法一次选中：

1. 先选中第一段并翻译；
2. 点卡片上的「追加选区」（按钮变为「选择中…」）；
3. 再选中下一段（可以滚动、跨栏、跨页）；
4. 插件会把两段合并成完整原文并重新翻译。

### 记入笔记

「记入笔记」会写入：

```markdown
> [!quote] p.3 · [[论文.pdf#page=3]]
> 原文……
>
> **译文**：中文……
> *DeepSeek · 2026-12-10 18:00*
```

### 设置

| 设置 | 说明 |
|---|---|
| 翻译引擎 | 自动（有 Key 用 DeepSeek，否则 Google）/ DeepSeek（OpenAI 兼容）/ Google 免费 |
| 接口地址 / 模型 | 任意 OpenAI 兼容服务，如 `https://api.deepseek.com` + `deepseek-chat` |
| API Key | 保存在 Obsidian SecretStorage，不写入 `data.json` |
| 目标语言 | 简体中文 / 繁體中文 / English / 日本語 |
| 术语表 | 术语对；支持搜索、粘贴导入、文件导入（txt/csv/json）、导出到剪贴板 |
| 流式输出 | DeepSeek 逐字显示，失败自动回退 |
| 翻译缓存 | 相同原文只请求一次，可清空 |
| 译文历史 | 可清空 |

### 隐私

- 只在用户触发翻译时联网；
- 只发送选中的文本，不上传笔记、PDF 或文件名；
- API Key 存在 Obsidian SecretStorage，无遥测；
- 只有点击「复制译文」或「导出术语表」时才会访问系统剪贴板；
- Google 免费接口为非官方接口，可能限流。

### 已知限制

- 不支持扫描版/无文本层 PDF；
- 三栏、侧栏、公式密集等复杂排版仍建议手动拼接选区；
- Google 免费翻译质量低于 LLM，公式场景尤其明显。

### 许可

MIT
