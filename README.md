# PDF Scholar

<div align="center">
	<img src="docs/images/icon-512.png" width="96" alt="PDF Scholar icon" />
	<p><strong>Read, translate and understand research papers — without leaving Obsidian.</strong></p>
	<p>PDF 划词翻译 · AI 阅读助手 · 论文记忆</p>
	<p>
		<img src="https://img.shields.io/github/v/release/daiyonglin/Obsidian-PDF-translator" alt="Release" />
		<img src="https://img.shields.io/github/license/daiyonglin/Obsidian-PDF-translator" alt="License" />
		<img src="https://img.shields.io/badge/Obsidian-1.13.1%2B-7c3aed" alt="Obsidian 1.13.1+" />
		<img src="https://img.shields.io/badge/Obsidian%20Community-Listed-8a7cf5" alt="Obsidian Community" />
	</p>
	<p>
		<a href="#english">English</a> ·
		<a href="#简体中文">简体中文</a> ·
		<a href="#memory-architecture">Memory architecture</a>
	</p>
</div>

## Demo

A short walkthrough of the current workflow: select a passage, attach it to the reading assistant, ask your own question, get a cited answer, then save a concise summary to your notes.

![PDF Scholar demo](docs/images/demo.gif)

*Simulated demo for illustration; the actual UI follows your Obsidian theme and settings. [Standalone HTML demo](docs/demo.html) · [MP4](docs/images/demo.mp4).*

## Memory architecture

![PDF Scholar memory architecture](docs/figures/memory-architecture.png)

*Layered memory architecture and lifecycle: working, paper and session memory are implemented; research and user memory are planned extension points.*

---

<a id="english"></a>
## English

### What it solves

Reading a paper usually means switching between Obsidian, a browser, and a translation app. Worse, PDF selections often break at formulas, figures, tables, columns or page boundaries, so you cannot even copy the sentence you want.

PDF Scholar works directly on Obsidian's PDF text layer:

**Select → translate or ask AI → cited answer → stitch broken fragments → save a concise note.**

### Features

| Feature | What it does |
|---|---|
| **Inline translation** | Select text in a PDF; the bubble offers **翻译** and **提问 AI**. Click translate to translate in place. |
| **Selection stitching** | Sentences broken by formulas, figures, tables, columns or pages can be appended and re-translated as one passage. |
| **AI reading assistant** | Index the whole paper and ask about methods, equations, experiments or selected passages; answers cite pages and can be inserted into notes. |
| **Translation card** | Collapsible source, streamed translation, page number and engine; retranslate, undo the last append, copy, or save to a note. |
| **Save to notes** | Save translations or AI answers with a page link such as `[[paper.pdf#page=3]]`; AI answers offer a concise “question + summary” insert so full answers are not pasted by default. |
| **Translation history** | Searchable sidebar: copy, insert into a note, delete. |
| **Glossary** | Add, edit, search and delete term pairs; paste import or file import from `.txt`, `.csv`, `.json`; export to the clipboard. Terms are injected into the prompt and the cache key. |
| **Engines** | DeepSeek, OpenAI or any OpenAI-compatible endpoint, with Google free translation as a no-key fallback. |
| **Independent models** | Translation and the reading assistant can use different models. For example: Google for translation, DeepSeek or ChatGPT for the assistant. Configure it under **Reading assistant → Assistant model source**. |
| **Streaming and cache** | Streamed output when supported; repeated requests are served from a local cache. |
| **No default hotkey** | Nothing conflicts with your existing shortcuts; bind the translate command yourself if you want one. |
| **Private by design** | No telemetry, no vault upload. Only the text you explicitly translate is sent to the provider. |

### Requirements

- **Obsidian 1.13.1+** (desktop recommended; mobile is not officially tested).
- A PDF with a **real text layer** — scanned/image-only PDFs are not supported and the plugin will tell you.
- Optional: an API key for DeepSeek, OpenAI or another OpenAI-compatible service. Without a key, translation falls back to Google. The assistant can reuse the translation API or use its own API address, model and key.

