# WeChat Agent Studio

A standalone macOS desktop workbench for running an autonomous WeChat AI Agent with a Codex-inspired dark UI, built-in WeChat QR login, multi-harness provider switching, and 3-tier RBAC hard isolation.

## Key Capabilities

- **Built-in WeChat Engine (MIT [thisnick/agent-wechat](https://github.com/thisnick/agent-wechat))**:
  - Bundles `wx`, `ffmpeg`, and `ffprobe` sidecar binaries inside the `.app` bundle (`Contents/Resources/bin/`).
  - Supports **Embedded Hub** (auto-raises macOS `ulimit -n 4096` + in-app QR code login) or **External Hub** (seamless attach to an existing local Hub such as `http://127.0.0.1:6174`).
- **Multi-Harness Provider Manager (`cc-switch`-style)**:
  - Switch between **Codex CLI (`codex`)**, **Claude Code (`cc`)**, and **Antigravity CLI (`agy`)**.
  - Manage isolated per-profile `Base URL`, `API Key`, `Model`, and `Reasoning Effort` without overwriting global `~/.codex` or `~/.claude` configs.
  - Supports one-click **Import from Local Machine** (`~/.codex/config.toml`, `~/.claude/settings.json`, AGY OAuth) and live connectivity testing.
- **3-Tier RBAC Whitelist & Hard Isolation**:
  - Every contact/group can be assigned `Ignore`, `Guest` (纯聊天), `Friend` (信任好友), or `Owner` (主人).
  - **Owner**: full workspace + controlled `wx` credentials (can inspect other chats/Moments, cross-send messages, manage whitelist, and edit global memory).
  - **Friend**: isolated per-thread directory (`workspace/threads/<threadId>/`), `workspace-write` + web/tools + GPT Image 2.6 generation/editing, OS-level `wx` credential scrubbing, and strict outbound media path containment.
  - **Guest**: `read-only` sandbox, network disabled, `wx` scrubbed, text + saved sticker replies only.
- **Human-like Autonomous Chat & Multimodal**:
  - Global `memory.md` with hot-reload + one-click import from legacy `~/wechat-codex-bot`.
  - 6s burst coalescing, stale-reply suppression, `[[NO_REPLY]]` natural silence, `|||` multi-bubble pacing, proactive chat scheduler, and live Moments vision + like/comment.
  - Inbound photo/voice/file handling, sticker vision + auto-steal (`[[STICKER:<id>]]`), and `gpt-image-2.6-sunburst` generation/editing (`[[IMAGE:<path>]]`).

## Quick Start (Development)

```bash
npm install
npm run typecheck
npm start
```

## Build & Install macOS App

```bash
npm run pack:mac
ditto "release/mac-arm64/WeChat Agent Studio.app" "/Applications/WeChat Agent Studio.app"
open "/Applications/WeChat Agent Studio.app"
```

## Avoid Double-Reply

When switching from the standalone CLI bot (`~/wechat-codex-bot`) to **WeChat Agent Studio** on the same WeChat account, stop the CLI bot before turning on Studio's master auto-reply switch:

```bash
~/wechat-codex-bot/stop.sh
```
