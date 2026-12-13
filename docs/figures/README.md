# Figure 1 — PDF Scholar memory architecture

Files:

- `memory-architecture.svg` — editable vector source
- `memory-architecture.pdf` — print-ready vector
- `memory-architecture.png` — 2400 × 1500 raster preview

Suggested caption (English):

> **Figure 1 | Layered memory architecture of the PDF Scholar reading assistant.**
> PDF text, reading notes and dialogue are indexed into structured evidence. A five-tier memory hierarchy separates transient working context, paper memory, session memory, research memory and user/procedural memory. Retrieval assembles a bounded, citation-aware context for the LLM; answers and notes are returned to the user, while extracted facts and session summaries are written back asynchronously. Solid arrows denote indexing/write operations; dashed arrows denote retrieval and consolidation. Working, paper and session memory are implemented in 0.2.x; research and user/procedural memory are extension points.

Suggested caption (中文):

> **图 1 | PDF Scholar 阅读助手的分层记忆架构。**
> PDF 文本、阅读笔记与对话被索引为结构化证据；五层记忆分别保存瞬时工作上下文、论文记忆、会话记忆、研究记忆与用户/程序记忆。检索阶段在 token 预算内组装带页码引用的上下文供 LLM 使用；回答与笔记返回用户，抽取的事实和会话摘要异步写回记忆。实线表示索引/写入，虚线表示检索与整合。0.2.x 已实现工作记忆、论文记忆与会话记忆；研究记忆与用户/程序记忆为后续扩展。
