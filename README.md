<div align="center">

<img src="docs/logo.png" alt="WeChat Agent Studio Logo" width="96" height="96" />

# WeChat Agent Studio

**开箱即用的 macOS 独立微信 AI Agent 桌面工作台**

内置微信引擎扫码登录 · 多 Harness（Codex / Claude Code / AGY）隔离切换 · 三层隔离记忆与 1M 上下文水位管理 · 三级 RBAC 硬隔离 · 非阻塞后台 Subagent

<p>
  <strong>简体中文</strong> · <a href="./README.en.md">English</a>
</p>

<p>
  <img src="https://img.shields.io/badge/Platform-macOS%20Apple%20Silicon-000000?style=flat-square&logo=apple&logoColor=white" alt="macOS" />
  <img src="https://img.shields.io/badge/Electron-35-47848F?style=flat-square&logo=electron&logoColor=white" alt="Electron" />
  <img src="https://img.shields.io/badge/React-19%20%2B%20TypeScript-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="React + TypeScript" />
  <img src="https://img.shields.io/badge/Harnesses-Codex%20%7C%20Claude%20Code%20%7C%20AGY-6366F1?style=flat-square&logo=openai&logoColor=white" alt="Harnesses" />
  <img src="https://img.shields.io/badge/WeChat%20Engine-wx%20v4.18.0-07C160?style=flat-square&logo=wechat&logoColor=white" alt="WeChat Engine" />
  <a href="./LICENSE"><img src="https://img.shields.io/badge/License-MIT-10B981?style=flat-square" alt="MIT License" /></a>
</p>

<p>
  <a href="#-核心特性">核心特性</a> ·
  <a href="#-界面预览">界面预览</a> ·
  <a href="#-三层记忆与防-context-rot-引擎">三层记忆系统</a> ·
  <a href="#-系统架构">系统架构</a> ·
  <a href="#-三级-rbac-硬隔离">权限隔离</a> ·
  <a href="#-非阻塞后台-subagent-与模型路由">后台 Subagent</a> ·
  <a href="#-快速开始">快速开始</a>
</p>

<br />

<img src="docs/screenshots/hero-chat-dark.png" alt="WeChat Agent Studio 对话工作台（暗色模式）" width="100%" />

</div>

---

## ✨ 核心特性

传统微信机器人通常依赖散落的终端脚本、第三方微信壳进程或单一模型 API，既难管理又容易串台泄密与长聊失忆。**WeChat Agent Studio** 将微信接入、三层记忆引擎、多模型网关切换与拟人化多模态能力整合进一个 Linear / Codex 风格的原生 macOS 桌面工作台：

