// Custom YYNote-grade Reminder Picker: 2x3 quick presets, Monday-start mini calendar,
// time quick chips, clean HH:MM steppers, repeat rule pills, and overdue snooze row.
export const reminderStyle = `
  .rp-backdrop {
    position: fixed;
    inset: 0;
    z-index: 120;
    display: grid;
    place-items: center;
    padding: 8px;
    background: rgb(0 0 0 / .42);
    -webkit-app-region: no-drag;
    text-shadow: none;
  }
  .rp-backdrop[hidden] { display: none; }
  .rp-card {
    width: min(312px, calc(100vw - 16px));
    max-height: calc(100vh - 16px);
    display: flex;
    flex-direction: column;
    overflow: hidden;
    border-radius: 12px;
    border: 1px solid var(--line-strong);
    background: var(--popover);
    color: var(--text);
    box-shadow: 0 14px 36px rgb(0 0 0 / .36);
    font-size: 12px;
  }
  .rp-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 10px 12px 8px;
    border-bottom: 1px solid var(--line);
    flex-shrink: 0;
  }
  .rp-head-info { min-width: 0; flex: 1; }
  .rp-title { font-size: 13px; font-weight: 600; color: var(--text); line-height: 1.25; }
  .rp-preview {
    margin-top: 2px;
    font-size: 11px;
    color: var(--accent);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    font-variant-numeric: tabular-nums;
  }
  .rp-close {
    width: 24px;
    height: 24px;
    display: grid;
    place-items: center;
    border: 0;
    border-radius: 6px;
    background: transparent;
    color: var(--muted);
    cursor: pointer;
    font-size: 16px;
    line-height: 1;
    flex-shrink: 0;
  }
  .rp-close:hover { background: var(--surface-hover); color: var(--text); }

  .rp-body {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    padding: 10px 12px;
    display: flex;
    flex-direction: column;
    gap: 10px;
    scrollbar-width: thin;
    scrollbar-color: var(--line-strong) transparent;
  }
  .rp-section-label {
    font-size: 10.5px;
    font-weight: 600;
    color: var(--muted);
    margin-bottom: 5px;
  }

  .rp-overdue-row {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 6px 8px;
    border-radius: 8px;
    background: var(--danger-soft);
    border: 1px solid rgb(255 110 110 / .24);
  }
  .rp-overdue-row[hidden] { display: none; }
  .rp-overdue-tag {
    font-size: 11px;
    font-weight: 600;
    color: var(--danger);
    white-space: nowrap;
    margin-right: auto;
  }
  .rp-snooze-btn {
    height: 24px;
    padding: 0 8px;
    border: 1px solid rgb(255 110 110 / .32);
    border-radius: 99px;
    background: transparent;
    color: var(--text);
    cursor: pointer;
    font-size: 11px;
    white-space: nowrap;
  }
  .rp-snooze-btn:hover { background: rgb(255 110 110 / .22); }

  .rp-presets {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 5px;
  }
  .rp-preset {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 1px;
    padding: 6px 7px;
    border: 1px solid var(--line-strong);
    border-radius: 7px;
    background: transparent;
    color: var(--text);
    cursor: pointer;
    text-align: left;
    min-width: 0;
  }
  .rp-preset:hover { background: var(--surface-hover); border-color: var(--accent); }
  .rp-preset[aria-pressed="true"] {
    background: rgb(255 151 0 / .16);
    border-color: var(--accent);
  }
  .rp-preset-name { font-size: 11.5px; font-weight: 550; white-space: nowrap; }
  .rp-preset-time {
    font-size: 10px;
    color: var(--muted);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .rp-cal {
    padding: 8px;
    border-radius: 8px;
    border: 1px solid var(--line);
    background: rgb(var(--ink) / .03);
  }
  .rp-cal-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 6px;
  }
  .rp-cal-month {
    font-size: 12px;
    font-weight: 600;
    color: var(--text);
    font-variant-numeric: tabular-nums;
  }
  .rp-cal-nav { display: flex; align-items: center; gap: 2px; }
  .rp-cal-btn {
    height: 22px;
    min-width: 22px;
    padding: 0 5px;
    border: 0;
    border-radius: 5px;
    background: transparent;
    color: var(--secondary);
    cursor: pointer;
    font-size: 11.5px;
  }
  .rp-cal-btn:hover { background: var(--surface-hover); color: var(--text); }
  .rp-cal-weekdays, .rp-cal-grid {
    display: grid;
    grid-template-columns: repeat(7, minmax(0, 1fr));
    gap: 2px;
    text-align: center;
  }
  .rp-cal-weekdays {
    font-size: 10px;
    color: var(--muted);
    margin-bottom: 3px;
  }
  .rp-cal-day {
    height: 24px;
    border: 0;
    border-radius: 6px;
    background: transparent;
    color: var(--text);
    cursor: pointer;
    font-size: 11.5px;
    font-variant-numeric: tabular-nums;
    padding: 0;
  }
  .rp-cal-day:hover { background: var(--surface-hover); }
  .rp-cal-day.outside { color: var(--faint); opacity: .45; }
  .rp-cal-day.past { opacity: .42; }
  .rp-cal-day.today { box-shadow: inset 0 0 0 1px var(--accent); color: var(--accent); font-weight: 600; }
  .rp-cal-day.selected {
    background: var(--accent);
    color: var(--check-ink);
    font-weight: 650;
    opacity: 1;
    box-shadow: none;
  }

  .rp-time-chips {
    display: grid;
    grid-template-columns: repeat(6, minmax(0, 1fr));
    gap: 4px;
    margin-bottom: 7px;
  }
  .rp-time-chip {
    height: 24px;
    padding: 0;
    border: 1px solid var(--line);
    border-radius: 5px;
    background: transparent;
    color: var(--secondary);
    cursor: pointer;
    font-size: 10.5px;
    font-variant-numeric: tabular-nums;
  }
  .rp-time-chip:hover { border-color: var(--accent); color: var(--text); }
  .rp-time-chip[aria-pressed="true"] {
    background: rgb(255 151 0 / .16);
    border-color: var(--accent);
    color: var(--accent);
    font-weight: 600;
  }

  .rp-stepper-row {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
  }
  .rp-stepper {
    display: inline-flex;
    align-items: center;
    border: 1px solid var(--line-strong);
    border-radius: 7px;
    overflow: hidden;
    background: rgb(var(--ink) / .04);
  }
  .rp-step-btn {
    width: 26px;
    height: 28px;
    border: 0;
    background: transparent;
    color: var(--secondary);
    cursor: pointer;
    font-size: 14px;
    line-height: 1;
  }
  .rp-step-btn:hover { background: var(--surface-hover); color: var(--text); }
  .rp-time-input {
    width: 34px;
    height: 28px;
    border: 0;
    background: transparent;
    color: var(--text);
    text-align: center;
    font-size: 13.5px;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    padding: 0;
  }
  .rp-time-input:focus { outline: none; background: var(--surface-hover); }
  .rp-colon { font-size: 14px; font-weight: 650; color: var(--muted); }

  .rp-repeat-pills {
    display: flex;
    flex-wrap: wrap;
    gap: 5px;
  }
  .rp-repeat-pill {
    height: 25px;
    padding: 0 9px;
    border: 1px solid var(--line-strong);
    border-radius: 99px;
    background: transparent;
    color: var(--secondary);
    cursor: pointer;
    font-size: 11px;
  }
  .rp-repeat-pill:hover { border-color: var(--accent); color: var(--text); }
  .rp-repeat-pill[aria-pressed="true"] {
    background: rgb(255 151 0 / .16);
    border-color: var(--accent);
    color: var(--accent);
    font-weight: 600;
  }

  .rp-error {
    padding: 0 12px 6px;
    font-size: 11px;
    color: var(--danger);
  }
  .rp-error[hidden] { display: none; }

  .rp-foot {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 8px 12px 10px;
    border-top: 1px solid var(--line);
    flex-shrink: 0;
  }
  .rp-foot-spacer { flex: 1; }
  .rp-btn {
    height: 28px;
    padding: 0 11px;
    border: 1px solid var(--line-strong);
    border-radius: 6px;
    background: transparent;
    color: var(--secondary);
    cursor: pointer;
    font-size: 12px;
  }
  .rp-btn:hover { background: var(--surface-hover); color: var(--text); }
  .rp-btn.danger { color: var(--danger); border-color: rgb(255 110 110 / .35); }
  .rp-btn.danger:hover { background: var(--danger-soft); }
  .rp-btn.primary {
    border-color: var(--accent);
    background: var(--accent);
    color: var(--check-ink);
    font-weight: 600;
  }
  .rp-btn.primary:hover { filter: brightness(1.07); }
`;

