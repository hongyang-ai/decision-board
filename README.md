# 决策导图（Decision Board）— Antigravity 插件

在 Antigravity 右侧辅助面板常驻可交互的**决策清单 / 思维导图**：
- 大需求、多模块方案讨论时，边聊边逐项打勾（待讨论 / 讨论中 / 已敲定 / 已否决）
- 记录每一项的拍板结论与否决原因，避免后续反复推翻踩坑
- 支持用户在右侧直接打勾、加节点、写批注，下一轮对话自动双向同步给 AI
- 一键导出 Markdown 决策纪要，支持明暗主题自动跟随

---

## 一键让 AI 安装（推荐，无需手敲命令）

直接复制下面这段提示词发给你的 Antigravity AI，AI 会自动拉取仓库并完成全部安装与校验（Mac / Linux / Windows 通用）：

```text
请帮我从 GitHub 安装「决策导图（decision-board）」Antigravity 插件，全程由你直接操作完成，不要让我手动敲命令：

1. 拉取仓库：从 https://github.com/hongyanghe789-ops/decision-board 安装到 `~/.gemini/config/plugins/decision-board/`（如果目录已存在，直接拉取最新代码或覆盖更新；确保 `plugin.json` 直接位于 `~/.gemini/config/plugins/decision-board/plugin.json`）。
2. 环境检查与跨平台兼容：
   - 检查本机是否已安装 Node.js（建议 18+），如果未安装请明确提示我。
   - 如果是 macOS / Linux：确保 `~/.gemini/config/plugins/decision-board/hooks/sync-board.sh` 有可执行权限（+x）。
   - 如果是 Windows：把插件根目录 `hooks.json` 中调用 `./hooks/sync-board.sh` 的命令改为直接调用 `node ./hooks/sync-board.mjs`，确保右侧面板勾选与批注能自动双向同步。
3. 校验并确认生效：
   - 核对关键文件完整（`plugin.json`、`hooks.json`、`rules/AGENTS.md`、`skills/decision-board/SKILL.md`、`sidecars/board/sidecar.json`），如果本机有 `agy` CLI 请顺手跑一次插件校验。
   - 不要手动修改 `~/.gemini/config/config.json`。
   - 完成后给我插件管理页链接 `[决策导图](customization://decision-board)`，并简单告诉我怎么开始使用。
```

### 后续更新提示词

```text
请帮我更新已安装的「决策导图（decision-board）」插件（路径 `~/.gemini/config/plugins/decision-board/`），从 https://github.com/hongyanghe789-ops/decision-board 拉取最新版本并做好权限/跨平台兼容检查。
```

---

## 使用方法

1. 安装完成后，在新一轮对话中输入 `/decision-board`，或直接告诉 AI「把这个方案拆成决策导图我们逐项讨论」。
2. 点开 AI 回复中的「决策导图」入口，右侧面板即展示当前对话专属的决策清单。
3. 你可以随时在右侧勾选、修改状态、填写批注或点击「让 AI 聊这项」，下一轮对话 AI 会自动感知你的改动。

## 环境要求

- Antigravity（支持插件与 Sidecar 面板）
- Node.js 18+（无任何第三方 npm 依赖，无需 `npm install`）
