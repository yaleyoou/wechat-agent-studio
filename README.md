<div align="center">

<img src="docs/logo.png" alt="WeChat Agent Studio Logo" width="96" height="96" />

# WeChat Agent Studio

**开箱即用的 macOS 独立微信 AI Agent 桌面工作台**

内置微信引擎扫码登录 · 多 Harness（Codex / Claude Code / AGY）隔离切换 · 三层隔离记忆与聊天风格蒸馏 · 6 套质感皮肤与可交互桌面灵宠 · 持久化定时提醒与后台 Subagent 实时监控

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
- **三层隔离记忆 + 聊天说话风格蒸馏 + 1M 级 Token 水位防退化**：严格拆分**全局人设**（`memory.md`）与**按人隔离的人物专属记忆**（`memories/threads/<id>.json`），内置**聊天风格蒸馏器**（支持 Apple Vision 自动翻页识别桌面微信左右气泡或导入聊天记录，本地脱敏提炼真实口头禅与 Few-Shot 范例），结合 LightMem 睡眠期离线提炼与递进式摘要，彻底解决多好友串味、长聊失忆与 AI 腔。
- **三引擎多 Provider 隔离切换（类 `cc-switch`）**：统一管理 **Codex CLI**、**Claude Code (`cc`)** 与 **Antigravity CLI (`agy`)**，每个 Provider 独立隔离 `Base URL` / `API Key` / `Model` / `Reasoning Effort`，在线拉取 `/v1/models`、一键导入本机配置与 `~/.cc-switch/cc-switch.db`，并支持按角色 / 单会话 / 后台 Subagent 细粒度分流模型。
- **三级 RBAC 进程级硬隔离 + Humanizer 去 AI 味护栏**：按联系人/群聊分配 `Owner（主人）`、`Friend（信任好友）`、`Guest（纯聊天）` 与 `Ignore（忽略）`，结合环境变量清洗、独立沙箱目录、非 Owner 编码规则隔离、防图灵测试诱导拦截与中文去 AI 腔护栏（[persona-guard.ts](./electron/agent/persona-guard.ts)），杜绝越权窥探与暴露模型身份。
- **非阻塞后台 Subagent 实时监控 + 持久化定时与贴心提醒**：
  - 画图、P 图、写代码、深度调研等重活由主聊天秒回安抚后异步派发后台 Subagent（Owner 无超时限制，Friend 支持并发与日配额管控），内置**后台任务实时轨迹抽屉**随时点开查看进度或中止，支持聊天内点名换模型。
  - 支持一句话创建**单次 / 每日 / 每周 / 固定间隔**定时提醒与定时后台任务（`[[SCHEDULE:...]]`），并可自动捕捉聊天中提到的日程提前贴心提醒，休眠唤醒后在宽限期内自动补发。
- **Codex 风格独立设置中心（`⌘,`）、自定义壁纸皮肤 & 可上传/AI 生成桌面灵宠**：
  - **6 套设计师皮肤 + 自定义壁纸与强调色**：内置 `曜石黑`、`云雾白`、`翠微青`、`暖砂拿铁`、`极夜冰蓝`、`星云极光` 6 套深浅皮肤，支持在 `设置 → 外观与皮肤` 上传本地壁纸（可选仅聊天区或全局毛玻璃、模糊度与清晰遮罩滑块）、自由取强调色与 JSON 皮肤导入导出，搭配 `⌘K` 命令面板、`⌘,` 设置中心与 `⌘1`–`⌘6` 快捷键极速流转。
  - **常驻可交互桌面灵宠（支持自定义上传 & AI 一键生成）**：内置 `赛博黑猫`、`糯米团子`、`极光小狐` 三款 SVG 动效桌宠，并支持在 `设置 → 桌面灵宠` 大舞台上传本地透明 PNG/WebP/GIF/SVG（可选待机/开心/打盹三态图与自定义摸头台词）或调用本机生图模型一键 AI 生成自动去背灵宠，具备呼吸浮动、夜间打盹、AI/后台任务光环、微信新消息弹跳气泡与定时提醒/番茄钟摇金铃卡片。
  - **四层防漏消息提醒、Fake-IP 诊断与全链路多模态**：独立毛玻璃悬浮桌面弹窗 + `afplay` 系统提示音 + Dock 未读角标 + 应用内悬浮卡片；内置微信表情 CDN Fake-IP 实时诊断与 Clash `fake-ip-filter` 一键复制；支持拖拽文件/图片直发、`⌘V` 粘贴截图、回到底部新消息浮标、真实文件名附件卡片（**打开 / 访达定位 / 另存为**）、语音转文字、拖拽批量导入表情包、**9 图朋友圈视觉互动**以及多屏/窗口级精准截屏自检。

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
- `[[DELEGATE:任务]]` / `[[DELEGATE(harness=..., model=...):任务]]`：异步派发后台 Subagent（支持实时执行轨迹抽屉查看）。
- `[[SCHEDULE(kind=..., at=..., mode=remind|subagent, title=...):提醒或任务内容]]` / `[[SCHEDULE_CANCEL:任务ID或标题]]`：持久化创建或取消单次/周期定时提醒与自动任务。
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

