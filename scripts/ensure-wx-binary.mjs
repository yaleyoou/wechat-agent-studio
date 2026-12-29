#!/usr/bin/env node
/**
 * Ensures standalone native `wx` (from MIT-licensed thisnick/agent-wechat) and
 * `ffmpeg`/`ffprobe` binaries exist inside resources/bin/ for zero-dependency
 * desktop execution & packaging — with NO dependency on AgentWechat.app.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const BIN_DIR = path.join(ROOT, "resources", "bin");
const WX_VERSION = process.env.WX_RELEASE_VERSION || "v4.18.0";
const WX_RELEASE_BASE = `https://github.com/thisnick/agent-wechat/releases/download/${WX_VERSION}`;

fs.mkdirSync(BIN_DIR, { recursive: true });

function resolveWxAssetName() {
  const { platform, arch } = process;
  if (platform === "darwin" && arch === "arm64") return `wx-${WX_VERSION}-darwin-arm64`;
  if (platform === "linux" && arch === "arm64") return `wx-${WX_VERSION}-linux-arm64-gnu`;
  if (platform === "linux" && arch === "x64") return `wx-${WX_VERSION}-linux-x64-gnu`;
  if (platform === "win32" && arch === "arm64") return `wx-${WX_VERSION}-win32-arm64.exe`;
  if (platform === "win32" && arch === "x64") return `wx-${WX_VERSION}-win32-x64.exe`;
  return null;
}

function findLocalBinary(name) {
  const candidates = [
    path.join(process.env.HOME || "", ".local", "bin", name),
    `/opt/homebrew/bin/${name}`,
    `/usr/local/bin/${name}`,
    `/usr/bin/${name}`,
  ];
  for (const dir of (process.env.PATH || "").split(path.delimiter)) {
    if (dir) candidates.push(path.join(dir, name));
  }
  for (const p of candidates) {
    try {
      const real = fs.realpathSync(p);
      if (fs.statSync(real).isFile()) return real;
    } catch {
      // continue
    }
  }
  return null;
}

async function downloadStandaloneWx(dest) {
  const asset = resolveWxAssetName();
  if (!asset) {
    throw new Error(`Unsupported platform/arch for standalone wx download: ${process.platform}/${process.arch}`);
  }
  const url = `${WX_RELEASE_BASE}/${asset}`;
  console.log(`[ensure-wx] Downloading standalone MIT wx (${WX_VERSION}) from ${url} ...`);
  const res = await fetch(url, { redirect: "follow" });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} downloading ${url}`);
  }
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length < 1024 * 1024) {
    throw new Error(`Downloaded wx binary unexpectedly small (${buf.length} bytes)`);
  }

  // Best-effort SHA-256 verification against release checksums manifest
  try {
    const sumRes = await fetch(`${WX_RELEASE_BASE}/wx-${WX_VERSION}-checksums.json`, { redirect: "follow" });
    if (sumRes.ok) {
      const manifest = await sumRes.json();
      const expected =
        manifest?.files?.[asset]?.sha256 ||
        manifest?.checksums?.[asset] ||
        manifest?.[asset];
      if (typeof expected === "string" && expected.length === 64) {
        const actual = crypto.createHash("sha256").update(buf).digest("hex");
        if (actual !== expected.toLowerCase()) {
          throw new Error(`SHA-256 mismatch for ${asset}: expected ${expected}, got ${actual}`);
        }
        console.log(`[ensure-wx] SHA-256 verified (${actual.slice(0, 12)}...)`);
      }
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes("SHA-256 mismatch")) {
      throw err;
    }
  }

  const tmp = `${dest}.tmp.${process.pid}`;
  fs.writeFileSync(tmp, buf, { mode: 0o755 });
  fs.chmodSync(tmp, 0o755);
  fs.renameSync(tmp, dest);
  console.log(`[ensure-wx] Installed standalone wx -> ${dest} (${(buf.length / 1024 / 1024).toFixed(1)} MB)`);
}

async function ensureBinary(name) {
  const dest = path.join(BIN_DIR, name);
  if (fs.existsSync(dest) && fs.statSync(dest).size > 0) {
    console.log(`[ensure-wx] OK (cached): ${dest}`);
    return;
  }

  const local = findLocalBinary(name);
  if (local) {
    fs.copyFileSync(local, dest);
    fs.chmodSync(dest, 0o755);
    console.log(`[ensure-wx] Copied ${name} from ${local} -> ${dest}`);
    return;
  }

  if (name === "wx") {
    await downloadStandaloneWx(dest);
    return;
  }

  console.warn(`[ensure-wx] WARN: optional binary '${name}' not found locally; runtime will fall back to PATH.`);
}

for (const target of ["wx", "ffmpeg", "ffprobe"]) {
  await ensureBinary(target);
}
