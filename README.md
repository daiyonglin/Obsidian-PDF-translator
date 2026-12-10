# PDF 划词翻译（PDF Translator）

在 Obsidian 的 PDF 视图里划选文本，就地翻译，并把译文记入 Markdown 笔记。

> 开发中（P1 技术验证已完成）。当前版本仅用于本地开发与测试，尚未发布。

## 功能（当前）

- PDF 文本层划选 → 「翻译」气泡 → 点击翻译
- 译文卡片：原文折叠、译文、页码、字符数、引擎、复制、关闭；**标题栏可拖动**
- 快捷键 `Ctrl+Shift+Y` 翻译当前 PDF 选区
- 引擎可切换：**自动**（有 Key 用 DeepSeek，否则 Google）/ DeepSeek（OpenAI 兼容）/ Google 免费
- **记入笔记**：生成带页码链接、引擎与时间的 Markdown 引用块
- **翻译缓存**：相同原文只请求一次，命中显示「缓存」
- **流式输出**：DeepSeek 逐字显示，失败自动回退非流式
- **请求取消**：关闭卡片 / 新翻译时中止旧请求
- **译文历史**：右侧边栏查看、搜索、复制、记入笔记、删除
- **术语表**：列表管理，注入 DeepSeek 提示词，并参与缓存键
- **当前页双语对照**：右侧边栏按段落显示原文与译文，支持单栏/双栏 PDF、逐段缓存、停止
- API Key 保存在 Obsidian SecretStorage，不写入插件数据
- 错误提示：401 / 429 / 超时 / 网络错误；跨页选区、扫描版 PDF 有提示

计划中（P3–P4）：段落级记入笔记、术语表导入/导出、v0.2.0 发布。

## 安装（开发版）

1. 克隆仓库，`npm install && npm run build`；
2. 运行 `powershell -File scripts/install.ps1 -Vault "D:\Obsidian-Note"`（把三个成品文件复制到目标仓库）；
3. 在 Obsidian 设置 → 第三方插件中启用「PDF 划词翻译」，若列表没有则重启 Obsidian。

手动安装等价于把 `main.js`、`manifest.json`、`styles.css` 复制到 `<Vault>/.obsidian/plugins/pdf-translator/`。

> 这是「安装成品」到主仓库；开发仍在独立仓库 + 开发库进行，开发库挂载见 `scripts/launch-dev.ps1`。

### 手动测试步骤

1. 打开设置 → 第三方插件 → PDF 划词翻译，**API Key 先留空**（使用 Google 免费翻译）；
2. 打开一篇文字版 PDF，拖选一句英文；
3. 点击选区旁的「翻译」气泡（或按 `Ctrl+Shift+Y`）；
4. 卡片出现后可用「复制译文」、`Esc` 关闭；
5. 需要测 DeepSeek 时，临时填入 Key，翻译**一句短文本**验证后立刻清空。

## 开发

```bash
npm install
npm run dev      # watch 构建
npm run build    # 类型检查 + 生产构建
npm run lint     # ESLint（含 Obsidian 插件规则）
```

调试脚本（`scripts/`）：

- `launch-dev.ps1`：启动隔离的 Obsidian 开发实例并打开测试库
- `cdp.mjs`：通过 Chrome DevTools Protocol 执行 `eval` / `reload` / `click` / `hotkey` / `dragselect` / 截图
- `unload-test.js`：验证禁用插件后 DOM 与监听器清理

## 设置

| 设置 | 说明 |
|---|---|
| 翻译引擎 | 自动（推荐）/ DeepSeek（OpenAI 兼容）/ Google 免费 |
| API Key | DeepSeek 或其他 OpenAI 兼容服务的 Key，保存在 Obsidian SecretStorage |
| 接口地址 | 默认 `https://api.deepseek.com` |
| 模型 | 默认 `deepseek-chat` |
| 目标语言 | 简体中文 / 繁體中文 / English / 日本語 |
| 术语表 | 一行一条 `原词 = 译法`，注入 DeepSeek 提示词 |
| 流式输出 | 逐字显示，失败自动回退 |
| 使用翻译缓存 | 相同原文命中缓存时立即返回 |
| 清空翻译缓存 / 清空译文历史 | 删除本机对应数据 |

## 隐私

- 插件只在用户点击「翻译」或按快捷键时发送**选中的文本**；
- 不收集遥测、不上传笔记或 PDF 文件；
- 请求发往用户配置的翻译服务（默认 DeepSeek；兜底为 Google）。

## 许可

MIT
