# WeChat Agent Studio

A standalone desktop workbench for running an autonomous WeChat AI Agent with a Codex-inspired interface.

## Features

- **Built-in WeChat Engine** (powered by MIT-licensed [thisnick/agent-wechat](https://github.com/thisnick/agent-wechat)): run an embedded `wx` hub with in-app QR code login (auto-raised macOS `ulimit -n 4096`), or attach seamlessly to an existing local Hub.
- **Multi-Harness Switching (`cc-switch`-inspired)**: switch between **Codex CLI**, **Claude Code (`cc`)**, and **Antigravity CLI (`agy`)**, with isolated per-profile `Base URL`, `API Key`, `Model`, and `Reasoning Effort` management plus one-click local system import.
- **Autonomous Human-like Chat**: global `memory.md` with hot sync, per-chat session memory, 6s burst coalescing, stale-reply suppression, `[[NO_REPLY]]` silence, multi-bubble `|||` pacing, proactive chat scheduler, and live Moments vision + like/comment.
- **Multimodal & Tools**: receive WeChat photos/voice/files, steal & understand stickers (`[[STICKER:<id>]]`), and generate/edit images via `gpt-image-2.6-sunburst` (`[[IMAGE:<path>]]`).

## Quick Start

```bash
npm install
npm start
```

## Build macOS App

```bash
npm run pack:mac
```
