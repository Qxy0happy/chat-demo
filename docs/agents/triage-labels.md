# Triage 标签

各 skill 以五个规范 triage 角色表述状态。本文件把角色映射到本仓库 tracker 中实际使用的
标签字符串。

| 角色（mattpocock/skills） | 本仓库标签        | 含义                      |
| ------------------------- | ----------------- | ------------------------- |
| `needs-triage`            | `needs-triage`    | 维护者需要评估            |
| `needs-info`              | `needs-info`      | 等待报告者补充信息        |
| `ready-for-agent`         | `ready-for-agent` | 规格完整，可交给 AFK 代理 |
| `ready-for-human`         | `ready-for-human` | 需要人工实现              |
| `wontfix`                 | `wontfix`         | 不予处理                  |

本仓库使用本地 markdown tracker，这些字符串写作 issue 文件顶部的 `Status:` 值，
不创建远端标签。

当 skill 提到某个角色（例如「apply the AFK-ready triage label」）时，使用表中对应的
字符串。
