#!/usr/bin/env node
// Both dir and dmg builds enter through afterPack. Never silently change signers:
// TCC checks a code requirement, not just the name shown in System Settings.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertAppStopped, installSignedApp, verifyStudioSignature } from './install-mac-app.mjs';

const HERE = fileURLToPath(import.meta.url);
const ROOT = path.resolve(path.dirname(HERE), '..');
const DEFAULT_IDENTITY = 'WeChat Agent Studio Local Signer';
const INSTALLED = '/Applications/WeChat Agent Studio.app';
const BUILT = path.join(ROOT, 'release', process.arch === 'arm64' ? 'mac-arm64' : 'mac', path.basename(INSTALLED));

export function selectIdentity(list, explicit = '') {
  const wanted = explicit.trim() || DEFAULT_IDENTITY;
  const identities = [...list.matchAll(/^\s*\d+\)\s+([0-9a-f]{40})\s+"([^"]+)"\s*$/gim)];
  const matches = identities.filter(([, hash, name]) => name === wanted || hash.toUpperCase() === wanted.toUpperCase());
  if (wanted === '-' || matches.length !== 1) {
    throw new Error(`Expected exactly one valid code signing identity for "${wanted}". Set STUDIO_CODESIGN_IDENTITY to the original signer fingerprint. Refusing ad-hoc fallback.`);
  }
  return matches[0][1];
}

function signApp(bundle, identity = process.env.STUDIO_CODESIGN_IDENTITY) {
  assertAppStopped(bundle);
  const signer = selectIdentity(execFileSync('/usr/bin/security', ['find-identity', '-v', '-p', 'codesigning'], { encoding: 'utf8' }), identity);
  const sign = (target) => execFileSync('/usr/bin/codesign', ['--force', '--sign', signer, target], { stdio: ['ignore', 'ignore', 'pipe'] });
  // Sign nested code inside-out. Do not touch third-party executables in Resources.
  const frameworks = path.join(bundle, 'Contents', 'Frameworks');
  for (const entry of fs.readdirSync(frameworks, { withFileTypes: true })) {
    if (!entry.isDirectory() || !/\.(framework|app)$/.test(entry.name)) continue;
    const target = path.join(frameworks, entry.name);
    if (entry.name === 'Electron Framework.framework') {
      const dir = path.join(target, 'Versions', 'Current');
      for (const lib of fs.readdirSync(path.join(dir, 'Libraries'))) {
        if (lib.endsWith('.dylib')) sign(path.join(dir, 'Libraries', lib));
      }
      sign(path.join(dir, 'Helpers', 'chrome_crashpad_handler'));
    }
    if (entry.name === 'Squirrel.framework') sign(path.join(target, 'Resources', 'ShipIt'));
    sign(target);
  }
  sign(bundle);
  verifyStudioSignature(bundle, INSTALLED);
  console.log('[sign-mac] Verified Studio bundle and persistent designated requirement.');
}

export function afterPack({ electronPlatformName, appOutDir, packager }) {
  if (electronPlatformName !== 'darwin') return;
  if (process.platform !== 'darwin') throw new Error('Signing a macOS Studio release requires macOS');
  signApp(path.join(appOutDir, `${packager.appInfo.productFilename}.app`));
}

if (process.argv[1] && path.resolve(process.argv[1]) === HERE) {
  const args = process.argv.slice(2);
  const value = flag => {
    if (!args.includes(flag)) return undefined;
    const val = args[args.indexOf(flag) + 1];
    if (!val || val.startsWith('--')) throw new Error(`Missing argument for ${flag}`);
    return val;
  };
  const target = path.resolve(value('--app') || BUILT);
  if (fs.realpathSync(target) === INSTALLED) throw new Error('Sign a separate staged build, not the installed application');
  if (args.includes('--install')) assertAppStopped(INSTALLED);
  if (!args.includes('--install-only')) signApp(target, value('--identity'));
  if (args.includes('--install') || args.includes('--install-only')) installSignedApp(target, INSTALLED);
}
