<div align="center">

<img src="docs/logo.png" alt="WeChat Agent Studio Logo" width="96" height="96" />

# WeChat Agent Studio

**开箱即用的 macOS 独立微信 AI Agent 桌面工作台**

内置微信引擎扫码登录 · 多 Harness（Codex / Claude Code / AGY）隔离切换 · 三级 RBAC 硬隔离 · 非阻塞后台 Subagent · 原生引用与真人聊天节奏

<p>
  <strong>简体中文</strong> · <a href="./README.en.md">English</a>
</p>

<p>
  <img src="https://img.shields.io/badge/Platform-macOS%20Apple%20Silicon-000000?style=flat-square&logo=apple&logoColor=white" alt="macOS" />
  <img src="https://img.shields.io/badge/Electron-35-47848F?style=flat-square&logo=electron&logoColor=white" alt="Electron" />
  <img src="https://img.shields.io/badge/React-19%20%2B%20TypeScript-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="React + TypeScript" />
  <img src="https://img.shields.io/badge/Harnesses-Codex%20%7C%20Claude%20Code%20%7C%20AGY-6366F1?style=flat-square" alt="Harnesses" />
  <img src="https://img.shields.io/badge/WeChat%20Engine-wx%20v4.18.0-07C160?style=flat-square&logo=wechat&logoColor=white" alt="WeChat Engine" />
  <a href="./LICENSE"><img src="https://img.shields.io/badge/License-MIT-10B981?style=flat-square" alt="MIT License" /></a>
</p>

<p>
  <a href="#-核心特性">核心特性</a> ·
  <a href="#-界面预览">界面预览</a> ·
  <a href="#-系统架构">系统架构</a> ·
  <a href="#-三级-rbac-硬隔离">权限隔离</a> ·
  <a href="#-非阻塞后台-subagent">后台 Subagent</a> ·
  <a href="#-快速开始">快速开始</a>
</p>

<br />

<img src="docs/screenshots/hero-chat-dark.png" alt="WeChat Agent Studio 对话工作台（暗色模式）" width="100%" />

</div>

---

## ✨ 为什么选择 WeChat Agent Studio？

传统微信机器人通常依赖散落的终端脚本、第三方桌面壳进程或单一模型 API，既难管理又容易越权泄密。**WeChat Agent Studio** 将微信接入、Agent 编排、多模型网关切换与拟人化多模态能力整合进一个 Codex 风格的原生 macOS 桌面工作台：

- **100% 独立运行，零外部微信软件依赖**：构建时自动下载并校验 MIT 开源微信引擎 `wx` 与 `ffmpeg` / `ffprobe` 打包进 `.app`，应用内直接扫码登录、重启自动免扫码恢复在线，同时也支持无缝挂载本机已有 Hub。
- **三引擎多 Provider 隔离切换（类 `cc-switch`）**：统一管理 **Codex CLI**、**Claude Code (`cc`)** 与 **Antigravity CLI (`agy`)**，每个 Provider 拥有独立 `Base URL` / `API Key` / `Model` / `Reasoning Effort`，在线拉取 `/v1/models`、一键导入本机配置与 `~/.cc-switch/cc-switch.db`，绝不污染全局 CLI 配置。
- **三级 RBAC 进程级硬隔离**：按联系人/群聊精确分配 `Owner（主人）`、`Friend（信任好友）`、`Guest（纯聊天）` 与 `Ignore（忽略）`，结合环境变量清洗、独立沙箱目录与代码级出站校验，杜绝好友通过套话或 Prompt Injection 窥探他人隐私。
- **非阻塞后台 Subagent + 聊天点名换模型**：画图、写代码、查论文等重任务由主聊天先自然回一句“稍等弄完发你”，再异步派发后台 Subagent 执行，**期间日常闲聊完全不卡顿**；支持软件内配置默认 Subagent 模型，也支持聊天中直接点名切换模型或跨引擎派生。
- **活人感聊天节奏 + 微信原生能力**：全局 `memory.md` 热更新、Owner 自然语言读写改删记忆、6 秒连发防抖合并、过期回复抑制、`[[NO_REPLY]]` 自然留白、`|||` 多气泡节奏、**原生微信引用回复**（AI 自动引用 + 桌面端悬停手动引用）、主动找人冒泡与朋友圈看图点赞评论。
- **全链路多模态 & 桌面级体验**：消息内联图片/表情大图预览、语音一键转文字、`⌘V` 粘贴截图直发、表情包自动偷图 + 哈希去重 + 视觉打标、`gpt-image-2.6-sunburst` 文生图与 P 图、macOS 菜单栏托盘、系统新消息通知、分页加载与 `⌘F` 会话内搜索、按天脱敏滚动日志。