- **100% 独立运行，零外部微信软件依赖**：构建时自动拉取并校验 MIT 开源微信引擎 `wx` 与 `ffmpeg` / `ffprobe` 打包进 `.app`，应用内扫码登录（自动恢复 409 冲突）、重启免扫码续连，也支持挂载外部 Hub。
- **三层隔离记忆 + 1M 级 Token 水位防退化**：严格拆分**全局人设**（`memory.md`）与**按人隔离的人物专属记忆**（`memories/threads/<id>.json`），借鉴 LightMem 睡眠期离线提炼、Chroma《Context Rot》Token 水位控制与递进式摘要，彻底解决多好友串味、长聊失忆与人设漂移。
- **三引擎多 Provider 隔离切换（类 `cc-switch`）**：统一管理 **Codex CLI**、**Claude Code (`cc`)** 与 **Antigravity CLI (`agy`)**，每个 Provider 独立隔离 `Base URL` / `API Key` / `Model` / `Reasoning Effort`，在线拉取 `/v1/models`、一键导入本机配置与 `~/.cc-switch/cc-switch.db`，并支持按角色 / 单会话 / 后台 Subagent 细粒度分流模型。
- **三级 RBAC 进程级硬隔离 + 去 AI 味护栏**：按联系人/群聊分配 `Owner（主人）`、`Friend（信任好友）`、`Guest（纯聊天）` 与 `Ignore（忽略）`，结合环境变量清洗、独立沙箱目录、非 Owner 编码规则隔离与代码级反破功护栏（[persona-guard.ts](./electron/agent/persona-guard.ts)），杜绝越权窥探与暴露模型身份。
- **非阻塞后台 Subagent + 聊天点名换模型**：画图、P 图、写代码、查论文等重活由主聊天秒回安抚后异步派发后台 Subagent，期间闲聊完全不阻塞；支持默认 Subagent 配置与聊天内动态点名跨引擎/模型派生。
- **全链路多模态 & 原生 macOS 桌面体验**：
  - **四层防漏消息提醒**：独立毛玻璃悬浮桌面弹窗（绕过未签名 macOS 通知中心静默吞消息，不抢焦点、全屏可见、点击直达会话）+ `afplay` 系统提示音 + Dock 未读角标与图标跳动 + 应用内悬浮消息卡片，支持一键测试。
  - **可交互文件与媒体卡片**：聊天文件/视频自动拉取真实文件名与体积（`PDF / DOCX / ZIP / MP4`），支持一键**打开 / 访达定位 / 另存为**；支持外链卡片直开、内联图片/表情大图灯箱、语音转文字、`⌘V` 粘贴截图直发、表情包自动偷图哈希去重与视觉打标。
  - **活人感节奏与朋友圈互动**：连发防抖合并、`[[NO_REPLY]]` 自然留白、`|||` 多气泡节奏、原生微信引用回复、主动找人冒泡、支持 **9 图多图理解** 的朋友圈赞评与评论区二次回复、重启未回复消息自动补漏。

---

## 🖼️ 界面预览

<table>
  <tr>
    <td align="center" width="50%">
      <img src="docs/screenshots/memory-people.png" alt="人物专属记忆与 160K 上下文水位监控" />
      <br />
      <sub><strong>人物专属记忆 & 实时上下文水位</strong> — 按人严格隔离、睡眠期自动提炼事实、递进式前情摘要与 1M 级 Token 水位条</sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/screenshots/chat-light.png" alt="对话工作台（浅色模式与文件卡片）" />
      <br />
      <sub><strong>浅色模式 & 交互式文件卡片</strong> — 深浅主题一键切换，支持 PDF/文件卡片打开与访达定位、原生引用与背景任务状态</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="50%">
      <img src="docs/screenshots/harness-providers.png" alt="多 Harness 与 Provider 管理" />
      <br />
      <sub><strong>多 Harness 与 Provider 隔离切换</strong> — Codex / Claude Code / AGY 同屏管理、在线拉取模型与连通性测速</sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/screenshots/automation-subagent.png" alt="按角色分流模型与默认后台 Subagent 配置" />
      <br />
      <sub><strong>按角色分流 & Subagent 默认引擎</strong> — 统一在 Harness 面板细粒度配置 Owner / Friend / Guest 与后台 Subagent 模型</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="50%">
      <img src="docs/screenshots/memory-persona.png" alt="全局人设记忆编辑器" />
      <br />
      <sub><strong>全局人设（memory.md）</strong> — 专注自身人设、口头禅与真人 Few-Shot 范例，支持分栏 Markdown 预览与热同步</sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/screenshots/sticker-gallery.png" alt="表情包图库" />
      <br />
      <sub><strong>表情包图库</strong> — 自动偷图、内容哈希防重复、多模态识图打标、编辑含义标签与一键发送</sub>
    </td>
  </tr>
  <tr>
    <td align="center" colspan="2">
      <img src="docs/screenshots/wechat-qr-modal.png" alt="微信连接与扫码登录弹窗" width="68%" />
      <br />
      <sub><strong>内置独立引擎与扫码登录</strong> — 应用内直接拉起微信登录二维码，支持多账号切换、改名与重启免扫码续连</sub>
    </td>
  </tr>
</table>

---

## 🧠 三层记忆与防 Context Rot 引擎

参考 Chroma《Context Rot》、Microsoft Research《AC3》、LightMem（ICLR）与 Claude Code 上下文工程实践，将**“记长期记忆”**与**“压缩/轮换会话”**彻底解耦：

