#!/usr/bin/env node
/**
 * Signs the macOS app bundle using a persistent local Code Signing certificate
 * ("WeChat Agent Studio Local Signer" by default) so macOS TCC permissions
 * (Screen Recording, Accessibility, Full Disk Access, Automation) survive
 * across rebuilds/upgrades instead of resetting every time.
 *
 * Falls back cleanly to ad-hoc signing (`-`) if no persistent identity is available.
 *
 * Usage:
 *   node scripts/sign-mac-app.mjs [--app "/path/to/App.app"] [--install] [--identity "Cert Name"]
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DEFAULT_LOCAL_CERT = "WeChat Agent Studio Local Signer";
const BUILT_APP = path.join(ROOT, "release", "mac-arm64", "WeChat Agent Studio.app");
const INSTALLED_APP = "/Applications/WeChat Agent Studio.app";

function parseArgs(argv) {
  let appPath = "";
  let install = false;
  let identity = process.env.STUDIO_CODESIGN_IDENTITY || "";
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--install") {
      install = true;
    } else if (a === "--app" && argv[i + 1]) {
      appPath = argv[++i];
    } else if (a === "--identity" && argv[i + 1]) {
      identity = argv[++i];
    }
  }
  return { appPath, install, identity };
}

function listCodeSignIdentities(validOnly) {
  try {
    const args = ["find-identity", ...(validOnly ? ["-v"] : []), "-p", "codesigning"];
    const out = execFileSync("security", args, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
    const items = [];
    for (const line of out.split(/\r?\n/)) {
      const m = line.match(/^\s*\d+\)\s+([0-9A-Fa-f]{40})\s+"([^"]+)"(.*)$/);
      if (m) {
        items.push({
          hash: m[1].toUpperCase(),
          name: m[2],
          valid: !m[3].includes("CSSMERR_"),
        });
      }
    }
    return items;
  } catch {
    return [];
  }
}

function resolveSigningIdentity(explicit) {
  if (explicit) {
    return { identity: explicit, persistent: explicit !== "-", label: explicit };
  }
  const valid = listCodeSignIdentities(true);
  const preferredValid = valid.find((i) => i.name === DEFAULT_LOCAL_CERT);
  if (preferredValid) {
    return { identity: preferredValid.hash, persistent: true, label: preferredValid.name };
  }
  const appleDev = valid.find(
    (i) => i.name.startsWith("Developer ID Application:") || i.name.startsWith("Apple Development:")
  );
  if (appleDev) {
    return { identity: appleDev.hash, persistent: true, label: appleDev.name };
  }
  const anyValid = valid[0];
  if (anyValid) {
    return { identity: anyValid.hash, persistent: true, label: anyValid.name };
  }
  // Self-signed local cert in login keychain still yields a stable `certificate leaf = H"..."`
  // designated requirement for macOS TCC persistence even before manual trust override.
  const all = listCodeSignIdentities(false);
  const localSelfSigned = all.find((i) => i.name === DEFAULT_LOCAL_CERT);
  if (localSelfSigned) {
    return {
      identity: localSelfSigned.hash,
      persistent: true,
      label: `${localSelfSigned.name} (self-signed local)`,
    };
  }
  return { identity: "-", persistent: false, label: "ad-hoc (-)" };
}

function main() {
  if (process.platform !== "darwin") {
    console.log("[sign-mac] Non-macOS platform; skipping codesign.");
    return;
  }

  const { appPath, install, identity: explicitIdentity } = parseArgs(process.argv.slice(2));
  let targetApp = appPath ? path.resolve(appPath) : BUILT_APP;

  if (install) {
    if (!fs.existsSync(BUILT_APP)) {
      throw new Error(`Built app not found at ${BUILT_APP}. Run 'npm run pack:mac' first.`);
    }
    try {
      execFileSync("pkill", ["-f", `${INSTALLED_APP}/Contents/MacOS/WeChat Agent Studio`], {
        stdio: "ignore",
      });
    } catch {
      // App was not running
    }
    fs.rmSync(INSTALLED_APP, { recursive: true, force: true });
    execFileSync("ditto", [BUILT_APP, INSTALLED_APP], { stdio: "inherit" });
    targetApp = INSTALLED_APP;
  }

  if (!fs.existsSync(targetApp)) {
    throw new Error(`Target app bundle not found: ${targetApp}`);
  }

  const chosen = resolveSigningIdentity(explicitIdentity);
  console.log(`[sign-mac] Signing ${targetApp} with: ${chosen.label}`);
  if (!chosen.persistent) {
    const all = listCodeSignIdentities(false);
    const untrusted = all.find((i) => i.name === DEFAULT_LOCAL_CERT);
    if (untrusted) {
      console.warn(
        `[sign-mac] Found "${DEFAULT_LOCAL_CERT}" in keychain, but it is not trusted for Code Signing yet. Falling back to ad-hoc (-).`
      );
      console.warn(
        `[sign-mac] Trust it once in Keychain Access ("代码签名" -> "始终信任") so macOS permissions survive future upgrades.`
      );
    } else {
      console.warn(
        `[sign-mac] No persistent Code Signing certificate found; using ad-hoc (-) signing.`
      );
    }
  }

  execFileSync("codesign", ["--force", "--deep", "--sign", chosen.identity, targetApp], {
    stdio: "inherit",
  });

  try {
    const dr = execFileSync("codesign", ["-dr", "-", targetApp], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
    const firstLine = dr
      .split(/\r?\n/)
      .map((l) => l.trim())
      .find((l) => l.startsWith("designated"));
    if (firstLine) {
      console.log(`[sign-mac] ${firstLine}`);
    }
  } catch {
    // Non-fatal
  }

  if (chosen.persistent) {
    console.log("[sign-mac] OK: Signed with persistent identity — macOS TCC permissions will persist across rebuilds.");
  } else {
    console.log("[sign-mac] OK: Signed ad-hoc.");
  }
}

main();
