// npm run build:electron && npx electron tests/pet-board-visual.electron.mjs
// Exercise the real renderer, preload, and IPC. Never read or write the owner's data.
import { app, BrowserWindow } from 'electron';
import assert from 'node:assert/strict';
import { setTimeout as wait } from 'node:timers/promises';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PetBoardManager } from '../dist-electron/electron/desktop-pet-board.js';

app.setPath('userData', mkdtempSync(join(tmpdir(), 'pet-visual-')));
app.dock?.hide();
app.on('window-all-closed', () => {});

async function checkBoard() {
  let layout = { pinned: true, activeTab: 'memos', width: 380, height: 340 };
  const memos = [
    { id: 'first', title: '第一条', pinned: true, remindAt: Date.now() - 60_000, repeat: 'daily' },
    { id: 'second', title: '今天', remindAt: new Date().setHours(23, 59, 59, 999) },
    { id: 'third', title: '第三条', content: '这是一段很长的详细内容'.repeat(10), emoji: '📌' },
    { id: 'a"><img>', title: '<img src=x>', content: '未设置提醒', color: 'violet' },
  ];
  let focusTimer = { active: false };
  let mainOpened = 0;
  const actions = [];
  const board = new PetBoardManager({
    loadLayout: () => layout,
    saveLayout: next => { layout = next; },
    getAnchorBounds: () => null,
    buildSyncPayload: () => ({
      petName: '灵宠',
      memos,
      focusTimer,
      scheduledTasks: [{ enabled: true, title: '<b>日程</b>', status: 'active', nextRunAt: Date.now() }],
    }),
    onOpenMainAssistant: () => { mainOpened += 1; },
    onUpsertMemo: input => {
      actions.push({ op: 'upsert', ...input });
      const idx = input.id ? memos.findIndex(m => m.id === input.id) : -1;
      if (idx >= 0) {
        memos[idx] = { ...memos[idx], ...input };
        return memos[idx];
      }
      const created = { id: 'm-' + (memos.length + 1), done: false, pinned: false, color: 'default', ...input };
      memos.push(created);
      return created;
    },
    onSnoozeMemo: (id, minutes) => { actions.push({ op: 'snooze', id, minutes }); return true; },
    onDeleteMemo: id => {
      actions.push({ op: 'delete', id });
      const idx = memos.findIndex(m => m.id === id);
      if (idx >= 0) memos.splice(idx, 1);
      return true;
    },
    onSetFocusTimer: (minutes, label) => {
      focusTimer = minutes > 0
        ? { active: true, paused: false, label: label || '专注倒计时', endAt: Date.now() + minutes * 60_000, durationMinutes: minutes }
        : { active: false };
      board.pushSync();
      return { ok: true, ...focusTimer };
    },
    onPauseFocusTimer: () => {
      if (!focusTimer.active) return focusTimer;
      focusTimer = {
        ...focusTimer,
        paused: !focusTimer.paused,
        remainingMs: Math.max(1000, (focusTimer.endAt || Date.now()) - Date.now()),
        endAt: Date.now() + Math.max(1000, (focusTimer.endAt || Date.now()) - Date.now()),
      };
      board.pushSync();
      return focusTimer;
    },
    onExtendFocusTimer: deltaMinutes => {
      actions.push({ op: 'extend', deltaMinutes });
      if (focusTimer.active) {
        focusTimer = {
          ...focusTimer,
          endAt: (focusTimer.endAt || Date.now()) + deltaMinutes * 60_000,
          durationMinutes: (focusTimer.durationMinutes || 25) + deltaMinutes,
        };
        board.pushSync();
      }
      return focusTimer;
    },
  });
  try {
    await board.restoreIfPinned();
    const win = BrowserWindow.getAllWindows()[0];
    const js = code => win.webContents.executeJavaScript(code);
    const paint = () => js('new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r(true))))');
    const click = async selector => {
      await js(`document.querySelector(${JSON.stringify(selector)}).click()`);
      await paint();
    };
    const move = async (x, y) => {
      win.webContents.sendInputEvent({ type: 'mouseMove', x, y });
      await paint();
    };
    const idle = async () => {
      await move(-10, -10);
      win.webContents.sendInputEvent({ type: 'mouseLeave', x: -1, y: -1 });
      await paint();
    };
    await idle();
    // 1. XSS safety & no embedded chat box
    assert.equal(await js(`document.querySelectorAll('img').length`), 0);
    assert.equal(await js(`document.querySelector('#paneAssistant')`), null);
    assert.equal(await js(`document.querySelector('.memo-due.today').textContent`), '今天');

    // 2. Pin action preserves remindAt
    await click('.memo-row:nth-child(2) .pin');
    assert.equal(actions.at(-1).op, 'upsert');
    assert.equal(actions.at(-1).pinned, true);
    assert.equal(actions.at(-1).id, 'second');
    assert.equal(actions.at(-1).remindAt, memos[1].remindAt);

    // 3. Detail button (replaces old .tag) opens full editable detail sheet with color & content
    assert.equal(await js(`document.querySelector('.memo-action.tag')`), null);
    await click('.memo-row:nth-child(3) .detail');
    assert.equal(await js(`!$('memoDetailSheet').hidden`), true);
    await click('#detailColors [data-color="rose"]');
    await js(`$('detailContentInput').value = '更新后的长便签内容'`);
    await click('#btnDetailSave');
    await paint();
    assert.equal(actions.at(-1).op, 'upsert');
    assert.equal(actions.at(-1).color, 'rose');
    assert.equal(actions.at(-1).content, '更新后的长便签内容');
    await click('#btnDetailBack');
    assert.equal(await js(`$('memoDetailSheet').hidden`), true);

    // 4. Clicking due pill opens YYNote reminder picker with snooze
    await click('.memo-row:nth-child(1) .memo-due');
    assert.equal(await js(`!$('reminderPicker').hidden`), true);
    await click('#reminderPicker [data-rp-snooze="10"]');
    assert.deepEqual(actions.at(-1), { op: 'snooze', id: 'first', minutes: 10 });

    // 5. Delete safely handles special ID
    const specialId = memos.at(-1).id;
    await click('.memo-row:last-child .delete');
    assert.deepEqual(actions.at(-1), { op: 'delete', id: specialId });

    // 6. Editable board title & emoji
    await click('#boardTitle');
    await js(`$('boardTitleInput').value = '工作清单'; $('boardTitleInput').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));`);
    await paint();
    assert.equal(board.getState().boardTitle, '工作清单');
    await click('#btnBoardEmoji');
    await click('#emojiPickerPop .emoji-grid button');
    await paint();
    assert.ok(board.getState().boardEmoji.length > 0);

    // 7. Quick-add button & smart reminder detection
    await click('#btnQuickAdd');
    await js(`$('memoTitleInput').value = '明天10点开会'; $('memoTitleInput').dispatchEvent(new Event('input', { bubbles: true }));`);
    await paint();
    assert.equal(await js(`!$('composeSmartHint').hidden`), true);
    await click('#composeSmartHint');
    await click('#btnAddMemo');
    assert.equal(actions.at(-1).op, 'upsert');
    assert.equal(actions.at(-1).title, '明天10点开会');
    assert.ok(Number.isFinite(actions.at(-1).remindAt));

    // 8. Font scale zoom via menu & jump to main workbench
    await click('#btnMemoSettings');
    await click('#btnZoomIn');
    assert.ok(board.getState().fontScale > 1);
    await click('#btnMain');
    assert.equal(mainOpened, 1);

    // 9. Resizing sticky window NEVER forces overview; explicit #btnLayout enters overview
    win.setSize(690, 560);
    await wait(120);
    assert.equal(board.getState().layoutMode, 'sticky');
    assert.equal(await js(`getComputedStyle($('boardClock')).display`), 'none');
    await click('#btnMemoSettings');
    await click('#btnLayout');
    await wait(180);
    assert.equal(board.getState().layoutMode, 'overview');
    assert.equal(await js(`getComputedStyle($('boardClock')).display`), 'flex');
    assert.equal(await js(`$('bcGrid').querySelectorAll('[aria-current=date]').length`), 1);
    assert.equal(await js(`$('boardClock').querySelector('b')`), null);
    await click('#bcNext');
    await click('#bcToday');
    await click('#bcWeek');
    assert.equal(await js(`$('bcGrid').children.length`), 7);
    assert.equal(await js(`$('bcAgenda').textContent.includes('<b>日程</b>')`), true);
    await click('#bcMonthView');

    // 10. Schedule tab + calendar toggle
    await click('#btnMemoNav');
    await click('.tab[data-tab="schedule"]');
    await click('#btnCalendar');
    assert.equal(await js(`$('boardCalendar').clientHeight > 0`), true);
    assert.equal(await js(`$('scheduleList').clientHeight`), 0);
    await click('#btnCalendar');
    assert.equal(await js(`$('scheduleList').clientHeight > 0`), true);

    // 11. Minimal Timer tab: idle setup -> running -> pause -> +5m -> cancel
    await click('.tab[data-tab="timer"]');
    await wait(120);
    assert.equal(await js(`!$('timerIdleView').hidden && $('timerRunningView').hidden`), true);
    await click('.timer-preset[data-min="45"]');
    await click('#btnStartCustomTimer');
    await paint();
    assert.equal(await js(`$('timerIdleView').hidden && !$('timerRunningView').hidden`), true);
    await click('#btnPauseTimer');
    assert.equal(focusTimer.paused, true);
    await click('#btnExtendTimer');
    assert.equal(actions.some(a => a.op === 'extend' && a.deltaMinutes === 5), true);
    await click('#btnCancelTimer');
    assert.equal(focusTimer.active, false);
  } finally {
    board.destroy();
  }
}

app.whenReady().then(checkBoard).then(() => {
  console.log('Pet board: YYNote memos, detail sheet, reminder picker, zoom, explicit overview, timer and safe text passed');
  app.exit(0);
}).catch(error => {
  console.error(String(error), error.stack?.split('\n').find(line => line.includes('pet-board-visual.electron.mjs')));
  app.exit(1);
});