1. **第 1 层 · 全局人设（`memory.md`）**：仅存放“你是谁、近期生活状态、口头禅、真人 Few-Shot 聊天范例”，跨会话共享且精简稳定。
2. **第 2 层 · 按人隔离的专属档案（`memories/threads/<threadId>.json`）**：每位联系人/群聊独立建档，仅注入对应聊天、主动冒泡与朋友圈互动，绝不串台：
   - **手动固定备注**：记录生日、喜好、饮食雷区与关系定位，AI 永远不会覆盖。
   - **睡眠期自动沉淀事实**：聊满 3 轮且静默 20 分钟后，后台异步提炼/更新长期细节，**完全不重置当前会话，保住 Prompt Cache**。
3. **第 3 层 · 真实 Token 水位驱动的递进式压缩**：
   - 直接解析 Codex / Claude / AGY 返回的真实 `input_tokens` 与缓存命中数，实时展示进度条。
   - 默认压缩水位针对 **1M 上下文模型**优化为 **`160K tokens`**（稳压 200K 计费/延迟拐点，约合微信纯聊 2000+ 轮；UI 支持 `16K～900K` 任意调节与 `64K / 160K / 300K / 600K` 一键预设），闲置兜底 **14 天**、轮数兜底 **500 轮**。
   - 触达水位后自动执行**递进式前情摘要（Recursive Summarization）**并开启全新清爽会话（携带人物档案 + 递进摘要 + 最近 20 条原话），永不爆上下文也不失忆。

---

## 🏗️ 系统架构

```mermaid
flowchart LR
  WeChat["微信生态<br/>私聊 / 群聊 / 朋友圈"] <--> Hub["内置 wx Hub 引擎<br/>127.0.0.1:16174 (SSE + HTTP)"]
  Hub <--> Main["Electron 主进程<br/>AgentEngine + 悬浮通知 + 文件缓存"]

  subgraph Core["AgentEngine 核心模块"]
    RBAC["三级 RBAC 硬隔离<br/>Owner / Friend / Guest"]
    Guard["去 AI 味护栏<br/>persona-guard + 编码隔离"]
    Mem["三层记忆引擎<br/>全局人设 / 专属档案 / Token 水位"]
    Sub["非阻塞 Subagent 池<br/>[[DELEGATE]] + 模型路由"]
    Media["多模态流水线<br/>偷图去重 / GPT Image / 9图朋友圈"]
  end

  Main --- Core
  Core --> Harness["多 Harness 隔离运行层<br/>实测 input/cached tokens"]

  subgraph CLIs["独立 CLI Harness"]
    Codex["Codex CLI<br/>隔离 CODEX_HOME"]
    Claude["Claude Code<br/>隔离 Anthropic Env"]
    AGY["Antigravity CLI<br/>Google OAuth"]
  end

  Harness --> CLIs
  Main <--> UI["React 19 + Tailwind 工作台<br/>悬浮弹窗 · afplay 提示音 · Dock 角标"]
```

---

## 🔐 三级 RBAC 硬隔离

除默认忽略陌生人外，所有白名单会话按角色实施**进程级与代码级硬隔离**（不仅依赖提示词）：

| 权限能力 | 主人 (`Owner`) | 信任好友 (`Friend`) | 纯聊天 (`Guest`) |
| --- | --- | --- | --- |
| 适用场景 | 自己的主/小号、`filehelper` | 信任熟人、搭档 | 普通好友、白名单群聊 |
| 查他人聊天 / 跨会话代发 | 允许（注入受控 `wx` 凭证） | 禁止（OS 级清洗 `wx` 变量） | 禁止 |
| 读写全局 `memory.md` | 允许（自然聊天或 `/remember`） | 禁止（代码层拦截） | 禁止 |
| 联网 / 代码 / 生图 / Subagent | 允许（全工作区） | 允许（独立线程子目录） | 禁止（只读无网沙箱） |
| 人物专属记忆 | 仅注入本会话档案 | 仅注入本会话档案（严防串台） | 仅注入本会话档案 |

