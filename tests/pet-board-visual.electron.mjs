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
  let layout = { pinned: true, activeTab: 'memos', width: 366, height: 245 };
  const memos = [
    { id: 'first', title: '第一条', pinned: true },
    { id: 'second', title: '今天', remindAt: new Date().setHours(23, 59, 59, 999) },
    { id: 'third', title: '第三条', content: '这是一段很长的详细内容'.repeat(10) },
    { id: 'a"><img>', title: '<img src=x>', content: '未设置提醒', color: 'violet' },
  ];
  const actions = [];
  const board = new PetBoardManager({
    loadLayout: () => layout,
    saveLayout: next => { layout = next; },
    getAnchorBounds: () => null,
    buildSyncPayload: () => ({
      memos, assistantMessages: [], focusTimer: { active: false },
      scheduledTasks: [{ enabled: true, title: '<b>日程</b>', status: 'active', nextRunAt: Date.now() }],
    }),
    onUpsertMemo: input => { actions.push(input); return input; },
    onSnoozeMemo: (id, minutes) => { actions.push({ id, minutes }); return true; },
    onDeleteMemo: id => { actions.push({ id }); return true; },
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
    assert.equal(await js(`document.querySelectorAll('img').length`), 0);
    assert.deepEqual(await js(`['btnMemoMenu','btnMemoNav','btnMemoSettings'].map(id => getComputedStyle($(id)).opacity)`), ['0','0','0']);
    assert.equal(await js(`document.querySelector('.memo-due.today').textContent`), '今天');
    const positions = () => js(`Array.from(document.querySelectorAll('.memo-row'), r=>r.getBoundingClientRect().y)`);
    const rows = await positions();
    assert.deepEqual(rows, [57.5, 92, 126.5, 161]);
    assert.equal(await js(`document.querySelector('.memo-compose').clientHeight`), 0);
    await move(65, 109);
    await move(329, 109);
    await wait(370);
    assert.equal(await js(`$('memoTip').textContent`), '删除待办');
    assert.equal(await js(`getComputedStyle(document.querySelector('.memo-due')).visibility`), 'hidden');
    assert.equal(await js(`getComputedStyle($('btnMemoMenu')).opacity`), '1');
    assert.equal(await js(`document.querySelector('.memo-row:hover .delete:hover') !== null`), true);
    assert.deepEqual(await positions(), rows);
    await idle();
    assert.equal(await js(`$('memoTip').clientWidth`), 0);
    await click('.memo-row:nth-child(2) .pin');
    assert.equal(actions.at(-1).pinned, true);
    assert.equal(actions.at(-1).id, 'second');
    assert.equal(actions.at(-1).remindAt, memos[1].remindAt);
    await click('.memo-row:nth-child(3) .tag');
    board.pushSync();
    await paint();
    await click('.memo-popover [data-color="rose"]');
    assert.equal(actions.at(-1).color, 'rose');
    assert.equal(actions.at(-1).content, memos[2].content);
    await click('.memo-row .memo-copy');
    await click('.memo-popover [data-snooze="10"]');
    assert.deepEqual(actions.at(-1), { id: 'first', minutes: 10 });
    await click('.memo-row:last-child .delete');
    assert.deepEqual(actions.at(-1), { id: memos.at(-1).id });
    await click('#btnMemoSettings');
    await click('#btnCompose');
    await js(`$('memoTitleInput').value = '新的便签'`);
    await click('#btnAddMemo');
    assert.equal(actions.at(-1).title, '新的便签');
    await click('#btnMemoSettings');
    await click('#btnLayout');
    await wait(180);
    assert.deepEqual(win.getContentSize(), [734, 612]);
    assert.deepEqual(await js(`['paneMemos','boardClock','boardCalendar'].map(id=>$(id).clientWidth)`), [366,366,734]);
    assert.equal(await js(`$('bcGrid').querySelectorAll('[aria-current=date]').length`), 1);
    assert.equal(await js(`$('boardClock').querySelector('b')`), null);
    await click('#bcNext');
    await click('#bcToday');
    await click('#bcWeek');
    assert.equal(await js(`$('bcGrid').children.length`), 7);
    assert.equal(await js(`$('bcAgenda').textContent.includes('<b>日程</b>')`), true);
    await click('#bcMonthView');
    await click('#btnMemoNav');
    await click('.tab[data-tab="schedule"]');
    await click('#btnCalendar');
    assert.equal(await js(`$('boardCalendar').clientHeight > 0`), true);
    assert.equal(await js(`$('scheduleList').clientHeight`), 0);
    await click('#btnCalendar');
    assert.equal(await js(`$('scheduleList').clientHeight > 0`), true);
  } finally {
    board.destroy();
  }
}

app.whenReady().then(checkBoard).then(() => {
  console.log('Pet board: resting layout, hover, tooltip, IPC actions, safe text, overview, dates and navigation passed');
  app.exit(0);
}).catch(error => {
  console.error(String(error), error.stack?.split('\n').find(line => line.includes('pet-board-visual.electron.mjs')));
  app.exit(1);
});
