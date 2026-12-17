# PDF Scholar

[简体中文](https://github.com/daiyonglin/Obsidian-PDF-translator/blob/main/README.md) · **English**

Read, translate and understand academic PDFs inside Obsidian: inline translation, selection-to-chat AI questions, whole-paper memory, cited answers, and concise notes.

[![Release](https://img.shields.io/github/v/release/daiyonglin/Obsidian-PDF-translator)](https://github.com/daiyonglin/Obsidian-PDF-translator/releases)
[![License](https://img.shields.io/github/license/daiyonglin/Obsidian-PDF-translator)](LICENSE)
![Obsidian](https://img.shields.io/badge/Obsidian-1.13.1%2B-7c3aed)

![PDF Scholar demo](docs/images/demo.gif)

## Core features

- **Inline translation**: select PDF text and translate it in place; translation streams token by token, formulas render with MathJax in the card, and passages broken by formulas, figures, columns or page breaks can be stitched.
- **Ask AI about a selection**: click **提问 AI** in the bubble; the passage is attached to the right-side chat, then you type your own question. Answers cite pages such as `[p.3]`.
- **Whole-paper memory**: the paper is indexed in the background; follow-up questions keep a compact digest of earlier turns.
- **Concise notes**: **总结并插入** generates a question-plus-summary note; **复制全文** keeps the full answer.
- **Independent models**: translate with Google while the assistant uses DeepSeek, OpenAI/ChatGPT, or another OpenAI-compatible API.
- **Reading workflow**: translation history, glossary import/export, streamed output, and local cache.

## Quick start

1. Install and enable **PDF Scholar** from Community plugins.
2. Open a PDF with a real text layer; the paper is indexed in the background.
3. Select text and choose **翻译** or **提问 AI**.
4. Ask in the right-side assistant; use **总结并插入** to save a concise note.
5. Configure models under **Settings → PDF Scholar**.

## Model configuration

| Setting | Description |
|---|---|
| Translation engine | Auto / OpenAI-compatible API / Google free translation |
| Translation URL, model, key | Used when translation uses an OpenAI-compatible API |
| Assistant model source | Follow the translation API, or use a custom configuration |
| Assistant URL, model, key | Used for Custom. DeepSeek: `https://api.deepseek.com` + `deepseek-chat`; OpenAI: `https://api.openai.com/v1` + `gpt-4o-mini` |

- Translation and assistant keys are stored in separate Obsidian SecretStorage entries, never in the plugin data file.
- “Follow translation” is the default; “Custom” enables e.g. Google translation with DeepSeek/ChatGPT for the assistant.
- Any provider exposing an OpenAI-compatible chat completions endpoint works for either role.
- The API URL may be a base URL (`https://api.deepseek.com`, `https://api.openai.com/v1`) or a full `.../chat/completions` endpoint; it is normalized automatically and existing settings keep working.

## Screenshots

![Selection bubble](docs/images/bubble.png)

![Translation card](docs/images/card.png)

![Reading assistant](docs/images/assistant.png)

![Model and assistant settings](docs/images/settings.png)

## Memory architecture

![PDF Scholar memory architecture](docs/figures/memory-architecture.png)

Working, paper and session memory are implemented; research and user memory are extension points.

## Installation

- **Community plugins**: Obsidian → Settings → Community plugins → Browse → search for **PDF Scholar**.
- **Manual**: download `main.js`, `manifest.json` and `styles.css` from the [latest release](https://github.com/daiyonglin/Obsidian-PDF-translator/releases/tag/0.2.6) into `.obsidian/plugins/pdf-translator/`, then reload.
- **Requirements**: Obsidian **1.13.1+**; the PDF must have a text layer.

## Privacy

- No telemetry; notes and PDFs are not uploaded automatically.
- Requests are sent only when you translate or ask; only the selected text or assembled context goes to your configured provider.
- Paper indexes, session memory and cache stay in the plugin data directory.

## Development

```bash
npm install
npm run build   # type-check + bundle main.js
npm run lint
```

Issues and suggestions: [GitHub Issues](https://github.com/daiyonglin/Obsidian-PDF-translator/issues)

## License

MIT
