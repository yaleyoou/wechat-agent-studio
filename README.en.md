<div align="center">

<img src="docs/logo.png" alt="WeChat Agent Studio Logo" width="96" height="96" />

# WeChat Agent Studio

**A Standalone macOS Desktop Workbench for Autonomous WeChat AI Agents**

Built-in WeChat QR Engine · Multi-Harness (Codex / Claude Code / AGY) · 3-Layer Isolated Memory & 1M Token Watermark · 3-Tier RBAC Hard Isolation · Non-Blocking Subagents

<p>
  <a href="./README.md">简体中文</a> · <strong>English</strong>
</p>

<p>
  <img src="https://img.shields.io/badge/Platform-macOS%20Apple%20Silicon-000000?style=flat-square&logo=apple&logoColor=white" alt="macOS" />
  <img src="https://img.shields.io/badge/Electron-35-47848F?style=flat-square&logo=electron&logoColor=white" alt="Electron" />
  <img src="https://img.shields.io/badge/React-19%20%2B%20TypeScript-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="React + TypeScript" />
  <img src="https://img.shields.io/badge/Harnesses-Codex%20%7C%20Claude%20Code%20%7C%20AGY-6366F1?style=flat-square&logo=openai&logoColor=white" alt="Harnesses" />
  <img src="https://img.shields.io/badge/WeChat%20Engine-wx%20v4.18.0-07C160?style=flat-square&logo=wechat&logoColor=white" alt="WeChat Engine" />
  <a href="./LICENSE"><img src="https://img.shields.io/badge/License-MIT-10B981?style=flat-square" alt="MIT License" /></a>
</p>

<br />

<img src="docs/screenshots/hero-chat-dark.png" alt="WeChat Agent Studio Workbench (Dark Mode)" width="100%" />

</div>

---

## ✨ Highlights

- **100% Standalone macOS App**: Bundles the MIT-licensed `wx` WeChat daemon plus `ffmpeg` / `ffprobe` directly inside `Contents/Resources/bin/`. Scan a QR code inside the app (with automatic HTTP 409 conflict recovery), auto-reconnect saved sessions on startup, or attach to an existing external Hub.
- **3-Layer Isolated Memory & 1M-Ready Token-Watermark Compaction**: Inspired by Chroma *Context Rot*, LightMem sleep-time consolidation, and Claude Code context engineering:
  - **Global Persona (`memory.md`)** for shared self-identity, tone, and few-shot style examples.
  - **Per-Person Isolated Memory (`memories/threads/<id>.json`)** strictly scoped to each contact/group (manual fixed profile + sleep-time auto-extracted facts that never invalidate live Prompt Cache + recursive rolling episode summaries).
  - **Real Token-Watermark Rotation**: Tracks exact `input_tokens` / `cached_tokens` from Codex, Claude Code, and AGY, defaulting to **`160K tokens`** (sweet spot below 200K long-context latency/pricing tiers, configurable up to `900K` for 1M-window models) with `14-day / 500-turn` safety fallbacks.
- **Multi-Harness Provider Switching (`cc-switch`-style)**: Seamlessly switch between **Codex CLI**, **Claude Code (`cc`)**, and **Antigravity CLI (`agy`)** with isolated `Base URL`, `API Key`, `Model`, and `Reasoning Effort`, live `/v1/models` discovery, `cc-switch` DB import, and per-role / per-thread / Subagent model routing.
- **3-Tier RBAC Hard Isolation & Anti-AI Persona Guard**: Assign every contact or group to `Owner`, `Friend`, `Guest`, or `Ignore`. Enforced at both the OS process level (`wx` env scrubbing + isolated per-thread workspaces + coding `AGENTS.md` isolation) and code level (media path containment, admin command gating, and automated persona-leak / citation scrubbing).
- **Non-Blocking Background Subagents**: Heavy tasks (image generation, coding, deep research) are acknowledged immediately in chat and dispatched asynchronously via `[[DELEGATE:...]]` so ongoing conversation never blocks, supporting both default Subagent config and dynamic in-chat model selection.
- **Multimodal & Native macOS Ergonomics**:
  - **4-Layer macOS Notifications**: Custom translucent floating desktop banner (works reliably on unsigned apps and across full-screen Spaces, click-to-jump without stealing focus) + `afplay` sound chime + Dock unread badge & bounce + clickable in-app message banner + 1-click test.
  - **Interactive File & Media Cards**: Automatically resolves real filenames & sizes for WeChat files/videos (`PDF`, `DOCX`, `ZIP`, `MP4`) with 1-click **Open / Reveal in Finder / Save As**, clickable link cards, inline image/sticker lightbox, voice-to-text, `⌘V` clipboard image paste, vision-tagged sticker gallery, `gpt-image-2.6-sunburst` generation, and 9-photo Moments vision + comment replies.

---

## 🖼️ Screenshots

<table>
  <tr>
    <td align="center" width="50%">
      <img src="docs/screenshots/memory-people.png" alt="Per-Person Isolated Memory and Context Token Meter" />
      <br />
      <sub><strong>Per-Person Isolated Memory & 1M Context Meter</strong></sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/screenshots/chat-light.png" alt="Light Mode and Interactive File Cards" />
      <br />
      <sub><strong>Light Mode, Quote Replies & Interactive File Cards</strong></sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="50%">
      <img src="docs/screenshots/harness-providers.png" alt="Multi-Harness Provider Manager" />
      <br />
      <sub><strong>Multi-Harness Provider Manager</strong></sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/screenshots/automation-subagent.png" alt="Per-Role Routing & Default Subagent" />
      <br />
      <sub><strong>Per-Role Model Routing & Default Subagent</strong></sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="50%">
      <img src="docs/screenshots/memory-persona.png" alt="Global Memory & Persona Editor" />
      <br />
      <sub><strong>Global Persona Memory (Split Markdown Preview)</strong></sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/screenshots/sticker-gallery.png" alt="Sticker Gallery" />
      <br />
      <sub><strong>Auto-Steal & Vision-Tagged Sticker Gallery</strong></sub>
    </td>
  </tr>
  <tr>
    <td align="center" colspan="2">
      <img src="docs/screenshots/wechat-qr-modal.png" alt="Built-in WeChat QR Login" width="68%" />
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
| Per-Person Memory Scope | Current Thread Only | Current Thread Only | Current Thread Only |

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
codesign --force --deep --sign - "/Applications/WeChat Agent Studio.app"
open "/Applications/WeChat Agent Studio.app"
```

---

## 🙏 Credits & License

- Built on top of the MIT-licensed [thisnick/agent-wechat](https://github.com/thisnick/agent-wechat) CLI/Hub engine (see [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md)).
- Multi-provider switching UX inspired by [farion1231/cc-switch](https://github.com/farion1231/cc-switch).
- Licensed under the [MIT License](./LICENSE).
