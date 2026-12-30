import test from 'node:test';
import assert from 'node:assert/strict';
import { request } from 'node:http';
import { existsSync } from 'node:fs';
import { createScreenCapture, permissionFailure } from '../dist-electron/electron/screen-capture.js';
import { AgentEngine } from '../dist-electron/electron/agent/agent-engine.js';
import { runScraperWithFrames } from '../dist-electron/electron/agent/desktop-wechat-scraper.js';
import { selectIdentity } from '../scripts/sign-mac-app.mjs';

const target = (id, value, display_id = '') => ({
  id, display_id, thumbnail: { isEmpty: () => !value, toPNG: () => Buffer.from(value) },
});

test('preflight and denied capture never prompt; only the explicit first request enumerates displays', async () => {
  let requests = 0;
  let status = 'not-determined';
  const api = createScreenCapture(() => status, { getSources: async () => { requests++; return []; } });
  for (status of ['not-determined', 'denied', 'restricted', 'unknown']) {
    assert.equal(api.status(), status);
    await assert.rejects(api.capture('window', 12), { code: 'screen-recording-preflight' });
  }
  assert.equal(requests, 0);
  for (status of ['not-determined', 'granted', 'denied', 'restricted', 'unknown']) await api.requestIfNeeded();
  assert.equal(requests, 1);
});

test('exact window and display ID matching; missing and empty images are not permission failures', async () => {
  const api = createScreenCapture(() => 'granted', { getSources: async ({ types }) => {
    if (types[0] === 'screen') return [target('screen:0:0', 'other', '9'), target('screen:1:0', 'second', '8')];
    return [target('window:120:0', 'wrong'), target('window:12:1', 'correct'), target('window:9:0', '')];
  }});
  assert.equal((await api.capture('window', 12)).toString(), 'correct');
  assert.equal((await api.capture('screen', 8)).toString(), 'second');
  for (const id of [0, 1, 9, 9999999999]) await assert.rejects(api.capture('window', id), { code: 'window-capture-failed' });
  await assert.rejects(api.capture('screen', 1), { code: 'window-capture-failed' });
});

test('native capture errors recheck permission, distinguishing permission revocation and backend failure', async () => {
  for (const changed of [true, false]) {
    let status = 'granted';
    const api = createScreenCapture(() => status, { getSources: async () => {
      if (changed) status = 'denied';
      throw Error('source unavailable');
    }});
    await assert.rejects(api.capture('window', 8), { code: changed ? 'screen-recording-preflight' : 'capture-process' });
  }
});

function post(env, target, authorized = true) {
  const base = new URL(env.STUDIO_CAPTURE_URL);
  return new Promise((resolve, reject) => {
    const req = request({ socketPath: env.STUDIO_CAPTURE_SOCKET, method: 'POST', path: (authorized ? base.pathname : '/') + target }, res => {
      let data = '';
      res.on('data', chunk => { data += chunk; });
      res.on('end', () => resolve(data ? JSON.parse(data) : res.statusCode));
    });
    req.on('error', reject);
    req.end();
  });
}

test('owner bridge is per-turn, validates targets, rechecks role, closes on abort, never reaches friends', async () => {
  const cfg = { threadRoles: { me: 'owner' } };
  const controller = new AbortController();
  const requests = [];
  let socket;
  const engine = Object.assign(Object.create(AgentEngine.prototype), {
    getConfig: () => cfg,
    ownerCapture: async target => { requests.push(target); return { ok: true }; },
    providerManager: { async runWithHarness(_h, _ids, { extraEnv }) {
      if (!extraEnv?.STUDIO_CAPTURE_SOCKET) return 'no access';
      socket = extraEnv.STUDIO_CAPTURE_SOCKET;
      assert.equal(await post(extraEnv, 'window/21', false), 403);
      assert.equal(await post(extraEnv, 'window/../main'), 403);
      assert.deepEqual(await post(extraEnv, 'window/21'), { ok: true });
      cfg.threadRoles.me = 'guest';
      assert.equal((await post(extraEnv, 'window/21')).ok, false);
      controller.abort();
      assert.equal(existsSync(socket), false);
      return 'done';
    } },
  });
  const run = (role, unrestrictedMediaPaths = true, sandboxMode = 'danger-full-access') => engine.runInteractiveHarness(
    'me', false, { role, unrestrictedMediaPaths }, 'codex', {}, { signal: controller.signal, sandboxMode },
  );
  for (const role of ['friend', 'guest']) assert.equal(await run(role), 'no access');
  assert.equal(await run('owner', false), 'no access');
  assert.equal(await run('owner', true, 'read-only'), 'no access');
  assert.equal(await run('owner'), 'done');
  assert.deepEqual(requests, ['window/21']);
  assert.equal(existsSync(socket), false);
});

test('OCR helper receives ordered frames via pipes and stops on a failed preflight', async () => {
  const child = `const lines = require('node:readline').createInterface({ input: process.stdin });
    let seen = 0; console.log('capture:101');
    lines.on('line', line => {
      if (Buffer.from(line, 'base64').length !== 500000) process.exit(2);
      if (++seen < 2) console.log('capture:102');
      else { console.log(JSON.stringify({ok:true,pagesCaptured:seen})); process.exit(0); }
    });`;
  const ids = [];
  const result = await runScraperWithFrames(process.execPath, ['-e', child], async id => {
    ids.push(id);
    return Buffer.alloc(500000);
  });
  assert.deepEqual(ids, [101, 102]);
  assert.equal(result.pagesCaptured, 2);
  await assert.rejects(runScraperWithFrames(process.execPath, ['-e', child], async () => { throw permissionFailure('denied'); }), { code: 'screen-recording-preflight' });
});

test('signing refuses ad hoc, missing, unrelated or ambiguous identities', () => {
  const id = 'A'.repeat(40);
  const name = 'WeChat Agent Studio Local Signer';
  const available = `  1) ${id} "${name}"\n`;
  assert.equal(selectIdentity(available), id);
  assert.equal(selectIdentity(available, id), id);
  assert.throws(() => selectIdentity(available, '-'));
  assert.throws(() => selectIdentity(available + available));
  assert.throws(() => selectIdentity(available.replace(name, 'Unrelated Developer')));
  assert.throws(() => selectIdentity(''));
});
