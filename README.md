# 决策导图（Decision Board）— Antigravity 侧栏协作插件

> **一句话介绍**：在 Antigravity 对话右侧常驻一块「可交互的决策清单面板」——和 AI 聊大需求、评架构、定产品方案时，**左边推进讨论、右边实时拆解打勾、沉淀拍板结论与否决原因，批注自动双向同步给 AI**。

---

## 这个工具是干嘛的？解决什么痛点？

平时用 AI 讨论复杂需求、写 PRD 或定技术方案时，长对话很容易遇到 4 个头疼问题：

1. **聊着聊着就散了**：几十轮对话滚过去，搞不清已经定了哪些、还有几块没聊。
2. **结论埋在聊天记录里**：每次都要往上翻半天，会后还得手工整理纪要。
3. **AI 容易反复重提被否决的方案**：明明前面排除了方案 B，隔了几轮 AI 又拿出来建议一遍。
4. **改想法要反复打字解释**：想单独挑某一个小点补充约束，要在聊天框里写一大段上下文。

**决策导图（Decision Board）** 就是为解决这些问题做的：它为每个 Antigravity 对话绑定一份专属的可视化决策清单，把「线性的长对话」变成「结构化、可勾选、有状态、能双向同步」的方案工作台。

---

## 实机界面预览

### 1. 方案总览与模块进度
按模块拆解议题，顶部实时汇总 **全部决策 / 待确认 / 已敲定 / 已否决** 数量与完成进度条，随时掌控全局，支持一键**复制 Markdown 纪要**。

<img src="./assets/screenshots/01-overview.png" alt="方案总览与模块进度" width="520" />

### 2. 单项展开：记录结论、写批注、双向同步给 AI
点击任意事项即可切换四态（待讨论 / 讨论中 / 已敲定 / 已否决）、编辑拍板结论、填写个人批注，或直接点 **「让 AI 聊这项」** 把焦点拉回左侧对话；在右侧做的任何勾选和批注都会亮起 **「待 AI 同步」**，下一轮发消息时自动注入给 AI，无需重复复述。

<img src="./assets/screenshots/02-detail-sync.png" alt="单项展开与双向同步" width="520" />

### 3. 已否决留痕：防止 AI 反复重提踩坑
筛选「已否决」即可查看所有被排除的方案及**否决原因**。插件规则会强制约束 AI 不得在后续讨论中重复提议已否决项，少走回头路。

<img src="./assets/screenshots/03-rejected-guard.png" alt="已否决留痕防踩坑" width="520" />

### 4. 深色模式自动跟随
界面配色自动感知 Antigravity 明暗主题，切换深色模式同样清晰舒适。

<img src="./assets/screenshots/04-dark-mode.png" alt="深色模式自动适配" width="520" />

---

## 核心特性

- **对话级独立隔离**：每个对话自动维护独立的 `decision_board.json`，互不串扰。
- **边聊边打勾**：你和 AI 都能更新清单——拍板一项自动打勾，否决一项自动划掉留痕。
- **右侧操作自动回传 AI**：通过 `PreInvocation` Hook，你在右侧面板的勾选、改状态、增删节点和个人批注，下轮对话自动同步给 AI。
- **一键导出纪要**：点右上角「复制 MD」，直接生成结构化 Markdown 决策清单，粘贴进飞书 / 钉钉 / Notion 文档即可归档。
- **零外部依赖**：纯原生 Node.js + HTML/CSS/JS，无需 `npm install`。

---

## 一键让 AI 安装（推荐，无需手敲命令）

直接复制下面这段提示词发给你的 Antigravity AI，AI 会自动从 GitHub 拉取并完成安装与校验（macOS / Linux / Windows 通用）：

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

### 后续升级更新提示词

```text
请帮我更新已安装的「决策导图（decision-board）」插件（路径 `~/.gemini/config/plugins/decision-board/`），从 https://github.com/hongyanghe789-ops/decision-board 拉取最新版本并做好权限/跨平台兼容检查。
```

---

## 3 步快速上手

1. **发起拆解**：在新对话里输入 `/decision-board`，把你的需求、想法或背景资料发给 AI，让它拆成模块和决策项。
2. **边聊边勾**：点开 AI 给出的「决策导图」入口，右侧常驻展示清单；讨论过程中直接在右侧打勾、写批注，或点某一项的 **「让 AI 聊这项」** 聚焦深入。
3. **沉淀归档**：全部拍板后点右上角 **「复制 MD」**，一键带走完整决策结论和否决记录。

## 环境要求

- Antigravity（支持插件与 Sidecar 辅助面板）
- Node.js 18+（无任何第三方依赖，无需 `npm install`）