---

## 🖼️ 界面预览

<table>
  <tr>
    <td align="center" width="50%">
      <img src="docs/screenshots/chat-light.png" alt="对话工作台（浅色模式与手动引用）" />
      <br />
      <sub><strong>浅色模式 & 原生手动引用</strong> — 深浅主题一键切换，悬停任意消息点击「引用」即可原生引用回复</sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/screenshots/harness-providers.png" alt="多 Harness 与 Provider 管理" />
      <br />
      <sub><strong>多 Harness 与 Provider 隔离切换</strong> — Codex / Claude Code / AGY 同屏管理、在线拉取模型与测速</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="50%">
      <img src="docs/screenshots/automation-subagent.png" alt="按角色分流模型与默认后台 Subagent 配置" />
      <br />
      <sub><strong>按角色分流模型 & 默认 Subagent 配置</strong> — 细粒度指定 Owner/Friend/Guest 与后台 Subagent 默认引擎</sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/screenshots/memory-persona.png" alt="全局记忆与人设编辑器" />
      <br />
      <sub><strong>全局记忆与人设（memory.md）</strong> — 分栏 Markdown 预览，保存即热同步到所有联系人会话</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="50%">
      <img src="docs/screenshots/sticker-gallery.png" alt="表情包图库" />
      <br />
      <sub><strong>表情包图库</strong> — 自动偷图、内容哈希防重复、多模态识图打标、编辑标签与一键发送</sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/screenshots/wechat-qr-modal.png" alt="微信连接与扫码登录弹窗" />
      <br />
      <sub><strong>内置独立引擎与扫码登录</strong> — 应用内直接拉起微信登录二维码，支持多账号切换与改名</sub>
    </td>
  </tr>
</table>

---

## 🏗️ 系统架构

