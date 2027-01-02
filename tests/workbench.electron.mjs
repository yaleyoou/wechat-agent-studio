// npm run build && npx electron tests/workbench.electron.mjs [path/to/app.asar] [capture.png]
// Only start the production windows and preloads. No real store, hub, worker, or login.
import { app, BrowserWindow, ipcMain } from 'electron';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { setTimeout as wait } from 'node:timers/promises';

const dir = mkdtempSync(join(tmpdir(), 'studio-workbench-'));
app.setPath('userData', dir);
app.on('window-all-closed', () => {});
delete process.env.VITE_DEV_SERVER_URL;
const root = process.argv[2] ? pathToFileURL(resolve(process.argv[2]) + '/') : new URL('../', import.meta.url);
const load = file => import(new URL('dist-electron/electron/' + file + '.js', root).href);

async function until(check, description) {
  for (let i = 0; i < 120; i++) {
    if (await check()) return;
    await wait(40);
  }
  throw new Error('Timed out waiting for ' + description);
}

async function test() {
  const { createWorkbenchWindow, revealWorkbench } = await load('workbench-window');
  const { DesktopPetManager } = await load('desktop-pet');
  const { AppStore } = await load('store/app-store');
  const store = new AppStore(join(dir, 'test-data'));
  const config = store.getAgentConfig();
  ipcMain.handle('studio:getSnapshot', () => ({
    hubConfig: store.getHubConfig(), hubStatus: { running: false, healthy: false },
    agentConfig: config, agentState: { running: false, inFlightThreads: [], debouncingThreads: [], activeSubagents: [] },
    accounts: [], providers: [], harnesses: [], stickers: [], recentLogs: [], memoryText: '',
  }));
  ipcMain.handle('studio:getHarnessUsage', () => []);
  const failures = [];
  const main = createWorkbenchWindow('#0f1012', reason => failures.push(reason));
  const js = code => main.webContents.executeJavaScript(code);
  await until(() => js(`document.querySelector('main') && document.body.innerText.includes('对话工作台')`), 'workbench');
  assert.equal(await js(`getComputedStyle(document.querySelector('#workbench-recovery')).display`), 'none');
  await js(`[...document.querySelectorAll('button')].find(b => b.textContent.includes('个人助手')).click()`);
  const assistant = () => js(`!!document.querySelector('textarea[placeholder*="全权助手"]')`);
  await until(assistant, 'lazy AssistantPanel');
  const count = { main: 0, board: 0, saves: 0 };
  const pet = new DesktopPetManager({
    initialConfig: config.desktopPet, loadPosition: () => null, savePosition: () => count.saves++,
    onOpenMain() { count.main++; revealWorkbench(main); },
    onOpenBoard() { count.board++; }, onOpenThread() {}, onOpenSubagents() {}, onPatchConfig() {},
  });
  await pet.syncConfig({ ...config.desktopPet, enabled: true, locked: false });
  const petWin = BrowserWindow.getAllWindows().find(w => w !== main);
  const wc = petWin.webContents;
  const pos = async selector => wc.executeJavaScript(`(() => {
    const r = document.querySelector('${selector}').getBoundingClientRect();
    return {x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2)};
  })()`);
  const center = await pos('#petWrap');
  const click = (clickCount, point = center, dx = 0) => {
    const [x, y] = petWin.getPosition();
    point = { ...point, globalX: x + point.x, globalY: y + point.y };
    wc.sendInputEvent({ type: 'mouseMove', ...point });
    wc.sendInputEvent({ type: 'mouseDown', button: 'left', clickCount, ...point });
    if (dx) wc.sendInputEvent({ type: 'mouseMove', ...point, x: point.x + dx, globalX: point.globalX + dx, modifiers: ['leftButtonDown'] });
    wc.sendInputEvent({ type: 'mouseUp', button: 'left', clickCount, ...point, x: point.x + dx, globalX: point.globalX + dx });
  };
  const doubleClick = () => { click(1); click(2); };
  const restored = n => until(() => count.main === n && main.isVisible() && !main.isMinimized() && main.isFocused(), 'main focus #' + n);
  main.hide();
  petWin.focus();
  click(1);
  await wait(100);
  assert.equal(main.isVisible(), false);
  assert.equal(count.saves, 0);
  click(2);
  await restored(1);
  main.minimize();
  await until(() => main.isMinimized(), 'native minimize');
  petWin.focus();
  doubleClick();
  await restored(2);
  await wait(450);
  assert.equal(main.isFocused(), true);
  assert.equal(count.board, 0);
  main.hide();
  petWin.focus();
  click(1, center, 12);
  click(2);
  await wait(150);
  assert.equal(count.main, 2, 'drag followed by click must not open main');
  await pet.syncConfig({ ...config.desktopPet, enabled: true, locked: true });
  doubleClick();
  await restored(3);
  await pet.syncMemoBadge({ pendingCount: 2, overdueCount: 1 });
  const cornerHidden = await petWin.webContents.executeJavaScript(
    `(() => { const el = document.getElementById('memoCorner'); return !el || el.classList.contains('hidden') || el.getBoundingClientRect().width === 0; })()`
  );
  assert.equal(cornerHidden, true, 'pet corner numeric memo badge must remain hidden');
  await petWin.webContents.executeJavaScript(`document.getElementById('miniDock')?.classList.add('visible');`);
  const dockMemoBtn = await pos('#dockMemos');
  click(1, dockMemoBtn); click(2, dockMemoBtn);
  await until(() => count.board > 0, 'dock memo button');
  await wait(100);
  assert.equal(count.main, 3);
  assert.equal(await assistant(), true);
  assert.deepEqual(failures, []);
  const image = await main.webContents.capturePage();
  assert.ok(!image.isEmpty());
  const bgra = image.resize({width: 320}).toBitmap();
  assert.ok(new Set(bgra.filter((_, i) => i % 4 === 0)).size > 45, 'blank workbench');
  assert.ok(bgra.every((v, i) => i % 4 !== 3 || v === 255), 'transparent workbench');
  if (process.argv[3]) writeFileSync(process.argv[3], image.toPNG());
  console.log('PASS: AssistantPanel, opaque capturePage, single click, real double-click IPC, hide, minimize, focus, drag, lock and badge');
  pet.destroy();
  main.destroy();

  // Reproduce a missing lazy chunk without corrupting an ASAR or touching the running app.
  const retry = createWorkbenchWindow('#0f1012', reason => failures.push(reason));
  const contents = retry.webContents;
  const webRequest = contents.session.webRequest;
  const evalRetry = code => contents.executeJavaScript(code);
  const ready = () => evalRetry(`!!document.querySelector('#root main')`);
  await until(ready, 'fresh page');
  let blocked = false;
  webRequest.onBeforeRequest((details, respond) => {
    const cancel = details.url.includes('/assets/AssistantPanel-');
    if (cancel) blocked = true;
    respond({ cancel });
  });
  await evalRetry(`[...document.querySelectorAll('button')].find(b => b.textContent.includes('个人助手')).click()`);
  await until(() => blocked && evalRetry(`document.querySelector('#workbench-recovery button').checkVisibility({visibilityProperty:true})`), 'visible reload button');
  webRequest.onBeforeRequest(null);
  await evalRetry(`document.querySelector('#workbench-recovery button').click()`);
  await until(ready, 'workbench-only reload');
  console.log('PASS: missing lazy chunk shows recovery; reload restores UI');
  retry.destroy();
}

app.whenReady().then(test).then(() => app.exit(0), error => { console.error(error); app.exit(1); });