### 打包安装原生 macOS 应用（固定签名身份）

请等后台任务完成、正常退出应用后再安装。运行中可用 `npm run pack:mac` 暂存新包，但不要直接替换 `app.asar`：旧进程缓存的资源偏移会让后续加载的面板读到错误的脚本。安装脚本检测到应用仍在运行会停止，不会强退。

`pack:mac` 和 `dist:mac` 均在 `afterPack` 中签名并严格验签，默认只接受钥匙串里唯一有效的 `WeChat Agent Studio Local Signer`。使用其他证书时明确指定 `STUDIO_CODESIGN_IDENTITY`（原证书指纹）。缺失、重名、临时签名或与已安装的证书签名身份不符时停止，不自动改信任或换证书。本机签名不等于公开分发所需的公证。

系统开关仍开着却不能截图时，先核对运行中的路径及 `codesign --verify --deep --strict`、`codesign -dr -` 的结果。升级前后的指定要求应兼容，不能只比较名称和 Bundle ID。不要重置隐私数据库。Studio 主进程检查录屏状态并通过 Electron 截取外部窗口，自有窗口用 `capturePage`。只有明确授予全权的主人会话有临时本地截图通道，任务结束自动关闭。未找到目标不会改截全屏或重新申请权限。

```bash
# 打包、验证签名并在应用已退出时安装到 /Applications
npm run install:mac
open "/Applications/WeChat Agent Studio.app"

# 运行核心自动化回归测试
npm test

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
│   ├── main.ts                       # Electron 主进程、IPC、系统托盘、afplay 提示音、macOS 权限检测与文件打开
│   ├── desktop-pet.ts                # 可交互透明置顶桌面灵宠（3 款动效形象、点击穿透、摇铃提醒与番茄钟倒计时）
│   ├── pet-preload.cts               # 桌面灵宠专用最小化 contextBridge 桥接
│   ├── notification-banner.ts        # 独立毛玻璃 macOS 悬浮桌面通知弹窗（跨空间/全屏可见、点击直达会话）
│   ├── preload.cts                   # 主窗口 contextBridge 安全桥接层（含拖拽文件路径解析）
│   ├── agent/
│   │   ├── agent-engine.ts           # 核心调度：防抖、RBAC、Subagent 实时池、原生引用与睡眠期记忆巩固
│   │   ├── scheduled-task-manager.ts # 持久化定时任务与贴心日程提醒调度器（单次/每日/每周/间隔 + 唤醒补发）
│   │   ├── desktop-wechat-scraper.ts # 本机微信窗口自动翻页截图 + Apple Vision 左右气泡 OCR 采集器
│   │   ├── memory-manager.ts         # 全局人设、按人隔离档案、Token 水位追踪与递进摘要持久化
│   │   ├── persona-guard.ts          # 防图灵测试反破功检测、Humanizer 去 AI 腔与出处链接清洗护栏
│   │   ├── sticker-manager.ts        # 表情包自动偷图、内容哈希去重与多模态打标
│   │   ├── moments-engine.ts         # 朋友圈定时巡检、9 图视觉理解、赞评与评论区二次回复
│   │   └── proactive-scheduler.ts    # 静默检测与拟人化主动聊天
│   ├── harness/                      # Codex / Claude Code / AGY 隔离运行器（含真实 Token 解析）与生图工具
│   ├── wechat/                       # 内置 wx Hub 进程自愈管理与 HTTP/SSE/CLI 客户端
│   └── store/                        # 原子持久化配置、外部文件热同步与日志脱敏滚动写入
├── src/
│   ├── App.tsx                       # 主框架、6 套皮肤零闪烁切换、⌘K 全局命令面板与快捷键路由
│   ├── themes.ts                     # 6 套设计师主题皮肤元数据与深浅色语义映射
│   └── components/                   # 对话工作台 / 命令面板 / Subagent 抽屉 / 风格蒸馏 / 定时任务 / 表情库 / 日志
├── shared/types.ts                   # 主进程与渲染进程共享类型定义
├── scripts/                          # 构建时拉取 wx/ffmpeg 二进制与持久化 macOS 本地代码签名脚本
├── tests/studio-core.test.mjs        # 核心存储、调度器、防破功护栏与构建产物自动化回归测试
└── docs/                             # README 图标与脱敏界面预览截图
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