```mermaid
flowchart LR
  WeChat["微信生态<br/>私聊 / 群聊 / 朋友圈"] <--> Hub["内置 wx Hub 引擎<br/>127.0.0.1:16174 (SSE + HTTP)"]
  Hub <--> Main["Electron 主进程<br/>AgentEngine 自主调度引擎"]

  subgraph Core["AgentEngine 核心模块"]
    RBAC["三级 RBAC 硬隔离<br/>Owner / Friend / Guest"]
    Sub["非阻塞 Subagent 池<br/>[[DELEGATE]] + 模型路由"]
    Mem["全局记忆 & 会话上下文<br/>memory.md + sessions.json"]
    Media["多模态流水线<br/>偷图去重 / GPT Image / 朋友圈"]
  end

  Main --- Core
  Core --> Harness["多 Harness 隔离运行层"]

  subgraph CLIs["独立 CLI Harness"]
    Codex["Codex CLI<br/>隔离 CODEX_HOME"]
    Claude["Claude Code<br/>隔离 Anthropic Env"]
    AGY["Antigravity CLI<br/>Google OAuth"]
  end

  Harness --> CLIs
  Main <--> UI["React 19 + Tailwind 工作台<br/>菜单栏托盘 · 桌面通知 · 脱敏日志"]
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

- **出站媒体路径围栏**：`Friend` 生成或回传的 `[[IMAGE:...]]` / `[[FILE:...]]` 强制校验必须位于其专属目录 `workspace/threads/<threadId>/` 内，禁止跨人串图或访问 `.env` / `.token` / `auth.json`。
- **代码级指令校验**：非 `Owner` 即使通过 Prompt Injection 诱导模型输出 `[[REMEMBER:...]]`、`[[MEMORY_PATCH]]` 或 `/remember`，也会被引擎层静默拦截剥离并记录安全告警。

---

## 🤖 非阻塞后台 Subagent 与模型路由

当好友或主人提出耗时任务（画图/P图、写脚本、文献检索、长聊天整理）时：

1. **主聊天秒回安抚**：主会话在几秒内给出自然回应（如“行 稍等我一会儿 弄完发你”），同时输出隐形派发指令 `[[DELEGATE:...]]`。
2. **后台异步执行不卡聊天**：引擎在主会话串行队列之外派生独立 Subagent（并发上限：单会话 `2` 个、全局 `4` 个，严格继承发送者 RBAC 隔离），期间主聊天可继续正常闲聊。
3. **灵活指定引擎与模型**：
   - 可在 **「自动化与朋友圈 → 后台 Subagent 默认配置」** 预设默认引擎与模型（例如 `codex / gpt-6.2-sol`）。
   - 聊天时直接点名即可跨引擎动态派生（例如“用 6.3 astra 帮我查一下”“用 claude 帮我润色”“用 gemini neon high 调研一下”），自动模糊匹配本机已配置 Provider 与模型。
   - **路由优先级**：`聊天显式指定 > 软件默认 Subagent > 单会话覆盖 > 角色分流覆盖 > 全局默认引擎`。
4. **慢响应自动先打招呼（兜底）**：若主对话未主动派发 Subagent、但实质性任务思考超过阈值（默认 `18s`，可调或设 `0` 关闭），系统会自动发送一句自然过渡消息避免冷场。

---

## 💬 内置指令与控制协议速查

### 主人聊天快捷指令（仅 `Owner` 生效）

- **自然语言改记忆**：直接发“帮我记一下，……”“把记忆里关于……那条改成/删掉”，AI 自动更新 `memory.md` 并同步所有会话。
- `/remember <内容>`：零模型耗时，立即追加一条带日期的全局备忘。
- `/memory`：查看当前全局 `memory.md` 摘要。
- `/reset`：清空当前会话的短期上下文（保留全局 `memory.md`）。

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
# 构建 .app 包并安装到 /Applications
npm run pack:mac
ditto "release/mac-arm64/WeChat Agent Studio.app" "/Applications/WeChat Agent Studio.app"
open "/Applications/WeChat Agent Studio.app"

# 或打包可分发的 .dmg 安装镜像
npm run dist:mac
```

### 数据与日志路径

所有运行数据、Token、Provider 密钥与日志均以 `0600` / `0700` 权限保存在本机，**绝不上传任何第三方服务器**：

- 运行数据目录：`~/Library/Application Support/wechat-agent-studio/`
- 全局记忆文件：`~/Library/Application Support/wechat-agent-studio/memory.md`
- 脱敏滚动日志：`~/Library/Application Support/wechat-agent-studio/logs/studio-YYYY-MM-DD.jsonl`（保留 14 天）

---

## 📁 项目结构

```text
wechat-agent-studio/
├── electron/
│   ├── main.ts                    # Electron 主进程、IPC、系统托盘与原生通知
│   ├── preload.cts                # contextBridge 安全桥接层
│   ├── agent/
│   │   ├── agent-engine.ts        # 核心调度：防抖、RBAC、Subagent 池、原生引用与记忆指令
│   │   ├── memory-manager.ts      # memory.md 热加载、按会话上下文与补丁写入
│   │   ├── sticker-manager.ts     # 表情包自动偷图、MD5/SHA-256 去重与视觉打标
│   │   ├── moments-engine.ts      # 朋友圈定时巡检、看图与自然赞评
│   │   └── proactive-scheduler.ts # 静默检测与拟人化主动聊天
│   ├── harness/                   # Codex / Claude Code / AGY 隔离运行器、模型发现与生图工具
│   ├── wechat/                    # 内置 wx Hub 进程管理与 HTTP/SSE/CLI 客户端
│   └── store/                     # 原子持久化配置与日志脱敏滚动写入
├── src/
│   ├── App.tsx                    # 主框架、主题切换与状态同步
│   └── components/                # 对话工作台 / Harness 管理 / 记忆 / 自动化 / 表情库 / 日志 / 扫码弹窗
├── shared/types.ts                # 主进程与渲染进程共享类型定义
├── scripts/ensure-wx-binary.mjs   # 构建时自动拉取并校验 wx/ffmpeg/ffprobe
└── docs/                          # README 图标与界面预览截图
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