export const reminderMarkup = `
  <div id="reminderPicker" class="rp-backdrop" role="dialog" aria-modal="true" aria-label="设置提醒" hidden>
    <div class="rp-card">
      <div class="rp-head">
        <div class="rp-head-info">
          <div class="rp-title">设置提醒</div>
          <div class="rp-preview" id="rpPreview"></div>
        </div>
        <button type="button" class="rp-close" id="rpClose" aria-label="关闭提醒选择器">×</button>
      </div>
      <div class="rp-body">
        <div class="rp-overdue-row" id="rpOverdueRow" hidden>
          <span class="rp-overdue-tag">已过期</span>
          <button type="button" class="rp-snooze-btn" data-rp-snooze="10">推迟 10m</button>
          <button type="button" class="rp-snooze-btn" data-rp-snooze="30">推迟 30m</button>
        </div>

        <div>
          <div class="rp-section-label">快捷时间</div>
          <div class="rp-presets" id="rpPresets"></div>
        </div>

        <div>
          <div class="rp-section-label">选择日期</div>
          <div class="rp-cal">
            <div class="rp-cal-head">
              <span class="rp-cal-month" id="rpMonthLabel"></span>
              <div class="rp-cal-nav">
                <button type="button" class="rp-cal-btn" id="rpTodayBtn">今天</button>
                <button type="button" class="rp-cal-btn" id="rpPrevMonth" aria-label="上个月">‹</button>
                <button type="button" class="rp-cal-btn" id="rpNextMonth" aria-label="下个月">›</button>
              </div>
            </div>
            <div class="rp-cal-weekdays">
              <span>一</span><span>二</span><span>三</span><span>四</span><span>五</span><span>六</span><span>日</span>
            </div>
            <div class="rp-cal-grid" id="rpCalGrid"></div>
          </div>
        </div>

        <div>
          <div class="rp-section-label">选择时间</div>
          <div class="rp-time-chips" id="rpTimeChips">
            <button type="button" class="rp-time-chip" data-rp-time="09:00">09:00</button>
            <button type="button" class="rp-time-chip" data-rp-time="12:00">12:00</button>
            <button type="button" class="rp-time-chip" data-rp-time="14:00">14:00</button>
            <button type="button" class="rp-time-chip" data-rp-time="18:00">18:00</button>
            <button type="button" class="rp-time-chip" data-rp-time="20:00">20:00</button>
            <button type="button" class="rp-time-chip" data-rp-time="21:00">21:00</button>
          </div>
          <div class="rp-stepper-row">
            <div class="rp-stepper">
              <button type="button" class="rp-step-btn" id="rpHourDec" aria-label="减少小时">−</button>
              <input type="text" class="rp-time-input" id="rpHour" inputmode="numeric" maxlength="2" aria-label="小时" />
              <button type="button" class="rp-step-btn" id="rpHourInc" aria-label="增加小时">+</button>
            </div>
            <span class="rp-colon">:</span>
            <div class="rp-stepper">
              <button type="button" class="rp-step-btn" id="rpMinDec" aria-label="减少分钟">−</button>
              <input type="text" class="rp-time-input" id="rpMinute" inputmode="numeric" maxlength="2" aria-label="分钟" />
              <button type="button" class="rp-step-btn" id="rpMinInc" aria-label="增加分钟">+</button>
            </div>
          </div>
        </div>

        <div>
          <div class="rp-section-label">重复规则</div>
          <div class="rp-repeat-pills" id="rpRepeatPills">
            <button type="button" class="rp-repeat-pill" data-rp-repeat="none">不重复</button>
            <button type="button" class="rp-repeat-pill" data-rp-repeat="daily">每天</button>
            <button type="button" class="rp-repeat-pill" data-rp-repeat="weekdays">工作日</button>
            <button type="button" class="rp-repeat-pill" data-rp-repeat="weekly">每周</button>
            <button type="button" class="rp-repeat-pill" data-rp-repeat="monthly">每月</button>
          </div>
        </div>
      </div>
      <div class="rp-error" id="rpError" hidden></div>
      <div class="rp-foot">
        <button type="button" class="rp-btn danger" id="rpClear" hidden>清除提醒</button>
        <div class="rp-foot-spacer"></div>
        <button type="button" class="rp-btn" id="rpCancel">取消</button>
        <button type="button" class="rp-btn primary" id="rpConfirm">确定</button>
      </div>
    </div>
  </div>
`;

