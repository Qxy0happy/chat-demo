# 领域文档

工程类 skill 在探索代码库时应如何消费本仓库的领域文档。

## 探索之前先读

- 根目录的 **`GLOSSARY.md`**；或
- 根目录的 **`GLOSSARY-MAP.md`**（若存在）：它指向每个上下文各自的 `GLOSSARY.md`，
  读取与当前主题相关的那些。
- **`docs/adr/`**：读取与即将改动的区域相关的 ADR。多上下文仓库中还要查看
  `src/<context>/docs/adr/` 下的上下文级决策。

上述文件不存在时**静默继续**。不要提示缺失，也不要主动建议创建；术语或决策真正落定时，
由 `/domain-modeling` skill（经 `/grill-with-docs` 与 `/improve-codebase-architecture` 到达）
按需创建。

## 文件结构

单上下文仓库（本仓库当前形态）：

    /
    ├── GLOSSARY.md
    ├── docs/adr/
    │   ├── 0001-tauri-pacman.md
    │   └── 0002-fixed-origin-data-directory.md
    └── src/

多上下文仓库（根目录出现 `GLOSSARY-MAP.md` 时）：

    /
    ├── GLOSSARY-MAP.md
    ├── docs/adr/                  ← 系统级决策
    └── src/
        ├── ordering/
        │   ├── GLOSSARY.md
        │   └── docs/adr/          ← 上下文级决策
        └── billing/
            ├── GLOSSARY.md
            └── docs/adr/

## 使用术语表中的词汇

输出中出现领域概念时（issue 标题、重构提案、假设、测试名等），使用 `GLOSSARY.md` 定义的
术语，不要漂移到术语表明确避免的同义词。

需要的概念尚未进入术语表，这本身是信号：要么在发明项目不使用的语言（重新考虑），
要么存在真实缺口（留给 `/domain-modeling` 记录）。

## 标出 ADR 冲突

输出与既有 ADR 矛盾时，明确标出，不要静默覆盖：

> _与 ADR-0007（事件溯源订单）矛盾，但值得重开，因为……_
