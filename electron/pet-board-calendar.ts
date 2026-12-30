export const calendarStyle = `
  #boardCalendar {
    container: board-calendar / inline-size;
    --bc-line: rgb(var(--ink, 255 255 255) / .16);
    --bc-accent: var(--accent, #ff9700);
    --bc-pin: #ffce00;
  }
  body[data-light="true"] #boardCalendar { --bc-pin: #b47900; }
  .bc-wrap {
    display: grid; grid-template-columns: min(32.45%, 237px) minmax(0, 1fr);
    grid-template-rows: minmax(0, 1fr); width: 100%; height: 100%; min-height: 0;
    color: var(--secondary); font-size: 12px; user-select: none;
  }
  .bc-wrap button, #bcMonth {
    cursor: pointer; -webkit-app-region: no-drag; color: inherit; border: 0; padding: 0;
    background: transparent; font: inherit; outline-offset: -2px;
  }
  .bc-wrap button:hover, #bcMonth:hover { background: var(--surface-hover); }
  .bc-plan, .bc-main { display: flex; flex-direction: column; min-width: 0; padding: 7px 8px 7px 0; }
  .bc-plan { padding-inline: 17px 14px; contain: size; }
  .bc-heading, .bc-bar { flex: none; height: 33px; display: flex; align-items: center; }
  #bcPending, #bcGrid, #bcAgenda {
    overflow: auto; scrollbar-width: thin; scrollbar-color: var(--bc-line) transparent; -webkit-app-region: no-drag;
  }
  #bcPending { margin-top: 6px; }
  .bc-memo { height: 27px; display: flex; align-items: center; gap: 3px; font-size: 13px; }
  .bc-memo span, .bc-event { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .bc-memo button { flex: 0 0 20px; height: 22px; border-radius: 5px; }
  .bc-memo button::before {
    content: ''; display: block; width: 14px; height: 14px; margin: auto; box-sizing: border-box;
    border-radius: 50%; box-shadow: inset 0 0 0 1.5px currentColor; color: rgb(var(--ink, 255 255 255) / .56);
  }
  .bc-memo .bc-pin::before { color: var(--bc-pin); }
  .bc-empty { color: var(--faint); font-size: 11px; line-height: 27px; }
  .bc-bar { gap: 3px; padding-left: 22px; }
  .bc-bar button { width: 24px; height: 24px; border-radius: 12px; }
  #bcPrev::before, #bcNext::before, .bc-picker::after {
    display: block; content: ''; width: 5px; height: 5px; margin: auto;
    border: solid currentColor; border-width: 0 1.5px 1.5px 0; transform: translateX(2px) rotate(135deg);
  }
  #bcNext::before { transform: translateX(-2px) rotate(-45deg); }
  .bc-picker { position: relative; }
  .bc-picker::after { position: absolute; right: 3px; top: 8px; border-width: 0 1px 1px 0; transform: rotate(45deg); pointer-events: none; }
  #bcMonth { appearance: none; height: 24px; width: 68px; letter-spacing: .5px; border-radius: 4px; }
  #bcToday { width: 36px; font-size: 11px; color: var(--bc-accent); }
  .bc-bar .bc-mode { width: 36px; border: 1px solid rgb(var(--ink, 255 255 255) / .32); }
  #bcWeek { margin-left: auto; }
  .bc-mode[aria-pressed="true"] { color: var(--bc-accent); border-color: currentColor; }
  #bcWeekdays, #bcGrid { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); }
  #bcWeekdays { height: 26px; flex: none; place-items: center; font-size: 10.5px; border-top: 1px solid var(--bc-line); }
  #bcWeekdays .bc-today { color: var(--bc-accent); }
  #bcGrid { height: 292px; flex: 1 1 auto; grid-auto-rows: minmax(44px, 1fr); border-left: 1px solid var(--bc-line); }
  #bcGrid.bc-week { height: 58px; flex: 0 0 auto; }
  #bcGrid > * { border: solid var(--bc-line); border-width: 1px 1px 0 0; }
  #bcGrid > :nth-last-child(-n+7) { border-bottom-width: 1px; }
  #bcGrid button { display: flex; flex-direction: column; min-width: 0; padding: 0 6px 0 7px; overflow: hidden; }
  #bcGrid button[aria-pressed="true"] { background: rgb(255 157 0 / .12); box-shadow: inset 0 0 0 1px var(--bc-accent); }
  .bc-date { display: flex; align-items: center; justify-content: space-between; height: 25px; width: 100%; font-size: 10.5px; white-space: nowrap; }
  .bc-date b { font-size: 14px; color: var(--text); font-weight: 650; }
  .bc-date .bc-leap { letter-spacing: -.09em; font-size: .9em; }
  [aria-current="date"] .bc-date b { color: var(--bc-accent); }
  .bc-events { display: flex; gap: 2px; max-width: 100%; font-size: 10px; line-height: 15px; color: var(--text); }
  .bc-event { border-left: 2px solid var(--bc-accent); padding-left: 3px; }
  #bcAgenda { flex: 1 1 auto; height: 234px; padding: 10px 7px; }
  .bc-summary { color: var(--muted); font-size: 11px; margin-bottom: 6px; }
  .bc-detail { display: flex; align-items: baseline; gap: 9px; line-height: 1.5; padding: 4px 0; overflow-wrap: anywhere; }
  .bc-detail time { flex: none; color: var(--bc-accent); font-variant-numeric: tabular-nums; }
  .bc-detail small { flex: none; color: var(--muted); margin-left: auto; }
  @container board-calendar (max-width: 639px) {
    .bc-wrap { grid-template-columns: minmax(0, 1fr); }
    .bc-plan { display: none; }
    .bc-main { padding-left: 7px; }
  }
  @container board-calendar (max-width: 450px) {
    .bc-bar { padding-left: 0; }
    #bcGrid { grid-auto-rows: minmax(39px, 1fr); }
    #bcGrid button { padding: 0 2px; }
    .bc-date { font-size: 9px; height: 22px; }
    .bc-date b { font-size: 12px; }
  }
`;

