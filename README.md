# PDF Scholar

**简体中文** · [English](https://github.com/daiyonglin/Obsidian-PDF-translator/blob/main/README.en.md)

在 Obsidian 中阅读、翻译和理解学术 PDF：划词翻译、选中内容问 AI、整篇论文记忆、带页码引用的回答，以及精简的问答笔记。

[![Release](https://img.shields.io/github/v/release/daiyonglin/Obsidian-PDF-translator)](https://github.com/daiyonglin/Obsidian-PDF-translator/releases)
[![License](https://img.shields.io/github/license/daiyonglin/Obsidian-PDF-translator)](LICENSE)
![Obsidian](https://img.shields.io/badge/Obsidian-1.13.1%2B-7c3aed)

![PDF Scholar 演示](docs/images/demo.gif)

## 核心功能

- **划词翻译**：选中 PDF 文字，就地翻译；译文流式输出，卡片内公式用 MathJax 渲染；支持公式、图表、分栏、跨页导致的断句拼接。
- **提问 AI**：划词气泡点「提问 AI」，选中内容自动附加到右侧聊天，等你输入自己的问题；回答带 `[p.N]` 页码引用。
- **整篇论文记忆**：后台建立论文索引和摘要；多轮对话保留早期问答摘要，回答不局限于当前页。
- **精简笔记**：点「总结并插入」生成「问题 + 精简总结」写入当前笔记；完整回答可「复制全文」。
- **模型解耦**：翻译可用 Google 免费翻译，阅读助手可单独配置 DeepSeek、OpenAI/ChatGPT 或其他兼容 API。
- **阅读辅助**：译文历史、术语表导入/导出、流式输出、本地缓存。

## 快速使用

1. 在 Obsidian 社区插件中安装并启用 **PDF Scholar**。
2. 打开带文本层的 PDF，插件会在后台建立论文索引。
3. 划选文字，在气泡中选择 **翻译** 或 **提问 AI**。
4. 在右侧阅读助手输入问题；点击「总结并插入」把精简结论写入当前笔记。
5. 在 **设置 → PDF Scholar** 中按需配置翻译与助手模型。

## 模型配置

| 配置 | 说明 |
|---|---|
| 翻译引擎 | 自动 / OpenAI 兼容 API / Google 免费翻译 |
| 翻译接口、模型、密钥 | 翻译使用 OpenAI 兼容接口时填写 |
| 助手模型来源 | 跟随翻译的 API 配置，或独立配置 |
| 助手 API 地址、模型、密钥 | 独立配置时使用。例如 DeepSeek：`https://api.deepseek.com` + `deepseek-chat`；OpenAI：`https://api.openai.com/v1` + `gpt-4o-mini` |

- API 密钥分别保存在 Obsidian SecretStorage 的独立条目中，不写入插件数据文件。
- 默认「跟随翻译」保持旧行为；选择「独立配置」即可实现「Google 翻译 + DeepSeek / ChatGPT 讲解」。
- 任何兼容 OpenAI Chat Completions 的服务都可以作为翻译或助手接口。
- 接口地址可填 base URL（如 `https://api.deepseek.com`、`https://api.openai.com/v1`）或完整 `.../chat/completions` 地址，插件会自动归一化；已有配置保持兼容。

## 界面

![划词气泡](docs/images/bubble.png)

![译文卡片](docs/images/card.png)

![阅读助手](docs/images/assistant.png)

![独立模型与阅读助手设置](docs/images/settings.png)

## 记忆架构

![PDF Scholar 记忆架构](docs/figures/memory-architecture.png)

工作记忆、论文记忆与会话记忆已实现；研究记忆和用户记忆为后续扩展。

## 安装

- **社区插件**：Obsidian → 设置 → 第三方插件 → 浏览 → 搜索 **PDF Scholar**。
- **手动安装**：从 [最新 Release](https://github.com/daiyonglin/Obsidian-PDF-translator/releases/tag/0.2.6) 下载 `main.js`、`manifest.json`、`styles.css`，放入 `.obsidian/plugins/pdf-translator/` 后重载。
- **最低版本**：Obsidian **1.13.1+**；PDF 需要真实文本层。

## 隐私

- 无遥测、不自动上传笔记或 PDF。
- 只在你主动翻译或提问时，将选区或组装后的上下文发送到你配置的服务。
- 论文索引、会话记忆和缓存保存在插件数据目录。

## 开发

```bash
npm install
npm run build   # 类型检查 + 打包 main.js
npm run lint
```

问题与建议：[GitHub Issues](https://github.com/daiyonglin/Obsidian-PDF-translator/issues)

## License

MIT
