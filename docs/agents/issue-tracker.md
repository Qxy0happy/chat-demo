# Issue tracker：本地 markdown

本仓库的 issue 与 spec 以 markdown 文件保存在 `.scratch/` 下。

上游 `deepseek-ai/chat-demo` 为只读来源且未启用 Issues：不要向上游提交 issue 或 PR，
工作项一律记录在本地。

## 约定

- 每个功能一个目录：`.scratch/<feature-slug>/`
- spec 为 `.scratch/<feature-slug>/spec.md`
- 实现 issue 每个文件一张票：`.scratch/<feature-slug>/issues/<NN>-<slug>.md`，
  从 `01` 编号，禁止合并成单个 tickets 文件
- triage 状态记录为每个 issue 文件顶部的 `Status:` 行（取值见 `triage-labels.md`）
- 评论与讨论历史追加到文件末尾的 `## Comments` 标题下

## 当 skill 说「publish to the issue tracker」

在 `.scratch/<feature-slug>/` 下新建文件（目录不存在时一并创建）。

## 当 skill 说「fetch the relevant ticket」

读取指定路径的文件。用户通常会直接给出路径或编号。

## Wayfinding 操作

供 `/wayfinder` 使用。**map** 是一个文件，每张票对应一个 **child** 文件。

- **Map**：`.scratch/<effort>/map.md`（Notes / Decisions-so-far / Fog 正文）
- **Child ticket**：`.scratch/<effort>/issues/NN-<slug>.md`，从 `01` 编号，正文写问题；
  `Type:` 行记录票型（`research`/`prototype`/`grilling`/`task`），`Status:` 行记录
  `claimed`/`resolved`
- **阻塞**：文件顶部附近的 `Blocked by: NN, NN` 行；所列文件全部 `resolved` 即解除阻塞
- **Frontier**：扫描 `.scratch/<effort>/issues/`，取第一张未关闭、无阻塞、未被认领的票，
  编号小者优先
- **认领**：开工前把 `Status:` 设为 `claimed` 并保存
- **解决**：在 `## Answer` 标题下追加答案，`Status:` 设为 `resolved`，再把上下文指针
  （要点 + 链接）追加到 `map.md` 的 Decisions-so-far
