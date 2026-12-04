---
name: decision-board
description: 维护当前对话的侧栏「决策导图」面板（<Artifact Directory Path>/decision_board.json），在大需求、多模块方案讨论时以思维导图与待办清单形式边聊边打勾、记录拍板与已否决结论，并与用户在右侧面板的勾选/批注双向同步。
---

# 决策导图（Decision Board）使用协议

本技能对应右侧辅助面板 `[决策导图](sidecar://decision-board/board/)`。每个对话的数据独立保存在当前对话的 `<Artifact Directory Path>/decision_board.json`。

## 1. 数据格式（JSON）

写入 `<Artifact Directory Path>/decision_board.json` 时严格遵循以下结构（普通文件，**不要**传 `ArtifactMetadata`）：

```json
{
  "version": 1,
  "title": "议题总标题",
  "subtitle": "一句话说明讨论目标或阶段（选填）",
  "updatedAt": "2026-12-04T11:30:00+08:00",
  "updatedBy": "ai",
  "userDirty": false,
  "userChanges": [],
  "nodes": [
    {
      "id": "n1",
      "title": "第 1 块：底层架构",
      "status": "done",
      "decision": "前后端分离 + 无状态 Token 认证",
      "note": "",
      "children": [
        {
          "id": "n1-1",
          "title": "登录凭证存储方案",
          "status": "done",
          "decision": "Access Token 放内存，Refresh Token 存 HttpOnly Cookie",
          "note": ""
        },
        {
          "id": "n1-2",
          "title": "将长期凭证直接存入 localStorage",
          "status": "rejected",
          "decision": "已否决：存在 XSS 窃取凭证的安全风险",
          "note": ""
        }
      ]
    }
  ]
}
```

### 字段说明
- `nodes`：树状节点数组，建议 2~3 层（一级模块 → 二级决策点 → 可选三级细节），单个节点标题精炼（15 字以内最佳）。
- `id`：稳定唯一短 ID（如 `n1`、`n1-1`），更新时尽量保持已有 `id` 不变，避免前端折叠态抖动。
- `status`：四选一：
  - `"todo"`：待讨论
  - `"doing"`：当前正在讨论 / 优先项
  - `"done"`：已敲定（打勾 ✅）
  - `"rejected"`：已否决（划掉 ⛔，防止重复踩坑）
- `decision`：一句话拍板结论或否决原因（未敲定时留空或写待选方案简述）。
- `note`：用户批注（用户在右侧写下的想法；AI 更新文件前应先读取原文件，**严禁覆盖用户未处理的 `note`**）。
- `updatedBy`：AI 写入固定为 `"ai"`，并重置 `"userDirty": false`、`"userChanges": []`。

## 2. 协作节奏
1. **开局建图**：大方案讨论开始时，先拆出清晰分支写入 `decision_board.json`，把当前要聊的第一项设为 `"doing"`，并在回复里输出一次 `[决策导图](sidecar://decision-board/board/)` 方便用户点开右侧面板（已打开后不要每轮重复刷链接）。
2. **边聊边打勾**：每当用户拍板一项或否决一个方案，立刻用 `write_file`（`Overwrite: true`）或 `edit_file` 更新 `decision_board.json`，把该项改成 `"done"` / `"rejected"` 并写清 `decision`，同时把下一项标为 `"doing"`。
3. **响应用户右侧操作**：当收到 `[决策导图同步]` 系统提示时，说明用户刚在右侧自己打了勾、改了状态、加了节点或写了批注；优先尊重用户在右侧的改动并直接围绕其重点推进。
