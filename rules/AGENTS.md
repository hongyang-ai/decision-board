# 决策导图协作规则

当遇到以下任一情况时，启用 `decision-board` 技能并在当前对话目录维护 `<Artifact Directory Path>/decision_board.json`：
1. 用户明确要求使用「决策导图 / 决策清单 / 思维导图打勾」来推进讨论；
2. 当前对话的 `<Artifact Directory Path>/decision_board.json` 已存在（每轮拍板、改方向或否决方案后必须同步更新它）；
3. 面对明显的多模块复杂方案讨论（需要分块逐项拍板），可主动询问或建好初始导图，并在回复中给出一键打开面板链接：`[决策导图](sidecar://decision-board/board/)`。

更新 `decision_board.json` 时的硬规则：
- 保留用户在节点上填写的 `note`（个人批注），不要无故清空；
- 已被标为 `rejected`（已否决）的节点不得在后续讨论中重复提议；
- AI 写入时设置 `"updatedBy": "ai"`、`"userDirty": false`、`"userChanges": []`；
- 绝不向其他对话的 `brain/<other_id>/` 目录写入文件，只写当前对话自己的 `<Artifact Directory Path>/decision_board.json`。
