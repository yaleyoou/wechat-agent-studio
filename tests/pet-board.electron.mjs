// Requires a desktop session: npm run build:electron && npx electron tests/pet-board.electron.mjs
import assert from "node:assert/strict";
import { app, BrowserWindow, nativeImage } from "electron";
import { PetBoardManager } from "../dist-electron/electron/desktop-pet-board.js";

app.dock?.hide();
app.on("window-all-closed", () => {});

async function verify() {
  // Use only an in-memory layout; never edit the user's notes or placement.
  let layout = { pinned: true, activeTab: "memos", width: 320, height: 420 };
  let done = false;
  const create = () => new PetBoardManager({
    loadLayout: () => layout,
    saveLayout: (next) => { layout = next; },
    getAnchorBounds: () => null,
    buildSyncPayload: () => ({
      petName: "灵宠",
      memos: [{ id: "one", title: "Alpha", done }],
      scheduledTasks: [],
      focusTimer: { active: false },
    }),
    onToggleMemoDone: () => { done = !done; },
  });
  let board = create();
  await board.restoreIfPinned();
  const win = BrowserWindow.getAllWindows()[0];
  const js = (code) => win.webContents.executeJavaScript(code);
  const paint = () => js("new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r(true))))");
  const alpha = async (expected) => {
    await paint();
    const image = nativeImage.createFromBuffer(await board.captureOwnWindow());
    const { width, height } = image.getSize();
    const bitmap = image.toBitmap();
    const center = bitmap[4 * (Math.floor(height / 2) * width + Math.floor(width / 2)) + 3];
    assert.ok(Math.abs(center - expected) <= 1, `center alpha ${center}, expected ${expected}`);
    assert.equal(win.getOpacity(), 1);
    if (expected !== 0) return;
    for (const selector of [".memo-title", ".check"]) {
      const rect = await js(`document.querySelector('${selector}').getBoundingClientRect().toJSON()`);
      const scale = width / win.getContentBounds().width;
      let max = 0;
      for (let y = Math.ceil(rect.top * scale); y < rect.bottom * scale; y++) {
        for (let x = Math.ceil(rect.left * scale); x < rect.right * scale; x++) {
          max = Math.max(max, bitmap[4 * (y * width + x) + 3]);
        }
      }
      assert.ok(max >= 245, `${selector} lost contrast (${max})`);
    }
  };
  assert.equal(board.getState().backgroundTransparency, 75);
  await alpha(64);
  await js(`document.querySelector('#btnMore').click();
    const range = document.querySelector('#transparency');
    range.value = '100'; range.dispatchEvent(new Event('input'));`);
  board.pushSync();
  await paint();
  assert.equal(await js("document.querySelector('#transparencyValue').value"), "100%");
  assert.equal(layout.backgroundTransparency, 75);
  await js(`range.dispatchEvent(new Event('change'));
    document.dispatchEvent(new KeyboardEvent('keydown', {key: 'Escape'}));`);
  await alpha(0);
  assert.equal(layout.backgroundTransparency, 100);
  assert.equal(win.isVisible(), true);
  await js("document.querySelector('.check').click()");
  await paint();
  await js("document.querySelector('#btnMemoMenu').click()");
  assert.equal(done, true);
  assert.equal(await js("!!document.querySelector('.check.checked')"), true);
  board.syncSkin("mist");
  await alpha(0);
  await board.setOptions({ backgroundTransparency: -3 });
  await alpha(255);
  await board.setOptions({ backgroundTransparency: 60.3 });
  await board.setOptions({ backgroundTransparency: NaN });
  for (const tab of ["schedule", "timer", "memos"]) {
    await board.setOptions({ tab });
    await alpha(102);
  }
  await board.setOptions({ fontScale: 1.15, boardTitle: "今日清单", boardEmoji: "✨" });
  board.destroy();
  board = create();
  assert.equal(board.getState().backgroundTransparency, 60);
  assert.equal(board.getState().activeTab, "memos");
  assert.equal(board.getState().fontScale, 1.15);
  assert.equal(board.getState().boardTitle, "今日清单");
  assert.equal(board.getState().boardEmoji, "✨");
  board.destroy();
  // Legacy persisted "assistant" tab safely falls back to "memos"
  layout = { pinned: true, activeTab: "assistant", width: 340, height: 420 };
  board = create();
  assert.equal(board.getState().activeTab, "memos");
  board.destroy();
}

app.whenReady().then(verify).then(() => {
  console.log("Pet board: real-window alpha, foreground, slider, sync, layout, skins and tabs passed");
  app.exit(0);
}).catch((error) => {
  console.error(error);
  app.exit(1);
});
