import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { assertAppStopped, installSignedApp } from '../scripts/install-mac-app.mjs';

test('macOS upgrade refuses a live bundle without changing its files or terminating it',
  { skip: process.platform !== 'darwin' }, async () => {
    const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'studio-install-test-')));
    const bundle = path.join(dir, 'Test Studio.app');
    const executable = path.join(bundle, 'Contents/MacOS/Test Studio');
    fs.mkdirSync(path.dirname(executable), { recursive: true });
    fs.copyFileSync('/bin/sleep', executable);
    const child = spawn(executable, ['5']);
    try {
      await once(child, 'spawn');
      assert.throws(() => installSignedApp(path.join(dir, 'new.app'), bundle), /is running/);
      assert.equal(child.exitCode, null);
      assert.equal(child.signalCode, null);
      assert.ok(fs.existsSync(executable));
      assertAppStopped(path.join(dir, 'test.app'));
    } finally {
      child.kill(); // The synthetic sleep process only.
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
