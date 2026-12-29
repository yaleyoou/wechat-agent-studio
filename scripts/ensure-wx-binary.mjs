#!/usr/bin/env node
/**
 * Ensures native `wx` (from MIT-licensed thisnick/agent-wechat) and `ffmpeg`/`ffprobe`
 * binaries exist inside resources/bin/ for standalone desktop execution & packaging.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const BIN_DIR = path.join(ROOT, "resources", "bin");
const APP_MACOS_DIR = "/Applications/AgentWechat.app/Contents/MacOS";
const TARGETS = ["wx", "ffmpeg", "ffprobe"];

fs.mkdirSync(BIN_DIR, { recursive: true });

for (const name of TARGETS) {
  const dest = path.join(BIN_DIR, name);
  if (fs.existsSync(dest) && fs.statSync(dest).size > 0) {
    console.log(`[ensure-wx] OK (cached): ${dest}`);
    continue;
  }

  const candidates = [
    path.join(APP_MACOS_DIR, name),
    path.join(process.env.HOME || "", ".local", "bin", name),
    `/opt/homebrew/bin/${name}`,
    `/usr/local/bin/${name}`,
  ];

  const found = candidates.find((p) => {
    try {
      return fs.existsSync(p) && fs.statSync(fs.realpathSync(p)).isFile();
    } catch {
      return false;
    }
  });

  if (found) {
    const real = fs.realpathSync(found);
    fs.copyFileSync(real, dest);
    fs.chmodSync(dest, 0o755);
    console.log(`[ensure-wx] Copied ${name} from ${real} -> ${dest}`);
  } else {
    console.warn(`[ensure-wx] WARN: ${name} not found locally; runtime will fall back to PATH.`);
  }
}