export const calendarMarkup = `
  <div class="bc-wrap">
    <aside class="bc-plan">
      <div class="bc-heading">待规划事项</div>
      <div id="bcPending"></div>
    </aside>
    <div class="bc-main">
      <div class="bc-bar">
        <button id="bcPrev"></button>
        <span class="bc-picker"><select id="bcMonth" aria-label="选择月份"></select></span>
        <button id="bcNext"></button>
        <button id="bcToday" hidden>今天</button>
        <button id="bcWeek" class="bc-mode">周</button>
        <button id="bcMonthView" class="bc-mode">月</button>
      </div>
      <div id="bcWeekdays"></div>
      <div id="bcGrid"></div>
      <div id="bcAgenda" hidden></div>
    </div>
  </div>
`;

export const calendarScript = `
    const lunar = new Intl.DateTimeFormat('zh-CN-u-ca-chinese', { month: 'long', day: 'numeric' });
    const hasLunar = lunar.resolvedOptions().calendar === 'chinese';
    const lunarCache = new Map();
    function lunarDate(date) {
      if (!hasLunar) return ['', ''];
      const key = date.toDateString();
      if (lunarCache.has(key)) return lunarCache.get(key);
      const parts = lunar.formatToParts(date);
      const month = parts.find(p => p.type === 'month').value.replace('十一月', '冬月').replace('十二月', '腊月');
      const n = Number(parts.find(p => p.type === 'day').value);
      const day = n % 10 === 0 ? ['', '初十', '二十', '三十'][n / 10] : '初十廿'[Math.floor(n / 10)] + '十一二三四五六七八九'[n % 10];
      const label = [n === 1 ? month : day, '农历' + month + day];
      if (lunarCache.size >= 100) lunarCache.clear();
      lunarCache.set(key, label);
      return label;
    }
    const renderCalendar = (() => {
      let weekly = false;
      let cursor = null; // Follow local midnight until the user browses away from today.
      // Unrelated board syncs must not replace focused buttons or reset scrolled lists.
      const painted = new WeakMap();
      function paint(node, html) {
        if (painted.get(node) === html) return;
        node.innerHTML = html;
        painted.set(node, html);
      }

      return function renderCalendar() {
        const grid = $('bcGrid');
        if (!grid) return;
        const today = new Date();
        const date = cursor || today;
        const year = date.getFullYear(), month = date.getMonth(), day = date.getDate();
        const at = d => new Date(year, month, d, 12);
        const mondayIndex = d => (d.getDay() + 6) % 7;
        const first = weekly ? day - mondayIndex(date) : 1 - mondayIndex(at(1));
        const last = new Date(year, month + 1, 0).getDate();
        const cells = weekly ? 7 : Math.ceil((last - first + 1) / 7) * 7;
        const isToday = d => d.toDateString() === today.toDateString();
        function go(d) {
          cursor = isToday(d) ? null : d;
          grid.scrollTop = $('bcAgenda').scrollTop = 0;
          renderCalendar();
        }
        function goMonth(m) {
          const end = new Date(year, m + 1, 0).getDate();
          go(new Date(year, m, Math.min(end, day), 12));
        }
        const picker = $('bcMonth');
        if (picker.dataset.year !== String(year)) {
          picker.dataset.year = year;
          picker.innerHTML = Array.from({ length: 36 }, (_, i) => {
            const label = (year - 1 + Math.floor(i / 12)) + '-' + String(i % 12 + 1).padStart(2, '0');
            return '<option value="' + (i - 12) + '">' + label + '</option>';
          }).join('');
        }
        if (picker.value !== String(month)) picker.value = String(month);
        picker.onchange = () => goMonth(Number(picker.value));
        $('bcPrev').title = weekly ? '上一周' : '上个月';
        $('bcNext').title = weekly ? '下一周' : '下个月';
        $('bcPrev').onclick = () => weekly ? go(at(day - 7)) : goMonth(month - 1);
        $('bcNext').onclick = () => weekly ? go(at(day + 7)) : goMonth(month + 1);
        $('bcToday').hidden = isToday(date);
        $('bcToday').onclick = () => go(new Date());
        $('bcWeek').setAttribute('aria-pressed', String(weekly));
        $('bcMonthView').setAttribute('aria-pressed', String(!weekly));
        $('bcWeek').onclick = () => { weekly = true; renderCalendar(); };
        $('bcMonthView').onclick = () => { weekly = false; renderCalendar(); };

        const byDay = new Map();
        function add(ts, title, source) {
          if (!Number.isFinite(ts)) return;
          const key = new Date(ts).toDateString();
          if (!byDay.has(key)) byDay.set(key, []);
          byDay.get(key).push({ ts, title: escapeHtml(title), source });
        }
        for (const task of payload?.scheduledTasks || []) {
          if (!task.enabled || task.status !== 'active') continue;
          const source = sourceForTask(task);
          if (scheduleFilter === 'all' || scheduleFilter === source) {
            add(task.nextRunAt, task.title, source === 'assistant' ? '个人助手' : '微信');
          }
        }
        const pending = [];
        for (const memo of payload?.memos || []) {
          if (memo.done) continue;
          if (memo.remindAt) {
            if (scheduleFilter === 'all') add(memo.remindAt, memo.title, '便签');
          } else {
            const title = escapeHtml(memo.title);
            pending.push('<div class="bc-memo"><button class="' + (memo.pinned ? 'bc-pin' : '') +
              '" data-bc-memo="' + escapeHtml(memo.id) + '" aria-label="完成：' + title + '" title="完成"></button>' +
              '<span title="' + title + '">' + title + '</span></div>');
          }
        }
        paint($('bcPending'), pending.join('') || '<div class="bc-empty">暂无待规划事项</div>');
        $('bcPending').onclick = event => {
          const button = event.target.closest('[data-bc-memo]');
          if (button) bridge.toggleMemoDone(button.dataset.bcMemo, true);
        };

        let html = '', agenda = '', todayColumn = -1;
        grid.classList.toggle('bc-week', weekly);
        $('bcAgenda').hidden = !weekly;
        for (let i = 0; i < cells; i++) {
          const d = at(first + i);
          if (!weekly && d.getMonth() !== month) { html += '<span></span>'; continue; }
          const current = isToday(d), selected = weekly && d.toDateString() === date.toDateString();
          if (current) todayColumn = i % 7;
          const [label, full] = lunarDate(d);
          const summary = (current ? '今天 · ' : '') + (d.getMonth() + 1) + '月' + d.getDate() + '日  ' + full;
          const items = (byDay.get(d.toDateString()) || []).sort((a, b) => a.ts - b.ts);
          const hint = summary + items.map(t => '&#10;' + fmtTime(t.ts) + ' ' + t.title).join('');
          html += '<button data-bc-day="' + d.getTime() + '" title="' + hint + '"' +
            (current ? ' aria-current="date"' : '') + (selected ? ' aria-pressed="true"' : '') + '>' +
            '<span class="bc-date"><b>' + d.getDate() + '</b>' + (label.length > 2 ? '<span class="bc-leap">' + label + '</span>' : label) + '</span>' +
            (items.length ? '<span class="bc-events"><span class="bc-event">' + items[0].title + '</span>' +
              (items.length > 1 ? '+' + (items.length - 1) : '') + '</span>' : '') + '</button>';
          if (selected) {
            agenda = '<div class="bc-summary">' + summary + '</div>' + (items.map(t =>
              '<div class="bc-detail"><time>' + fmtTime(t.ts) + '</time><span>' + t.title + '</span><small>' + t.source + '</small></div>'
            ).join('') || '<div class="bc-empty">当天暂无日程</div>');
          }
        }
        paint($('bcWeekdays'), [...'一二三四五六天'].map((name, i) =>
          '<span class="' + (todayColumn === i ? 'bc-today' : '') + '">' + name + '</span>').join(''));
        paint(grid, html);
        paint($('bcAgenda'), agenda);
        grid.onclick = event => {
          const button = event.target.closest('[data-bc-day]');
          if (!button) return;
          weekly = true;
          go(new Date(Number(button.dataset.bcDay)));
        };
      };
    })();
`;