export const reminderScript = String.raw`
    const REPEAT_LABELS = {
      none: "不重复",
      daily: "每天",
      weekdays: "工作日",
      weekly: "每周",
      monthly: "每月",
    };

    function formatRemindSummary(ts, repeat) {
      if (!ts) return "";
      const rep = repeat && repeat !== "none" && REPEAT_LABELS[repeat] ? " · " + REPEAT_LABELS[repeat] : "";
      return fmtDue(ts) + rep;
    }

    const reminderPicker = (() => {
      const root = $("reminderPicker");
      const previewEl = $("rpPreview");
      const overdueRow = $("rpOverdueRow");
      const presetsEl = $("rpPresets");
      const monthLabelEl = $("rpMonthLabel");
      const calGridEl = $("rpCalGrid");
      const hourInput = $("rpHour");
      const minInput = $("rpMinute");
      const errorEl = $("rpError");
      const clearBtn = $("rpClear");

      let ctx = null;
      let viewYear = 2026;
      let viewMonth = 0;
      let selYear = 2026;
      let selMonth = 0;
      let selDay = 1;
      let selHour = 9;
      let selMin = 0;
      let selRepeat = "none";
      let activePresetKey = "";
      let currentPresets = [];

      function pad2(n) { return String(n).padStart(2, "0"); }

      function nextHalfHourDate() {
        const d = new Date();
        d.setSeconds(0, 0);
        const mins = d.getMinutes();
        const add = mins < 30 ? (30 - mins) : (60 - mins);
        d.setMinutes(mins + add);
        return d;
      }

      function computePresets() {
        const now = new Date();
        const nowMs = now.getTime();
        const pastTonightCutoff = now.getHours() > 19 || (now.getHours() === 19 && now.getMinutes() >= 45);

        const plus30 = new Date(nowMs + 30 * 60_000);
        plus30.setSeconds(0, 0);
        const plus60 = new Date(nowMs + 60 * 60_000);
        plus60.setSeconds(0, 0);

        const tonight = new Date(now);
        tonight.setHours(20, 0, 0, 0);

        const tom9 = new Date(now);
        tom9.setDate(tom9.getDate() + 1);
        tom9.setHours(9, 0, 0, 0);

        const tom14 = new Date(now);
        tom14.setDate(tom14.getDate() + 1);
        tom14.setHours(14, 0, 0, 0);

        const tom20 = new Date(now);
        tom20.setDate(tom20.getDate() + 1);
        tom20.setHours(20, 0, 0, 0);

        const nextMon = new Date(now);
        const dow = nextMon.getDay(); // 0 Sun .. 6 Sat
        const daysToMon = dow === 1 ? 7 : ((8 - dow) % 7 || 7);
        nextMon.setDate(nextMon.getDate() + daysToMon);
        nextMon.setHours(9, 0, 0, 0);

        const items = [
          { key: "30m", name: "30分钟后", date: plus30, sub: fmtTime(plus30.getTime()) },
          { key: "1h", name: "1小时后", date: plus60, sub: fmtTime(plus60.getTime()) },
        ];
        if (!pastTonightCutoff) {
          items.push({ key: "tonight", name: "今晚 20:00", date: tonight, sub: "今天 20:00" });
          items.push({ key: "tom9", name: "明天 09:00", date: tom9, sub: fmtDate(tom9.getTime()) + " 09:00" });
          items.push({ key: "tom14", name: "明天 14:00", date: tom14, sub: fmtDate(tom14.getTime()) + " 14:00" });
        } else {
          items.push({ key: "tom9", name: "明天 09:00", date: tom9, sub: fmtDate(tom9.getTime()) + " 09:00" });
          items.push({ key: "tom14", name: "明天 14:00", date: tom14, sub: fmtDate(tom14.getTime()) + " 14:00" });
          items.push({ key: "tom20", name: "明天 20:00", date: tom20, sub: fmtDate(tom20.getTime()) + " 20:00" });
        }
        items.push({ key: "nextMon", name: "下周一 09:00", date: nextMon, sub: fmtDate(nextMon.getTime()) + " 09:00" });
        return items;
      }

      function selectedTimestamp() {
        return new Date(selYear, selMonth, selDay, selHour, selMin, 0, 0).getTime();
      }

      function setFromDate(d, presetKey = "") {
        selYear = d.getFullYear();
        selMonth = d.getMonth();
        selDay = d.getDate();
        selHour = d.getHours();
        selMin = d.getMinutes();
        viewYear = selYear;
        viewMonth = selMonth;
        activePresetKey = presetKey;
        errorEl.hidden = true;
      }

      function paintPresets() {
        presetsEl.replaceChildren();
        currentPresets.forEach((p) => {
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "rp-preset";
          btn.dataset.rpPreset = p.key;
          btn.setAttribute("aria-pressed", String(activePresetKey === p.key));
          const name = document.createElement("span");
          name.className = "rp-preset-name";
          name.textContent = p.name;
          const time = document.createElement("span");
          time.className = "rp-preset-time";
          time.textContent = p.sub;
          btn.append(name, time);
          btn.onclick = () => {
            setFromDate(p.date, p.key);
            renderAllFields();
          };
          presetsEl.append(btn);
        });
      }

      function paintCalendar() {
        monthLabelEl.textContent = viewYear + "年 " + (viewMonth + 1) + "月";
        calGridEl.replaceChildren();
        const firstDay = new Date(viewYear, viewMonth, 1);
        const startOffset = (firstDay.getDay() + 6) % 7; // Monday = 0
        const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
        const totalCells = Math.ceil((startOffset + daysInMonth) / 7) * 7;

        const today = new Date();
        const todayStart = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();

        for (let i = 0; i < totalCells; i++) {
          const d = new Date(viewYear, viewMonth, 1 - startOffset + i);
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "rp-cal-day";
          btn.textContent = String(d.getDate());
          const dYear = d.getFullYear();
          const dMonth = d.getMonth();
          const dDay = d.getDate();
          const dStart = new Date(dYear, dMonth, dDay).getTime();
          if (dMonth !== viewMonth) btn.classList.add("outside");
          if (dStart < todayStart) btn.classList.add("past");
          if (dStart === todayStart) btn.classList.add("today");
          if (dYear === selYear && dMonth === selMonth && dDay === selDay) {
            btn.classList.add("selected");
            btn.setAttribute("aria-pressed", "true");
          }
          btn.onclick = () => {
            selYear = dYear;
            selMonth = dMonth;
            selDay = dDay;
            viewYear = dYear;
            viewMonth = dMonth;
            activePresetKey = "";
            errorEl.hidden = true;
            renderAllFields();
          };
          calGridEl.append(btn);
        }
      }

      function paintTimeAndRepeat() {
        hourInput.value = pad2(selHour);
        minInput.value = pad2(selMin);
        const hhmm = pad2(selHour) + ":" + pad2(selMin);
        $("rpTimeChips").querySelectorAll(".rp-time-chip").forEach((chip) => {
          chip.setAttribute("aria-pressed", String(chip.dataset.rpTime === hhmm));
        });
        $("rpRepeatPills").querySelectorAll(".rp-repeat-pill").forEach((pill) => {
          pill.setAttribute("aria-pressed", String(pill.dataset.rpRepeat === selRepeat));
        });
        previewEl.textContent = formatRemindSummary(selectedTimestamp(), selRepeat);
      }

      function renderAllFields() {
        paintPresets();
        paintCalendar();
        paintTimeAndRepeat();
      }

      function open(options) {
        ctx = options || {};
        currentPresets = computePresets();
        const existing = Number.isFinite(ctx.remindAt) ? ctx.remindAt : null;
        const isOverdue = Boolean(existing && existing <= Date.now());
        overdueRow.hidden = !(ctx.allowSnooze && isOverdue);
        clearBtn.hidden = !existing;
        selRepeat = REPEAT_LABELS[ctx.repeat] ? ctx.repeat : "none";
        if (existing && !isOverdue) {
          setFromDate(new Date(existing), "");
        } else {
          setFromDate(nextHalfHourDate(), "");
        }
        errorEl.hidden = true;
        renderAllFields();
        root.hidden = false;
        $("rpConfirm").focus({ preventScroll: true });
      }

      function close(restoreFocus = true) {
        if (root.hidden) return;
        const target = ctx?.returnFocusTo;
        ctx = null;
        root.hidden = true;
        errorEl.hidden = true;
        if (restoreFocus && target && target.isConnected) {
          target.focus({ preventScroll: true });
        }
      }

      function commitConfirm() {
        const h = parseInt(hourInput.value, 10);
        const m = parseInt(minInput.value, 10);
        if (Number.isFinite(h)) selHour = Math.max(0, Math.min(23, h));
        if (Number.isFinite(m)) selMin = Math.max(0, Math.min(59, m));
        hourInput.value = pad2(selHour);
        minInput.value = pad2(selMin);
        const ts = selectedTimestamp();
        if (!Number.isFinite(ts) || ts <= Date.now()) {
          errorEl.textContent = "请选择晚于当前时间的提醒";
          errorEl.hidden = false;
          return;
        }
        const cb = ctx?.onSave;
        const rep = selRepeat;
        close(true);
        if (cb) cb({ remindAt: ts, repeat: rep });
      }

      $("rpClose").onclick = () => close(true);
      $("rpCancel").onclick = () => close(true);
      root.addEventListener("pointerdown", (event) => {
        if (event.target === root) close(true);
      });
      $("rpClear").onclick = () => {
        const cb = ctx?.onSave;
        close(true);
        if (cb) cb({ remindAt: null, repeat: "none" });
      };
      $("rpConfirm").onclick = () => commitConfirm();

      overdueRow.querySelectorAll("[data-rp-snooze]").forEach((btn) => {
        btn.onclick = () => {
          const mins = Number(btn.dataset.rpSnooze);
          const onSnooze = ctx?.onSnooze;
          const onSave = ctx?.onSave;
          const rep = selRepeat;
          close(true);
          if (onSnooze) onSnooze(mins);
          else if (onSave) onSave({ remindAt: Date.now() + mins * 60_000, repeat: rep });
        };
      });

      $("rpPrevMonth").onclick = () => {
        if (viewMonth === 0) { viewYear -= 1; viewMonth = 11; }
        else viewMonth -= 1;
        paintCalendar();
      };
      $("rpNextMonth").onclick = () => {
        if (viewMonth === 11) { viewYear += 1; viewMonth = 0; }
        else viewMonth += 1;
        paintCalendar();
      };
      $("rpTodayBtn").onclick = () => {
        const t = new Date();
        selYear = viewYear = t.getFullYear();
        selMonth = viewMonth = t.getMonth();
        selDay = t.getDate();
        activePresetKey = "";
        errorEl.hidden = true;
        renderAllFields();
      };

      $("rpTimeChips").addEventListener("click", (event) => {
        const chip = event.target.closest("[data-rp-time]");
        if (!chip) return;
        const [hh, mm] = chip.dataset.rpTime.split(":").map(Number);
        selHour = hh;
        selMin = mm;
        activePresetKey = "";
        errorEl.hidden = true;
        paintPresets();
        paintTimeAndRepeat();
      });

      function stepHour(delta) {
        selHour = (selHour + delta + 24) % 24;
        activePresetKey = "";
        errorEl.hidden = true;
        paintPresets();
        paintTimeAndRepeat();
      }
      function stepMinute(delta) {
        let total = selHour * 60 + selMin + delta;
        total = ((total % 1440) + 1440) % 1440;
        selHour = Math.floor(total / 60);
        selMin = total % 60;
        activePresetKey = "";
        errorEl.hidden = true;
        paintPresets();
        paintTimeAndRepeat();
      }
      $("rpHourDec").onclick = () => stepHour(-1);
      $("rpHourInc").onclick = () => stepHour(1);
      $("rpMinDec").onclick = () => stepMinute(-5);
      $("rpMinInc").onclick = () => stepMinute(5);

      hourInput.onchange = () => {
        const n = parseInt(hourInput.value, 10);
        selHour = Number.isFinite(n) ? Math.max(0, Math.min(23, n)) : selHour;
        activePresetKey = "";
        errorEl.hidden = true;
        paintPresets();
        paintTimeAndRepeat();
      };
      minInput.onchange = () => {
        const n = parseInt(minInput.value, 10);
        selMin = Number.isFinite(n) ? Math.max(0, Math.min(59, n)) : selMin;
        activePresetKey = "";
        errorEl.hidden = true;
        paintPresets();
        paintTimeAndRepeat();
      };

      $("rpRepeatPills").addEventListener("click", (event) => {
        const pill = event.target.closest("[data-rp-repeat]");
        if (!pill) return;
        selRepeat = pill.dataset.rpRepeat;
        paintTimeAndRepeat();
      });

      root.addEventListener("keydown", (event) => {
        if (event.key === "Enter" && !event.isComposing && event.target.tagName !== "BUTTON") {
          event.preventDefault();
          commitConfirm();
        }
      });

      return {
        open,
        close,
        isOpen: () => !root.hidden,
      };
    })();
`;