- **出站媒体路径围栏**：`Friend` 生成或回传的 `[[IMAGE:...]]` / `[[FILE:...]]` 强制校验必须位于其专属目录 `workspace/threads/<threadId>/` 内，禁止跨人串图或访问 `.env` / `.token` / `auth.json`。
- **编码污染隔离**：非 `Owner` 会话自动屏蔽 `~/.codex/AGENTS.md` 与用户级编码提示词，防止模型把写代码规则带进微信日常闲聊。

---

## 🤖 非阻塞后台 Subagent 与模型路由

当好友或主人提出耗时任务（画图/P图、写脚本、文献检索、长聊天整理）时：

1. **主聊天秒回安抚**：主会话在几秒内给出真人口吻回应（如“行 稍等我一会儿 弄完发你”），同时输出隐形派发指令 `[[DELEGATE:...]]`。
2. **后台异步执行不卡聊天**：引擎在主会话串行队列之外派生独立 Subagent（并发上限：单会话 `2` 个、全局 `4` 个，严格继承发送者 RBAC 隔离），期间主聊天可继续正常闲聊。
3. **灵活指定引擎与模型**：
   - 可在 **「模型与 Harness → 角色与 Subagent 分流」** 预设不同角色与默认 Subagent 的引擎、Provider、模型和推理强度。
   - 聊天时直接点名即可跨引擎动态派生（例如“用 6.3 astra 帮我查一下”“用 claude 帮我润色”“用 gemini neon high 调研一下”），自动模糊匹配本机已配置 Provider 与模型。
   - **路由优先级**：`聊天显式指定 > 软件默认 Subagent > 单会话覆盖 > 角色分流覆盖 > 全局默认引擎`。

---

## 💬 内置指令与控制协议速查

### 主人聊天快捷指令（仅 `Owner` 生效）

- **自然语言改记忆**：直接发“帮我记一下，……”“把记忆里关于……那条改成/删掉”，AI 自动更新 `memory.md` 并同步所有会话。
- `/remember <内容>`：零模型耗时，立即追加一条带日期的全局备忘。
- `/memory`：查看当前全局 `memory.md` 摘要。
- `/reset`：清空当前会话的短期上下文（保留全局人设与人物专属记忆）。

### 引擎隐形控制协议（发送前自动执行并剥离）

- `|||`：将回复拆分为多条自然节奏的微信气泡。
- `[[NO_REPLY]]`：遇到“嗯嗯”“等下”等过渡句时自主保持沉默。
- `[[QUOTE:m12]]` / `[[QUOTE:m12|原句片段]]`：按会话短编号发起原生微信引用（支持部分原文引用，失败自动降级普通发送）。
- `[[DELEGATE:任务]]` / `[[DELEGATE(harness=..., model=...):任务]]`：异步派发后台 Subagent。
- `[[IMAGE:<路径>]]` / `[[FILE:<路径>]]` / `[[STICKER:<stickerId>]]`：回传生成的图片、文件或表情库表情包。

---

## 🚀 快速开始

### 环境要求