### Installation

#### Community plugins (recommended)

1. Open **Settings → Community plugins** in Obsidian.
2. Click **Browse**, search for **PDF Scholar**.
3. **Install**, then **Enable**.

The community listing is here: <https://community.obsidian.md/plugins/pdf-translator>

#### Manual installation

1. Download `main.js`, `manifest.json` and `styles.css` from the [latest release](https://github.com/daiyonglin/Obsidian-PDF-translator/releases/tag/0.2.5).
2. Copy them into `<Vault>/.obsidian/plugins/pdf-translator/`.
3. Restart Obsidian (or reload the vault), then enable **PDF Scholar** in **Settings → Community plugins**.

#### BRAT (beta builds)

Add this repository as a beta plugin in [BRAT](https://github.com/TfTHacker/obsidian42-brat). The stable release is also available in the community plugin list.

#### From source

```bash
git clone https://github.com/daiyonglin/Obsidian-PDF-translator.git
cd Obsidian-PDF-translator
npm install
npm run build
# copy main.js, manifest.json and styles.css into <Vault>/.obsidian/plugins/pdf-translator/
```

### Quick start

1. Open a PDF with selectable text.
2. Select a sentence — the `翻译` bubble appears.
3. Click the bubble; the translation card opens and streams the translation.
4. If the sentence is broken, click **追加选区** on the card and select the next fragment.
5. Click **记入笔记** to save the source, translation and page link to your note.

### Usage

#### Translate a PDF selection

![Selection bubble](docs/images/bubble.png)

- Select text in the PDF view; the bubble appears next to the selection.
- Click the bubble, or bind a hotkey to the command **翻译 PDF 选区** (Translate PDF selection) in **Settings → Hotkeys** (for example `Ctrl+Shift+Y`). No default hotkey is set.
- The card shows the source, the streamed translation, the page number and the engine used.

#### AI reading assistant

The **阅读助手** sidebar indexes the current PDF once (pages, sections, abstract, method, experiments, conclusion) and keeps that paper memory locally. It can answer questions while you are still reading the abstract, because it has the paper's structure and summaries, not only the visible page.

- Open the assistant from the ribbon (book icon) or run **打开阅读助手**.
- Select a passage and click **提问 AI** in the bubble: the passage is attached to the chat, then you type your own question. The same happens with the sparkles icon on a translation card.
- Answers stream as they are generated (desktop uses Electron's network stack to bypass browser CORS; other platforms fall back to a single response).
- Follow-up questions keep the same paper context; answers show page citations such as `[p.3]`.
- Use **总结并插入** to generate a concise question-plus-summary note with one extra model call; use **复制全文** if you want the complete answer.
- Formulas use Obsidian's MathJax renderer. LaTeX delimiters such as `\( ... \)` and `\[ ... \]` are normalized to `$ ... $` and `$$ ... $$` before an answer or note summary is rendered/inserted, so formulas stay readable in Markdown notes.
- Use the brain icon to review automatically extracted memories.
- Long conversations keep a compact digest of earlier questions, so early questions are not forgotten even when recent turns are trimmed.

![AI reading assistant](docs/images/assistant.png)

Translation and the assistant are configured independently. In **Settings → PDF Scholar → 阅读助手 → 助手模型来源**, choose **跟随翻译的 API 配置** to share the translation API, or **独立配置** to give the assistant its own API address, model and key — for example, translate with Google while the assistant uses DeepSeek or ChatGPT. The assistant key is stored in a separate SecretStorage entry. Indexing and answers are sent only when you open the assistant or ask a question; memory files stay in the plugin data directory.



#### Stitch broken selections

This is the feature that makes academic reading practical.

![Append selection](docs/images/append.png)

1. Translate the first fragment.
2. Click **追加选区** on the card — the button changes to **选择中…**.
3. Select the next fragment. You can scroll, cross columns, or move to the next page.
4. The plugin joins the fragments, updates the source, and re-translates the combined passage.
5. Made a mistake? Click the undo icon in the card header to remove the last appended fragment.

#### Work with the translation card

![Translation card](docs/images/card.png)

| Action | How |
|---|---|
| Retranslate | Header refresh icon — bypasses the cache and requests a fresh translation |
| Undo last append | Header undo icon (visible after merging fragments) |
| Copy translation | **复制译文** |
| Save to note | **记入笔记** |
| Move the card | Drag the title bar; double-click the title bar to reset its position |
| Close | `Esc` or the `×` button |

#### Save to notes

**记入笔记** appends a quote callout to the last active Markdown note. The result looks like this:

```markdown
> [!quote] p.3 · [[paper.pdf#page=3]]
> original text…
>
> **译文**：translated text…
> *DeepSeek · 2026-12-13 10:30*
```

![Note output](docs/images/note.png)

The page link is generated with Obsidian's link settings, so it follows your preferred link format.

#### Translation history

Click the languages ribbon icon, or run **打开译文历史** (Open translation history), to open the sidebar. History entries can be searched, copied, inserted into a note, or deleted. History is stored locally; clear it from settings at any time.

![Translation history](docs/images/history.png)

#### Glossary

Open **Settings → PDF Scholar → 术语表** to manage term pairs.

- Add, edit, delete and search terms.
- **Paste import** supports `原词 = 译法`, `原词 => 译法`, or tab-separated lines.
- **File import** supports `.txt`, `.md`, `.csv` and `.json`:

```text
attention = 注意力
transformer => 变换器
beam search	束搜索
```

```json
[
  { "source": "attention", "target": "注意力" },
  { "source": "transformer", "target": "变换器" }
]
```

- **Export** copies all terms to the clipboard.
- Terms are inserted into the LLM prompt and participate in the cache key, so editing the glossary invalidates older cached translations.

![Glossary settings](docs/images/glossary.png)

### Engines and API key

| Engine | Behaviour |
|---|---|
| **Auto** | Uses the OpenAI-compatible endpoint when an API key is set; otherwise falls back to Google. |
| **DeepSeek / OpenAI-compatible** | Uses your `Base URL` and `Model`. Defaults: `https://api.deepseek.com` and `deepseek-chat`. |
| **Google free** | Uses an unofficial free endpoint. No key required; lower quality and may be rate-limited. |

- The API key is stored in Obsidian's **SecretStorage**, never written to the plugin's `data.json`.
- Streaming uses the provider's streamed response; if the endpoint does not support it or is blocked, the plugin falls back to a single response.
- OpenAI-compatible providers (DeepSeek, OpenAI, SiliconFlow, Moonshot, local gateways, etc.) work as long as they expose a chat completions endpoint. The assistant can point at a different provider/model than translation.

### Settings reference

![Independent translation and assistant model settings](docs/images/settings.png)

| Setting | Description |
|---|---|
| Translation engine | Auto / OpenAI-compatible / Google free |
| Translation base URL | OpenAI-compatible endpoint, e.g. `https://api.deepseek.com` or `https://api.openai.com/v1` |
| Translation model | Model name, e.g. `deepseek-chat` or `gpt-4o-mini` |
| Translation API key | Stored in SecretStorage; leave empty to use the Google fallback in Auto mode |
| Target language | 简体中文 / 繁體中文 / English / 日本語 |
| Glossary | Term pairs; search, paste/file import, export |
| Reading assistant | Enable the right-sidebar assistant; index on opening a PDF |
| Assistant model source | Follow translation API, or custom independent model configuration |
| Assistant API URL / model / key | Used when the source is Custom; the key has its own SecretStorage entry |
| Context limit | Maximum tokens per assistant request; larger budgets preserve more of the conversation |
| Auto memory | Auto-extract and review / review first / off |
| Streaming | Stream translated text when supported |
| Translation cache | Skip duplicate requests; clear from settings |
| Clear history | Remove all sidebar history entries |

On Obsidian 1.13.1+, settings are declared with the declarative settings API, so they also appear in Obsidian's settings search.

### Privacy and network

- Network requests happen **only when you trigger a translation**.
- The request contains the selected text, your target language, the glossary terms and the system prompt. It is sent to the provider you configured (or the Google fallback).
- No notes, PDFs or file names are uploaded.
- No telemetry, analytics or ads.
- The system clipboard is accessed only when you click **Copy translation** or **Export glossary**.
- Reading-assistant requests contain the current question, selected text/page, paper summaries and retrieved passages; assistant memory and conversation summaries are stored locally in `.obsidian/plugins/pdf-translator/assistant/`.
- Cache and history are stored locally in `.obsidian/plugins/pdf-translator/cache.json` and `history.json`.
- The Google free endpoint is unofficial and may be unavailable or rate-limited; use an API key for serious reading.

### Compatibility and limitations

- Requires a PDF text layer. Scanned/image-only PDFs are not supported (OCR is out of scope).
- Complex layouts (three columns, sidebars, formula-dense pages) may still need manual selection stitching.
- Google free translation is lower quality than LLM engines, especially for formulas and terminology.
- Mobile is not officially tested. The plugin uses no Node/Electron APIs, but the PDF view and workflows are designed for desktop.

### Troubleshooting

| Problem | What to try |
|---|---|
| No `翻译` bubble | Make sure you are in a PDF view with a text layer; try selecting with the mouse; reload Obsidian after installing. |
| PDF text cannot be selected | It is probably a scanned PDF. Run OCR first, or use a text-based PDF. |
| `401 / 403` from the provider | Check the API key, base URL and model; make sure the key has access to the model. |
| Translation is slow or stuck | Disable **Streaming** in settings; check your proxy/network; Google fallback may be rate-limited. |
| No hotkey | No default hotkey is set. Go to **Settings → Hotkeys** and search for **翻译 PDF 选区**. |
| Where is my data? | Cache/history live in `.obsidian/plugins/pdf-translator/`; clear them from settings. |
| After updating to 0.2.2 | 0.2.2 requires Obsidian 1.13.1+. On older versions, keep using 0.1.1. |

### Development

```bash
npm install
npm run build   # type-check + bundle main.js
npm run lint    # eslint
```

The plugin is written in TypeScript and bundled with esbuild. Pull requests and issues are welcome: <https://github.com/daiyonglin/Obsidian-PDF-translator/issues>

### License

MIT

---

<a id="简体中文"></a>
## 简体中文

### 解决什么问题

读论文时，我们通常要在 Obsidian、浏览器和翻译软件之间来回切换；更麻烦的是，PDF 里的句子经常被公式、图表、表格、分栏或分页打断，连复制完整句子都做不到。

PDF Scholar 直接工作在 Obsidian 的 PDF 文本层上：

**划选 → 翻译 → 拼接被截断的片段 → 向 AI 助手追问整篇论文 → 记入笔记。**

### 功能

| 功能 | 说明 |
|---|---|
| **划词即译** | 在 PDF 中选中文字，气泡提供「翻译」和「提问 AI」；点击翻译就地翻译。 |
| **选区拼接** | 被公式、图表、表格、分栏或分页打断的句子，可以追加选区后合并重译。 |
| **AI 阅读助手** | 自动索引整篇论文，可追问方法、公式、实验或选中段落；回答带页码，可插入笔记。 |
| **译文卡片** | 原文折叠、流式译文、页码与引擎；支持重新翻译、撤销追加、复制、记入笔记。 |
| **记入笔记** | 保存译文或 AI 回答，并带 `[[论文.pdf#page=3]]` 页码链接；AI 回答提供「问题 + 精简总结」插入，不默认粘贴全文。 |
| **译文历史** | 侧边栏搜索、复制、记入笔记、删除。 |
| **术语表** | 增删改查、搜索；支持粘贴导入，或从 `.txt` / `.csv` / `.json` 文件导入；可导出到剪贴板。术语会注入提示词并参与缓存键。 |
| **多引擎** | DeepSeek、OpenAI 或任意 OpenAI 兼容接口；无 Key 时可用 Google 免费翻译兜底。 |
| **模型解耦** | 翻译与阅读助手可使用不同模型，例如「Google 翻译 + DeepSeek / ChatGPT 阅读助手」；在设置 → 阅读助手 → 助手模型来源中独立配置。 |
| **流式输出与缓存** | 翻译与 AI 回答支持流式显示；相同翻译请求命中本地缓存。 |
| **不占用默认快捷键** | 避免与现有快捷键冲突；需要时自行绑定。 |
| **隐私优先** | 无遥测、不上传笔记；只发送你主动翻译或提问的相关内容。 |

### 环境要求

- **Obsidian 1.13.1+**（建议桌面端；移动端未正式测试）。
- PDF 需要有**真实文本层**；扫描版/纯图片 PDF 不支持，插件会提示。
- 可选：DeepSeek、OpenAI 或其他 OpenAI 兼容服务的 API Key；不填时翻译使用 Google 免费翻译。阅读助手可沿用翻译的 API，也可独立配置 API 地址、模型和密钥。

### 安装

#### 社区插件市场（推荐）

1. 打开 Obsidian **设置 → 第三方插件**；
2. 点击 **浏览**，搜索 **PDF Scholar**；
3. **安装**，然后 **启用**。

社区页面：<https://community.obsidian.md/plugins/pdf-translator>

#### 手动安装

1. 从[最新 Release](https://github.com/daiyonglin/Obsidian-PDF-translator/releases/tag/0.2.5)下载 `main.js`、`manifest.json`、`styles.css`；
2. 放到 `<仓库>/.obsidian/plugins/pdf-translator/`；
3. 重启 Obsidian（或重新加载仓库），在 **设置 → 第三方插件** 中启用。

#### BRAT（测试版）

在 [BRAT](https://github.com/TfTHacker/obsidian42-brat) 中添加本仓库即可安装 beta 版本；稳定版请使用社区插件市场。

#### 从源码构建

```bash
git clone https://github.com/daiyonglin/Obsidian-PDF-translator.git
cd Obsidian-PDF-translator
npm install
npm run build
# 再把 main.js、manifest.json、styles.css 复制到上面的插件目录
```

### 快速开始

1. 打开一篇有文本层的 PDF；
2. 选中一段文字，出现「翻译」气泡；
3. 点击气泡，译文卡片打开并逐字显示译文；
4. 如果句子被图表/分栏/分页打断，点卡片上的「追加选区」，再选下一段；
5. 点「记入笔记」，原文、译文和页码链接会写入当前 Markdown 笔记。

### 使用说明

#### 划词翻译

![划词气泡](docs/images/bubble.png)

- 在 PDF 中选中文字，气泡出现在选区旁边；
- 点击气泡翻译；也可以在 **设置 → 快捷键** 中为命令 **翻译 PDF 选区** 绑定快捷键（例如 `Ctrl+Shift+Y`），插件默认不占用快捷键；
- 卡片显示原文、流式译文、页码和所用引擎。

#### AI 阅读助手

右侧「阅读助手」会为当前 PDF 建立一次整篇索引（页码、章节、摘要、方法、实验、结论），并把论文记忆保存在本地。因此你刚开始读 Abstract 时，它已经能回答 Method / Experiments 里的问题。

- 点击左侧 ribbon 的书本图标，或运行命令 **打开阅读助手**；
- 划选后点气泡里的 **提问 AI**（或译文卡片的 ✨ 图标）：选中文本会附加到右侧聊天框，你再输入自己的问题；
- 回答流式生成（桌面端通过 Electron 网络栈绕过浏览器 CORS；其他平台回退为一次性返回）；
- 多轮追问共享同一篇论文的上下文，回答带 `[p.3]` 页码引用；
- 点「总结并插入」会额外调用一次模型生成「问题 + 精简总结」再写入笔记；想看完整内容可点「复制全文」；
- 公式统一使用 Obsidian 的 MathJax 渲染；模型输出的 `\( ... \)`、`\[ ... \]` 会在渲染/插入前自动转换为 `$ ... $`、`$$ ... $$`，避免笔记中出现原始 LaTeX；
- 点标题栏的 brain 图标审阅自动提取的记忆；
- 较长对话会保留早期问答的压缩摘要，避免多轮之后忘记最开始的问题。

![AI 阅读助手](docs/images/assistant.png)

翻译和阅读助手的模型可以分开配置。在 **设置 → PDF Scholar → 阅读助手 → 助手模型来源** 中选择「跟随翻译的 API 配置」，或选择「独立配置」并为助手单独填写 API 地址、模型和密钥——例如翻译用 Google 免费翻译，助手用 DeepSeek 或 ChatGPT。助手密钥保存在独立的 SecretStorage 条目中；只在打开助手或提问时发送请求，记忆文件保存在插件数据目录。

#### 拼接被截断的选区

![追加选区](docs/images/append.png)

1. 先选中第一段并翻译；
2. 点卡片上的「追加选区」，按钮变为「选择中…」；
3. 再选中下一段（可以滚动、跨栏、跨页）；
4. 插件会把两段合并成完整原文并重新翻译；
5. 点错了？点卡片标题栏的撤销图标，撤销上一次追加。

#### 译文卡片操作

![译文卡片](docs/images/card.png)

| 操作 | 方式 |
|---|---|
| 重新翻译 | 标题栏刷新图标，跳过缓存重新请求 |
| 撤销上一次追加 | 标题栏撤销图标（合并后出现） |
| 复制译文 | 「复制译文」 |
| 记入笔记 | 「记入笔记」 |
| 移动卡片 | 拖动标题栏；双击标题栏恢复默认位置 |
| 关闭 | `Esc` 或标题栏 `×` |

#### 记入笔记

「记入笔记」会把引用块追加到最近编辑的 Markdown 笔记，格式如下：

```markdown
> [!quote] p.3 · [[论文.pdf#page=3]]
> 原文……
>
> **译文**：中文……
> *DeepSeek · 2026-12-13 10:30*
```

![记入笔记](docs/images/note.png)

页码链接会遵循 Obsidian 的链接格式设置。

#### 译文历史

点击左侧 ribbon 的语言图标，或运行命令 **打开译文历史**。历史支持搜索、复制、记入笔记、删除；数据保存在本地，可在设置中清空。

![译文历史](docs/images/history.png)

#### 术语表

打开 **设置 → PDF Scholar → 术语表**：

- 添加、编辑、删除、搜索术语；
- **粘贴导入**支持 `原词 = 译法`、`原词 => 译法` 或 Tab 分隔；
- **文件导入**支持 `.txt`、`.md`、`.csv`、`.json`：

```text
attention = 注意力
transformer => 变换器
beam search	束搜索
```

```json
[
  { "source": "attention", "target": "注意力" },
  { "source": "transformer", "target": "变换器" }
]
```

- **导出**会把全部术语复制到剪贴板；
- 术语会注入 LLM 提示词并参与缓存键，因此修改术语表后旧译文不会命中缓存。

![术语表设置](docs/images/glossary.png)

### 引擎与 API Key

| 引擎 | 行为 |
|---|---|
| **自动** | 有 API Key 时使用 OpenAI 兼容接口；没有 Key 时回退 Google。 |
| **DeepSeek / OpenAI 兼容** | 使用你填写的 `接口地址` 和 `模型`，默认 `https://api.deepseek.com` + `deepseek-chat`。 |
| **Google 免费** | 非官方免费接口，无需 Key；质量较低，可能限流。 |

- API Key 保存在 Obsidian **SecretStorage**，不会写入插件的 `data.json`；
- 流式输出使用提供方的流式响应；接口不支持或被网络阻断时自动回退为一次性返回；
- 任何兼容 OpenAI Chat Completions 的服务（DeepSeek、SiliconFlow、Moonshot、本地网关等）都可以使用。

### 设置项

| 设置 | 说明 |
|---|---|
| 翻译引擎 | 自动 / OpenAI 兼容 / Google 免费 |
| 翻译接口地址 | OpenAI 兼容接口，例如 `https://api.deepseek.com` 或 `https://api.openai.com/v1` |
| 翻译模型 | 模型名称，例如 `deepseek-chat` 或 `gpt-4o-mini` |
| 翻译 API 密钥 | 保存在 SecretStorage；自动模式下留空则使用 Google |
| 目标语言 | 简体中文 / 繁體中文 / English / 日本語 |
| 术语表 | 术语对；搜索、粘贴导入、文件导入、导出 |
| 阅读助手 | 是否启用右侧助手；打开 PDF 时建立索引 |
| 助手模型来源 | 跟随翻译的 API 配置，或独立配置 |
| 助手 API 地址 / 模型 / 密钥 | 独立配置时使用；助手密钥保存在独立的 SecretStorage 条目 |
| 上下文上限 | 单次助手请求的最大 token；越大越不容易忘记较早问答 |
| 自动记忆 | 自动提取并审阅 / 先审阅 / 关闭 |
| 流式输出 | 支持时逐字显示译文 |
| 翻译缓存 | 相同请求只请求一次；可在设置中清空 |
| 译文历史 | 可清空 |

Obsidian 1.13.1+ 使用声明式设置 API，设置项也会出现在 Obsidian 的全局设置搜索中。

### 隐私与网络

- 只有**你主动触发翻译**时才会联网；
- 请求内容包括：选中的文本、目标语言、术语表术语和系统提示词；发送到你配置的服务商（或 Google 免费接口）；
- 不上传笔记、PDF 或文件名；
- 无遥测、无统计、无广告；
- 只有点击「复制译文」或「导出术语表」时才会访问系统剪贴板；
- 阅读助手请求包含当前问题、选中文本/页码、论文摘要与检索片段；助手记忆与会话摘要保存在本地 `.obsidian/plugins/pdf-translator/assistant/`；
- 缓存和历史保存在本地 `.obsidian/plugins/pdf-translator/cache.json` 与 `history.json`；
- Google 免费接口为非官方接口，可能不可用或限流；正式使用建议配置 API Key。

### 兼容性与已知限制

- 需要 PDF 文本层；扫描版/纯图片 PDF 不支持（OCR 不在本插件范围内）；
- 三栏、侧栏、公式密集等复杂排版仍建议手动拼接选区；
- Google 免费翻译质量低于 LLM，公式和术语场景尤其明显；
- 移动端未正式测试；插件不依赖 Node/Electron，但 PDF 阅读与工作流按桌面端设计。

### 常见问题

| 问题 | 排查 |
|---|---|
| 没有出现「翻译」气泡 | 确认在 PDF 视图中、PDF 有文本层；用鼠标重新划选；安装后重载 Obsidian。 |
| PDF 文字无法选中 | 很可能是扫描版，请先 OCR，或换用带文本层的 PDF。 |
| 服务商返回 `401 / 403` | 检查 API Key、接口地址和模型名；确认 Key 有该模型权限。 |
| 翻译很慢或卡住 | 在设置中关闭「流式输出」；检查代理/网络；Google 免费接口可能限流。 |
| 没有快捷键 | 插件默认不占用快捷键；到 **设置 → 快捷键** 搜索 **翻译 PDF 选区** 自行绑定。 |
| 数据在哪里？ | 缓存/历史在 `.obsidian/plugins/pdf-translator/`；可在设置中清空。 |
| 升级到 0.2.2 后不可用 | 0.2.2 需要 Obsidian 1.13.1+；旧版本继续使用 0.1.1。 |

### 开发

```bash
npm install
npm run build   # 类型检查 + 打包 main.js
npm run lint    # eslint
```

插件使用 TypeScript + esbuild。欢迎提交 Issue 或 PR：<https://github.com/daiyonglin/Obsidian-PDF-translator/issues>

### 许可

MIT
