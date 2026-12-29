<div align="center">

<img src="docs/logo.png" alt="WeChat Agent Studio Logo" width="96" height="96" />

# WeChat Agent Studio

**A Standalone macOS Desktop Workbench for Autonomous WeChat AI Agents**

Built-in WeChat QR Engine · Multi-Harness (Codex / Claude Code / AGY) · 3-Tier RBAC Hard Isolation · Non-Blocking Subagents · Native Quote Replies

<p>
  <a href="./README.md">简体中文</a> · <strong>English</strong>
</p>

<p>
  <img src="https://img.shields.io/badge/Platform-macOS%20Apple%20Silicon-000000?style=flat-square&logo=apple&logoColor=white" alt="macOS" />
  <img src="https://img.shields.io/badge/Electron-35-47848F?style=flat-square&logo=electron&logoColor=white" alt="Electron" />
  <img src="https://img.shields.io/badge/React-19%20%2B%20TypeScript-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="React + TypeScript" />
  <img src="https://img.shields.io/badge/Harnesses-Codex%20%7C%20Claude%20Code%20%7C%20AGY-6366F1?style=flat-square" alt="Harnesses" />
  <img src="https://img.shields.io/badge/WeChat%20Engine-wx%20v4.18.0-07C160?style=flat-square&logo=wechat&logoColor=white" alt="WeChat Engine" />
  <a href="./LICENSE"><img src="https://img.shields.io/badge/License-MIT-10B981?style=flat-square" alt="MIT License" /></a>
</p>

<br />

<img src="docs/screenshots/hero-chat-dark.png" alt="WeChat Agent Studio Workbench (Dark Mode)" width="100%" />

</div>

---

## ✨ Highlights

- **100% Standalone macOS App**: Bundles the MIT-licensed `wx` WeChat daemon plus `ffmpeg` / `ffprobe` directly inside `Contents/Resources/bin/`. Scan a QR code inside the app, auto-reconnect saved sessions on startup, or attach to an existing external Hub.
- **Multi-Harness Provider Switching (`cc-switch`-style)**: Seamlessly switch between **Codex CLI**, **Claude Code (`cc`)**, and **Antigravity CLI (`agy`)**. Each profile maintains isolated `Base URL`, `API Key`, `Model`, and `Reasoning Effort` without clobbering global `~/.codex` or `~/.claude` configs. Includes live `/v1/models` discovery, connectivity testing, and local / `cc-switch` DB import.
- **3-Tier RBAC Hard Isolation**: Assign every contact or group to `Owner`, `Friend`, `Guest`, or `Ignore`. Enforced at both the OS process level (`wx` env scrubbing + isolated per-thread workspaces) and engine code level (media path containment + admin command gating).
- **Non-Blocking Background Subagents & Model Routing**: Heavy tasks (image generation, coding, deep research) are acknowledged immediately in chat and dispatched asynchronously via `[[DELEGATE:...]]` so ongoing conversation never blocks. Supports configurable default Subagent harness/model in the UI and chat-driven dynamic model routing (`[[DELEGATE(harness=..., model=...):...]]`), plus an automatic slow-turn hold-on ack.
- **Human-Like Chat Pacing & Native WeChat Skills**: Hot-reloading global `memory.md`, Owner natural-language memory append/patch (`[[REMEMBER]]` / `[[MEMORY_PATCH]]`), burst debouncing, stale-reply suppression, `[[NO_REPLY]]` silence, `|||` multi-bubble pacing, native WeChat quote replies (`[[QUOTE:mN]]` + hover-to-quote in composer), proactive check-ins, and Moments vision + like/comment.
- **Multimodal & Native macOS Ergonomics**: Inline image/sticker previews with lightbox, voice-to-text, `⌘V` clipboard screenshot sending, sticker auto-steal with content-hash deduplication and vision tagging, `gpt-image-2.6-sunburst` generation/editing, macOS Menu Bar tray, desktop notifications, cursor pagination + `⌘F` in-thread search, and daily redacted rolling JSONL logs.

---

## 🖼️ Screenshots

<table>
  <tr>
    <td align="center" width="50%">
      <img src="docs/screenshots/chat-light.png" alt="Light Mode and Manual Quote Reply" />
      <br />
      <sub><strong>Light Mode & Manual Quote Reply</strong></sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/screenshots/harness-providers.png" alt="Multi-Harness Provider Manager" />
      <br />
      <sub><strong>Multi-Harness Provider Manager</strong></sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="50%">
      <img src="docs/screenshots/automation-subagent.png" alt="Per-Role Routing & Default Subagent" />
      <br />
      <sub><strong>Per-Role Model Routing & Default Subagent</strong></sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/screenshots/memory-persona.png" alt="Global Memory & Persona Editor" />
      <br />
      <sub><strong>Global Memory & Persona (Split Preview)</strong></sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="50%">
      <img src="docs/screenshots/sticker-gallery.png" alt="Sticker Gallery" />
      <br />
      <sub><strong>Auto-Steal & Vision-Tagged Sticker Gallery</strong></sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/screenshots/wechat-qr-modal.png" alt="Built-in WeChat QR Login" />
      <br />
      <sub><strong>Embedded WeChat Engine & QR Login</strong></sub>
    </td>
  </tr>
</table>

---

## 🔐 3-Tier RBAC Isolation Matrix

| Capability | Owner | Friend | Guest |
| --- | --- | --- | --- |
| Typical Contacts | Self / Alt Account / `filehelper` | Trusted Friends | General Contacts / Groups |
| Cross-Chat Read & Send (`wx`) | Allowed | Blocked (OS Env Scrubbed) | Blocked |
| Global `memory.md` Write | Allowed (Chat & `/remember`) | Blocked (Code-Enforced) | Blocked |
| Web / Code / Image Gen / Subagent | Full Workspace | Isolated Thread Dir | Read-Only, No Network |

---

## 🚀 Quick Start

### Prerequisites

- macOS (Apple Silicon `arm64`)
- Node.js `20+` & Python 3
- At least one installed CLI harness: `codex`, `claude`, or `agy`

### Development

```bash
git clone https://github.com/yaleyoou/wechat-agent-studio.git
cd wechat-agent-studio
npm install
npm run typecheck
npm start
```

### Build & Install macOS App

```bash
npm run pack:mac
ditto "release/mac-arm64/WeChat Agent Studio.app" "/Applications/WeChat Agent Studio.app"
open "/Applications/WeChat Agent Studio.app"
```

---

## 🙏 Credits & License

- Built on top of the MIT-licensed [thisnick/agent-wechat](https://github.com/thisnick/agent-wechat) CLI/Hub engine (see [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md)).
- Multi-provider switching UX inspired by [farion1231/cc-switch](https://github.com/farion1231/cc-switch).
- Licensed under the [MIT License](./LICENSE).