- **操作系统**：macOS（Apple Silicon `arm64`）
- **运行环境**：Node.js `20+`（含 `npm`）、Python 3（用于可选 GPT Image 生图脚本）
- **CLI Harness**（至少安装其一）：
  - [Codex CLI](https://github.com/openai/codex) (`codex`)
  - [Claude Code](https://docs.anthropic.com/en/docs/claude-code) (`claude`)
  - Antigravity CLI (`agy`)

### 开发模式运行

```bash
git clone https://github.com/yaleyoou/wechat-agent-studio.git
cd wechat-agent-studio
npm install
npm run typecheck
npm start
```

> 首次执行 `npm start` 或 `npm run pack:mac` 时，`scripts/ensure-wx-binary.mjs` 会自动拉取并校验 MIT 许可的 `wx` / `ffmpeg` / `ffprobe` 二进制文件到 `resources/bin/`。

### 打包安装原生 macOS 应用

```bash
# 构建 .app 包、安装到 /Applications 并进行本地 ad-hoc 签名
npm run pack:mac
ditto "release/mac-arm64/WeChat Agent Studio.app" "/Applications/WeChat Agent Studio.app"
codesign --force --deep --sign - "/Applications/WeChat Agent Studio.app"
open "/Applications/WeChat Agent Studio.app"

# 或打包可分发的 .dmg 安装镜像
npm run dist:mac
```

### 数据与日志路径

所有运行数据、Token、Provider 密钥、人物专属档案与日志均以 `0600` / `0700` 权限保存在本机，**绝不上传任何第三方服务器**：

- 运行数据目录：`~/Library/Application Support/wechat-agent-studio/`
- 全局人设记忆：`~/Library/Application Support/wechat-agent-studio/memory.md`
- 人物专属档案：`~/Library/Application Support/wechat-agent-studio/memories/threads/<threadId>.json`
- 脱敏滚动日志：`~/Library/Application Support/wechat-agent-studio/logs/studio-YYYY-MM-DD.jsonl`（保留 14 天）

---

## 📁 项目结构

```text
wechat-agent-studio/
├── electron/
│   ├── main.ts                    # Electron 主进程、IPC、系统托盘、afplay 提示音、Dock 角标与文件打开
│   ├── notification-banner.ts     # 独立毛玻璃 macOS 悬浮桌面通知弹窗（跨空间/全屏可见、点击直达会话）
│   ├── preload.cts                # contextBridge 安全桥接层
│   ├── agent/
│   │   ├── agent-engine.ts        # 核心调度：防抖、RBAC、Subagent 池、原生引用与睡眠期记忆巩固
│   │   ├── memory-manager.ts      # 全局人设、按人隔离档案、Token 水位追踪与递进摘要持久化
│   │   ├── persona-guard.ts       # 去 AI 味反破功检测、出处链接清洗与自然口语化护栏
│   │   ├── sticker-manager.ts     # 表情包自动偷图、内容哈希去重与多模态打标
│   │   ├── moments-engine.ts      # 朋友圈定时巡检、9 图视觉理解、赞评与评论区二次回复
│   │   └── proactive-scheduler.ts # 静默检测与拟人化主动聊天
│   ├── harness/                   # Codex / Claude Code / AGY 隔离运行器（含真实 Token 解析）与生图工具
│   ├── wechat/                    # 内置 wx Hub 进程管理与 HTTP/SSE/CLI 客户端
│   └── store/                     # 原子持久化配置与日志脱敏滚动写入
├── src/
│   ├── App.tsx                    # 主框架、主题切换、应用内新消息卡片与日志未读状态管理
│   └── components/                # 对话工作台（含文件卡片） / Harness 管理 / 三层记忆 / 自动化 / 表情库 / 日志 / 扫码弹窗
├── shared/types.ts                # 主进程与渲染进程共享类型定义
├── scripts/ensure-wx-binary.mjs   # 构建时自动拉取并校验 wx/ffmpeg/ffprobe
└── docs/                          # README 图标与脱敏界面预览截图
```

---

## ⚠️ 安全与免责声明

- 本项目仅供个人学习、桌面效率提升与本地 AI Agent 技术研究使用，请严格遵守相关平台服务条款与法律法规。
- 请勿开启「允许全部私聊自动回复」用于陌生人群发或商业营销；建议仅将信任联系人加入白名单并合理分配 `Owner` / `Friend` / `Guest` 权限。
- 仓库内所有截图均为脱敏演示数据；导出诊断包与每日日志均已内置 API Key / Bearer Token 自动脱敏逻辑。

---

## 🙏 致谢与开源协议

- 微信底层协议引擎来自开源项目 [thisnick/agent-wechat](https://github.com/thisnick/agent-wechat)（MIT License），详见 [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md)。
- 多 Harness / Provider 隔离管理交互致敬 [farion1231/cc-switch](https://github.com/farion1231/cc-switch)。
- 本项目基于 [MIT License](./LICENSE) 开源。
