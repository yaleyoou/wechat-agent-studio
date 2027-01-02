export const memoHeader = `
  <div class="memo-list-head">
    <button type="button" id="btnMemoNav" class="memo-list-nav memo-head-ctrl" aria-label="导航" aria-expanded="false" title="切换日程 / 计时">
      <svg viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="m2 7.8 4.2 4.2L2 16.2M10.5 4.5H22M10.5 12H22M10.5 19.5H22"/>
      </svg>
    </button>
    <button type="button" id="btnBoardEmoji" class="board-emoji-btn" aria-label="设置便签图标" aria-haspopup="dialog" title="点击修改图标">
      <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <circle cx="12" cy="12" r="9"/>
        <path d="M8.5 14.5s1.3 2 3.5 2 3.5-2 3.5-2"/>
        <circle cx="9" cy="10" r="1" fill="currentColor" stroke="none"/>
        <circle cx="15" cy="10" r="1" fill="currentColor" stroke="none"/>
      </svg>
    </button>
    <div class="memo-title-slot">
      <button type="button" id="boardTitle" class="memo-list-name" title="点击编辑标题">个人便签</button>
      <input type="text" id="boardTitleInput" class="board-title-input hidden" maxlength="32" aria-label="编辑便签标题" autocomplete="off" />
    </div>
    <div class="memo-head-drag" aria-hidden="true"></div>
    <button type="button" id="btnMemoSearch" class="memo-head-ctrl" aria-label="搜索筛选" aria-pressed="false" title="筛选便签 (⌘F / /)">
      <svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" aria-hidden="true">
        <circle cx="7" cy="7" r="4.6"/><path d="m10.8 10.8 3 3"/>
      </svg>
    </button>
    <button type="button" id="btnMemoMenu" class="memo-list-menu memo-head-ctrl" aria-controls="memoList" aria-pressed="false" title="切换已归档便签">归档</button>
    <button type="button" id="btnMemoMain" class="memo-head-ctrl" aria-label="主工作台" title="前往主工作台对话">
      <svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M6 3.5h6.5V10M12.5 3.5 5 11"/>
        <path d="M10.5 12.5H4a1 1 0 0 1-1-1V5.5"/>
      </svg>
    </button>
    <button type="button" id="btnMemoSettings" class="memo-list-settings memo-head-ctrl" aria-label="设置" aria-expanded="false" title="透明度、字号与窗口设置">
      <svg viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.9" aria-hidden="true">
        <path d="M9.6 3.3a2.45 2.45 0 0 1 4.8 0 3 3 0 0 0 3.93 2.27 2.45 2.45 0 0 1 2.4 4.16 3 3 0 0 0 0 4.54 2.45 2.45 0 0 1-2.4 4.16 3 3 0 0 0-3.93 2.27 2.45 2.45 0 0 1-4.8 0 3 3 0 0 0-3.93-2.27 2.45 2.45 0 0 1-2.4-4.16 3 3 0 0 0 0-4.54 2.45 2.45 0 0 1 2.4-4.16A3 3 0 0 0 9.6 3.3Z"/>
        <circle cx="12" cy="12" r="3.3"/>
      </svg>
    </button>
  </div>`;

export const memoDetailMarkup = `
  <section id="memoDetailSheet" class="memo-detail-sheet" aria-label="便签详情" hidden>
    <div class="detail-head">
      <button type="button" id="btnDetailBack" class="detail-back">← 返回</button>
      <div class="detail-head-actions">
        <button type="button" id="btnDetailDone" class="detail-head-btn" aria-pressed="false">○ 完成</button>
        <button type="button" id="btnDetailPin" class="detail-head-btn" aria-pressed="false">↑ 置顶</button>
        <button type="button" id="btnDetailDelete" class="detail-head-btn danger">删除</button>
      </div>
    </div>
    <div class="detail-body">
      <div class="detail-title-row">
        <button type="button" id="btnDetailEmoji" class="detail-emoji-btn" aria-label="选择便签图标" title="点击选择图标"></button>
        <input type="text" id="detailTitleInput" class="detail-title-input" placeholder="便签标题…" autocomplete="off" />
      </div>
      <textarea id="detailContentInput" class="detail-content-input" placeholder="写下详细内容、待办步骤或长笔记…"></textarea>
      <div class="detail-meta-card">
        <button type="button" id="btnDetailRemind" class="detail-remind-btn">
          <svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M12.5 5.8a4.5 4.5 0 1 0-9 0c0 4.2-1.5 5.4-1.5 5.4h12s-1.5-1.2-1.5-5.4"/>
            <path d="M9.3 13.5a1.5 1.5 0 0 1-2.6 0"/>
          </svg>
          <span id="detailRemindLabel">添加提醒与重复…</span>
        </button>
        <button type="button" id="btnDetailRemindClear" class="detail-remind-clear" aria-label="清除提醒" title="清除提醒" hidden>×</button>
      </div>
      <div class="detail-colors-row">
        <span class="detail-meta-label">颜色标记</span>
        <div class="detail-colors" id="detailColors"></div>
      </div>
    </div>
    <div class="detail-foot">
      <span id="detailSaveStatus" class="detail-status"></span>
      <button type="button" id="btnDetailSave" class="detail-save-btn">保存 <kbd>⌘S</kbd></button>
    </div>
  </section>`;

export const memoPopoverStyle = "";

export const memoScript = String.raw`
    const MEMO_COLORS = [
      ["default", "无标签", "transparent"],
      ["amber", "琥珀", "#fbbf24"],
      ["sky", "天空", "#38bdf8"],
      ["emerald", "翡翠", "#34d399"],
      ["rose", "玫瑰", "#fb7185"],
      ["violet", "紫罗兰", "#a78bfa"],
    ];
    const MEMO_COLOR_MAP = new Map(MEMO_COLORS.map(([k, label, hex]) => [k, [label, hex]]));

    const CURATED_EMOJIS = [
      "📝", "✨", "🎯", "🔥", "💡",
      "📌", "⚡", "🌿", "☕", "📚",
      "💻", "🎨", "🏃", "🎵", "🌙",
      "❤️", "🐱", "🍀", "🚀", "⭐",
    ];

    const SMILEY_SVG = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M8.5 14.5s1.3 2 3.5 2 3.5-2 3.5-2"/><circle cx="9" cy="10" r="1" fill="currentColor" stroke="none"/><circle cx="15" cy="10" r="1" fill="currentColor" stroke="none"/></svg>';

    function setEmojiButtonContent(button, emoji) {
      const clean = (emoji || "").trim();
      button.classList.toggle("has-emoji", Boolean(clean));
      if (clean) {
        button.textContent = clean;
      } else {
        button.innerHTML = SMILEY_SVG;
      }
    }

    function formatShortDueBadge(ts) {
      if (!ts) return "";
      const date = new Date(ts);
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const tomorrow = new Date(today);
      tomorrow.setDate(tomorrow.getDate() + 1);
      const dStart = new Date(date);
      dStart.setHours(0, 0, 0, 0);
      if (dStart.getTime() === today.getTime()) return fmtTime(ts);
      if (dStart.getTime() === tomorrow.getTime()) return "明天 " + fmtTime(ts);
      return fmtDate(ts);
    }

    // Shared 20-emoji popover used by Board Header, Compose Box, and Detail Sheet
    const emojiPicker = (() => {
      const pop = document.createElement("div");
      pop.id = "emojiPickerPop";
      pop.setAttribute("role", "dialog");
      pop.setAttribute("aria-label", "选择图标");
      pop.hidden = true;
      const grid = document.createElement("div");
      grid.className = "emoji-grid";
      const clearBtn = document.createElement("button");
      clearBtn.type = "button";
      clearBtn.className = "emoji-clear";
      clearBtn.textContent = "清空图标";
      pop.append(grid, clearBtn);
      document.body.append(pop);

      let anchor = null;
      let onPick = null;

      function positionNear(target) {
        const rect = target.getBoundingClientRect();
        const gap = 6;
        const w = pop.offsetWidth || 204;
        const h = pop.offsetHeight || 190;
        const left = Math.max(gap, Math.min(rect.left, innerWidth - w - gap));
        const below = rect.bottom + gap;
        const top = below + h + gap <= innerHeight ? below : Math.max(gap, rect.top - h - gap);
        pop.style.left = left + "px";
        pop.style.top = top + "px";
      }

      function close(restoreFocus = false) {
        if (pop.hidden) return;
        const target = anchor;
        anchor = null;
        onPick = null;
        pop.hidden = true;
        if (target) {
          target.setAttribute("aria-expanded", "false");
          if (restoreFocus && target.isConnected) target.focus({ preventScroll: true });
        }
      }

      function open(target, currentEmoji, cb) {
        if (anchor === target && !pop.hidden) {
          close(true);
          return;
        }
        close(false);
        anchor = target;
        onPick = cb;
        target.setAttribute("aria-expanded", "true");
        grid.replaceChildren();
        CURATED_EMOJIS.forEach((em) => {
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "emoji-item";
          btn.textContent = em;
          btn.setAttribute("aria-pressed", String(em === (currentEmoji || "")));
          btn.onclick = () => {
            const fn = onPick;
            close(true);
            if (fn) fn(em);
          };
          grid.append(btn);
        });
        clearBtn.onclick = () => {
          const fn = onPick;
          close(true);
          if (fn) fn("");
        };
        pop.hidden = false;
        positionNear(target);
      }

      document.addEventListener("pointerdown", (event) => {
        if (!pop.hidden && !pop.contains(event.target) && (!anchor || !anchor.contains(event.target))) {
          close(false);
        }
      }, true);
      window.addEventListener("resize", () => close(false));
      window.addEventListener("blur", () => close(false));

      return { open, close, isOpen: () => !pop.hidden };
    })();

    // Linear-grade 5-second Undo Toast with shrinking progress hairline + Cmd+Z
    const memoUndo = (() => {
      const toast = $("memoUndoToast");
      const textEl = $("memoUndoText");
      const btn = $("btnMemoUndo");
      const bar = $("memoUndoProgress");
      let currentUndo = null;
      let timer = null;

      function clear() {
        clearTimeout(timer);
        timer = null;
        currentUndo = null;
        if (toast) toast.hidden = true;
      }

      function show(message, undoFn, durationMs = 5200) {
        clearTimeout(timer);
        currentUndo = undoFn;
        if (!toast || !textEl || !bar) return;
        textEl.textContent = message;
        toast.hidden = false;
        bar.style.animation = "none";
        void bar.offsetWidth;
        bar.style.animation = "toastShrink " + durationMs + "ms linear forwards";
        timer = setTimeout(clear, durationMs);
      }

      async function trigger() {
        if (!currentUndo) return;
        const fn = currentUndo;
        clear();
        try {
          await fn();
        } catch {
          // ignore
        }
      }

      if (btn) btn.onclick = () => { void trigger(); };

      return {
        show,
        clear,
        trigger,
        hasPending: () => Boolean(currentUndo),
      };
    })();

    // Quick-search filter bar (Cmd+F or /)
    let memoSearchQuery = "";
    const memoSearch = (() => {
      const bar = $("memoSearchBar");
      const input = $("memoSearchInput");
      const btn = $("btnMemoSearch");
      const clearBtn = $("btnMemoSearchClear");

      function toggle(forceOpen) {
        const nextOpen = typeof forceOpen === "boolean" ? forceOpen : bar.hidden;
        bar.hidden = !nextOpen;
        btn.setAttribute("aria-pressed", String(nextOpen));
        if (nextOpen) {
          input.focus();
          input.select();
        } else {
          if (memoSearchQuery) {
            memoSearchQuery = "";
            input.value = "";
            renderMemos();
          }
          input.blur();
        }
      }

      btn.onclick = () => toggle();
      clearBtn.onclick = () => {
        memoSearchQuery = "";
        input.value = "";
        renderMemos();
        toggle(false);
      };
      input.addEventListener("input", () => {
        memoSearchQuery = input.value.trim().toLowerCase();
        renderMemos();
      });
      input.addEventListener("keydown", (event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          toggle(false);
        }
      });

      return { toggle, isOpen: () => !bar.hidden };
    })();

    // Natural Chinese time + repeat hint parser for quick add
    function parseSmartTimeHint(text) {
      const s = String(text || "").trim();
      if (!s) return null;
      const now = new Date();
      const nowMs = now.getTime();
      let target = null;
      let repeat = "none";

      if (/每天|每日/.test(s)) repeat = "daily";
      else if (/工作日/.test(s)) repeat = "weekdays";
      else if (/每周/.test(s)) repeat = "weekly";
      else if (/每月/.test(s)) repeat = "monthly";

      let m = s.match(/(\d{1,3})\s*分钟后/);
      if (m) {
        const mins = Number(m[1]);
        if (mins >= 1 && mins <= 720) target = new Date(nowMs + mins * 60_000);
      }
      if (!target && /半\s*个?小时后/.test(s)) {
        target = new Date(nowMs + 30 * 60_000);
      }
      if (!target && (m = s.match(/(\d{1,2})\s*个?小时后/))) {
        const hrs = Number(m[1]);
        if (hrs >= 1 && hrs <= 48) target = new Date(nowMs + hrs * 3_600_000);
      }
      if (!target && (m = s.match(/今晚\s*(\d{1,2})\s*(?:点|时|:|：)(?:(\d{1,2})|(半))?/))) {
        let h = Number(m[1]);
        const min = m[3] ? 30 : (m[2] ? Number(m[2]) : 0);
        if (h >= 1 && h <= 11) h += 12;
        if (h >= 0 && h <= 23 && min >= 0 && min <= 59) {
          const d = new Date(now);
          d.setHours(h, min, 0, 0);
          if (d.getTime() > nowMs) target = d;
        }
      }
      if (!target && (m = s.match(/(?:今天|每天|每日|工作日)\s*(上午|下午|晚上)?\s*(\d{1,2})\s*(?:点|时|:|：)(?:(\d{1,2})|(半))?/))) {
        let h = Number(m[2]);
        const min = m[4] ? 30 : (m[3] ? Number(m[3]) : 0);
        if ((m[1] === "下午" || m[1] === "晚上") && h >= 1 && h <= 11) h += 12;
        if (h >= 0 && h <= 23 && min >= 0 && min <= 59) {
          const d = new Date(now);
          d.setHours(h, min, 0, 0);
          if (d.getTime() <= nowMs && repeat !== "none") d.setDate(d.getDate() + 1);
          if (d.getTime() > nowMs) target = d;
        }
      }
      if (!target && (m = s.match(/明([天早晚])\s*(上午|下午|晚上)?\s*(\d{1,2})\s*(?:点|时|:|：)(?:(\d{1,2})|(半))?/))) {
        let h = Number(m[3]);
        const min = m[5] ? 30 : (m[4] ? Number(m[4]) : 0);
        if ((m[1] === "晚" || m[2] === "下午" || m[2] === "晚上") && h >= 1 && h <= 11) h += 12;
        if (h >= 0 && h <= 23 && min >= 0 && min <= 59) {
          const d = new Date(now);
          d.setDate(d.getDate() + 1);
          d.setHours(h, min, 0, 0);
          target = d;
        }
      }
      if (!target && /明早/.test(s)) {
        const d = new Date(now);
        d.setDate(d.getDate() + 1);
        d.setHours(9, 0, 0, 0);
        target = d;
      }
      if (!target && /今晚/.test(s)) {
        const d = new Date(now);
        d.setHours(20, 0, 0, 0);
        if (d.getTime() > nowMs + 15 * 60_000) target = d;
      }
      if (!target && (m = s.match(/下周([一二三四五六日天])(?:\s*(\d{1,2})\s*(?:点|时|:|：)(?:(\d{1,2})|(半))?)?/))) {
        const map = { "一": 1, "二": 2, "三": 3, "四": 4, "五": 5, "六": 6, "日": 0, "天": 0 };
        const wantDow = map[m[1]];
        const curDow = now.getDay();
        const daysToNextMon = curDow === 0 ? 1 : (8 - curDow);
        const offsetFromMon = wantDow === 0 ? 6 : (wantDow - 1);
        const d = new Date(now);
        d.setDate(d.getDate() + daysToNextMon + offsetFromMon);
        const h = m[2] ? Math.min(23, Number(m[2])) : 9;
        const min = m[4] ? 30 : (m[3] ? Math.min(59, Number(m[3])) : 0);
        d.setHours(h, min, 0, 0);
        target = d;
      }
      if (!target || target.getTime() <= nowMs) return null;
      target.setSeconds(0, 0);
      return { ts: target.getTime(), repeat, label: formatRemindSummary(target.getTime(), repeat) };
    }

    function renderColorDots(container, selectedColor, onSelect) {
      container.replaceChildren();
      MEMO_COLORS.forEach(([key, label, hex]) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "color-dot-btn";
        btn.dataset.color = key;
        btn.title = label;
        btn.setAttribute("aria-label", "颜色：" + label);
        btn.setAttribute("aria-pressed", String(key === (selectedColor || "default")));
        if (hex !== "transparent") btn.style.backgroundColor = hex;
        btn.onclick = () => onSelect(key);
        container.append(btn);
      });
    }

    function renderMemos() {
      updateMemoList(payload?.memos || [], showDoneMemos);
      memoDetail.syncFromPayload(payload?.memos || []);
    }

    // Board Header Title & Emoji editing
    let editingBoardTitle = false;
    function syncBoardHeader(state) {
      const emojiBtn = $("btnBoardEmoji");
      const titleBtn = $("boardTitle");
      if (emojiBtn) setEmojiButtonContent(emojiBtn, state.boardEmoji || "");
      if (titleBtn && !editingBoardTitle) {
        titleBtn.textContent = state.boardTitle || "个人便签";
      }
    }

    function startEditBoardTitle() {
      if (editingBoardTitle) return;
      editingBoardTitle = true;
      const titleBtn = $("boardTitle");
      const input = $("boardTitleInput");
      input.value = payload?.state?.boardTitle || titleBtn.textContent || "个人便签";
      titleBtn.classList.add("hidden");
      input.classList.remove("hidden");
      input.focus();
      input.select();
    }

    function finishEditBoardTitle(save) {
      if (!editingBoardTitle) return;
      editingBoardTitle = false;
      const titleBtn = $("boardTitle");
      const input = $("boardTitleInput");
      const next = input.value.trim().slice(0, 32) || "个人便签";
      input.classList.add("hidden");
      titleBtn.classList.remove("hidden");
      if (save) {
        titleBtn.textContent = next;
        bridge.setOptions({ boardTitle: next });
      } else {
        titleBtn.textContent = payload?.state?.boardTitle || "个人便签";
      }
    }

    $("boardTitle").onclick = () => startEditBoardTitle();
    $("boardTitle").ondblclick = () => startEditBoardTitle();
    $("boardTitleInput").addEventListener("keydown", (event) => {
      if (event.isComposing) return;
      if (event.key === "Enter") {
        event.preventDefault();
        finishEditBoardTitle(true);
      } else if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        finishEditBoardTitle(false);
      }
    });
    $("boardTitleInput").addEventListener("blur", () => finishEditBoardTitle(true));
    $("btnBoardEmoji").onclick = () => {
      emojiPicker.open($("btnBoardEmoji"), payload?.state?.boardEmoji || "", (emoji) => {
        setEmojiButtonContent($("btnBoardEmoji"), emoji);
        bridge.setOptions({ boardEmoji: emoji });
      });
    };
    $("btnMemoMain").onclick = () => bridge.openMainAssistant();

    // Detail Sheet controller (full in-pane editor for long memos)
    const memoDetail = (() => {
      const sheet = $("memoDetailSheet");
      const emojiBtn = $("btnDetailEmoji");
      const titleInput = $("detailTitleInput");
      const contentInput = $("detailContentInput");
      const remindBtn = $("btnDetailRemind");
      const remindLabel = $("detailRemindLabel");
      const remindClear = $("btnDetailRemindClear");
      const colorsWrap = $("detailColors");
      const doneBtn = $("btnDetailDone");
      const pinBtn = $("btnDetailPin");
      const deleteBtn = $("btnDetailDelete");
      const statusEl = $("detailSaveStatus");

      let activeId = null;
      let draft = null;
      let dirty = false;
      let inFlightSaves = 0;
      let autoSaveTimer = null;

      function paintState() {
        if (!draft) return;
        setEmojiButtonContent(emojiBtn, draft.emoji || "");
        doneBtn.setAttribute("aria-pressed", String(Boolean(draft.done)));
        doneBtn.textContent = draft.done ? "✓ 已完成" : "○ 完成";
        pinBtn.setAttribute("aria-pressed", String(Boolean(draft.pinned)));
        pinBtn.textContent = draft.pinned ? "↑ 已置顶" : "↑ 置顶";

        const hasRemind = Number.isFinite(draft.remindAt);
        const isOverdue = hasRemind && !draft.done && draft.remindAt <= Date.now();
        remindBtn.classList.toggle("has-remind", hasRemind);
        remindBtn.classList.toggle("overdue", isOverdue);
        remindLabel.textContent = hasRemind
          ? formatRemindSummary(draft.remindAt, draft.repeat) + (isOverdue ? " · 已过期" : "")
          : "添加提醒与重复…";
        remindClear.hidden = !hasRemind;

        renderColorDots(colorsWrap, draft.color || "default", (color) => {
          draft.color = color;
          paintState();
          void save(false);
        });
      }

      function scheduleAutoSave() {
        dirty = true;
        statusEl.textContent = "编辑中…";
        clearTimeout(autoSaveTimer);
        autoSaveTimer = setTimeout(() => { void save(false); }, 700);
      }

      async function save(showSavedFeedback = false) {
        clearTimeout(autoSaveTimer);
        if (!activeId || !draft) return false;
        const title = titleInput.value.trim();
        if (!title) {
          statusEl.textContent = "标题不能为空";
          titleInput.focus();
          return false;
        }
        draft.title = title;
        draft.content = contentInput.value;
        dirty = false;
        inFlightSaves += 1;
        statusEl.textContent = "保存中…";
        try {
          await bridge.upsertMemo({
            id: draft.id,
            title: draft.title,
            content: draft.content,
            emoji: draft.emoji || "",
            pinned: Boolean(draft.pinned),
            color: draft.color || "default",
            remindAt: Number.isFinite(draft.remindAt) ? draft.remindAt : null,
            repeat: draft.repeat || "none",
            source: draft.source || "pet",
          });
          statusEl.textContent = showSavedFeedback ? "✓ 已保存" : "✓ 已自动保存";
          return true;
        } finally {
          inFlightSaves = Math.max(0, inFlightSaves - 1);
        }
      }

      async function saveAndClose() {
        const ok = await save(true);
        if (ok) {
          await close();
        }
      }

      function open(memo) {
        if (!memo) return;
        showMenu(false);
        showNavigation(false);
        showComposer(false);
        clearTimeout(autoSaveTimer);
        activeId = memo.id;
        draft = {
          id: memo.id,
          title: memo.title || "",
          content: memo.content || "",
          emoji: memo.emoji || "",
          done: Boolean(memo.done),
          pinned: Boolean(memo.pinned),
          color: memo.color || "default",
          remindAt: Number.isFinite(memo.remindAt) ? memo.remindAt : null,
          repeat: memo.repeat || "none",
          source: memo.source || "pet",
          createdAt: memo.createdAt,
        };
        dirty = false;
        titleInput.value = draft.title;
        contentInput.value = draft.content;
        statusEl.textContent = memo.createdAt ? "创建于 " + fmtDue(memo.createdAt) : "";
        paintState();
        sheet.hidden = false;
        contentInput.focus({ preventScroll: true });
      }

      async function close() {
        if (sheet.hidden) return;
        clearTimeout(autoSaveTimer);
        emojiPicker.close(false);
        if (dirty && activeId && titleInput.value.trim()) {
          await save(false);
        }
        activeId = null;
        draft = null;
        dirty = false;
        sheet.hidden = true;
      }

      function syncFromPayload(memos) {
        if (sheet.hidden || !activeId) return;
        const latest = memos.find((m) => m.id === activeId);
        if (!latest) {
          sheet.hidden = true;
          activeId = null;
          draft = null;
          return;
        }
        if (!draft || inFlightSaves > 0) return;
        draft.done = Boolean(latest.done);
        draft.pinned = Boolean(latest.pinned);
        draft.color = latest.color || "default";
        draft.emoji = latest.emoji || "";
        draft.remindAt = Number.isFinite(latest.remindAt) ? latest.remindAt : null;
        draft.repeat = latest.repeat || "none";
        if (!dirty) {
          draft.title = latest.title || "";
          draft.content = latest.content || "";
          if (document.activeElement !== titleInput) titleInput.value = draft.title;
          if (document.activeElement !== contentInput) contentInput.value = draft.content;
        }
        paintState();
      }

      titleInput.addEventListener("input", scheduleAutoSave);
      contentInput.addEventListener("input", scheduleAutoSave);
      titleInput.addEventListener("keydown", (event) => {
        if (event.key === "Enter" && !event.isComposing) {
          event.preventDefault();
          contentInput.focus();
        }
      });

      emojiBtn.onclick = () => {
        if (!draft) return;
        emojiPicker.open(emojiBtn, draft.emoji || "", (emoji) => {
          draft.emoji = emoji;
          paintState();
          void save(false);
        });
      };

      doneBtn.onclick = async () => {
        if (!draft) return;
        const snapshot = { ...draft };
        const nextDone = !draft.done;
        draft.done = nextDone;
        paintState();
        await bridge.toggleMemoDone(draft.id, nextDone);
        if (nextDone) {
          memoUndo.show("已完成「" + snapshot.title.slice(0, 14) + "」", () => bridge.toggleMemoDone(snapshot.id, false));
        }
      };

      pinBtn.onclick = async () => {
        if (!draft) return;
        draft.pinned = !draft.pinned;
        paintState();
        await save(false);
      };

      deleteBtn.onclick = async () => {
        if (!draft) return;
        const snapshot = { ...draft };
        clearTimeout(autoSaveTimer);
        dirty = false;
        activeId = null;
        draft = null;
        sheet.hidden = true;
        await bridge.deleteMemo(snapshot.id);
        memoUndo.show("已删除「" + snapshot.title.slice(0, 14) + "」", () => bridge.upsertMemo({
          title: snapshot.title,
          content: snapshot.content || "",
          emoji: snapshot.emoji || "",
          pinned: Boolean(snapshot.pinned),
          color: snapshot.color || "default",
          remindAt: Number.isFinite(snapshot.remindAt) ? snapshot.remindAt : null,
          repeat: snapshot.repeat || "none",
          source: snapshot.source || "pet",
        }));
      };

      remindBtn.onclick = () => {
        if (!draft) return;
        reminderPicker.open({
          remindAt: draft.remindAt,
          repeat: draft.repeat,
          allowSnooze: true,
          returnFocusTo: remindBtn,
          onSnooze: async (mins) => {
            await bridge.snoozeMemo(draft.id, mins);
          },
          onSave: async ({ remindAt, repeat }) => {
            draft.remindAt = remindAt;
            draft.repeat = repeat;
            paintState();
            await save(true);
          },
        });
      };

      remindClear.onclick = async () => {
        if (!draft) return;
        draft.remindAt = null;
        draft.repeat = "none";
        paintState();
        await save(true);
      };

      $("btnDetailBack").onclick = () => { void close(); };
      $("btnDetailSave").onclick = () => { void saveAndClose(); };

      return {
        open,
        close,
        save,
        saveAndClose,
        syncFromPayload,
        isOpen: () => !sheet.hidden,
      };
    })();

    // Native-feel macOS Row Context Menu (right-click any memo)
    const memoCtxMenu = (() => {
      const menu = document.createElement("div");
      menu.id = "memoContextMenu";
      menu.setAttribute("role", "menu");
      menu.hidden = true;
      document.body.append(menu);

      function close() {
        if (menu.hidden) return;
        menu.hidden = true;
        menu.replaceChildren();
      }

      function addBtn(label, shortcut, onClick, isDanger = false) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "ctx-item" + (isDanger ? " danger" : "");
        const span = document.createElement("span");
        span.textContent = label;
        btn.append(span);
        if (shortcut) {
          const kbd = document.createElement("kbd");
          kbd.textContent = shortcut;
          btn.append(kbd);
        }
        btn.onclick = () => {
          close();
          onClick();
        };
        menu.append(btn);
      }

      function addSep() {
        const sep = document.createElement("div");
        sep.className = "ctx-sep";
        menu.append(sep);
      }

      function open(x, y, memo, handlers) {
        close();
        addBtn("快速重命名", "E", handlers.rename);
        addBtn("打开详情", "↵", handlers.detail);
        addBtn(memo.remindAt ? "调整提醒…" : "设置提醒…", "R", handlers.remind);
        addBtn(memo.pinned ? "取消置顶" : "置顶待办", "P", handlers.pin);
        addSep();
        const colorRow = document.createElement("div");
        colorRow.className = "ctx-colors";
        renderColorDots(colorRow, memo.color || "default", (nextColor) => {
          close();
          handlers.color(nextColor);
        });
        menu.append(colorRow);
        addSep();
        addBtn("复制内容", "", handlers.copy);
        addBtn(memo.done ? "恢复为待办" : "完成待办", "Space", handlers.toggleDone);
        addBtn("删除便签", "⌫", handlers.del, true);

        menu.hidden = false;
        const w = menu.offsetWidth || 180;
        const h = menu.offsetHeight || 220;
        const left = Math.max(6, Math.min(x, innerWidth - w - 6));
        const top = Math.max(6, Math.min(y, innerHeight - h - 6));
        menu.style.left = left + "px";
        menu.style.top = top + "px";
      }

      document.addEventListener("pointerdown", (event) => {
        if (!menu.hidden && !menu.contains(event.target)) close();
      }, true);
      window.addEventListener("blur", close);
      window.addEventListener("resize", close);

      return { open, close, isOpen: () => !menu.hidden };
    })();

    let selectedMemoId = null;
    let handleMemoListKeydown = null;

    const updateMemoList = (() => {
      const list = $("memoList");
      const archive = $("btnMemoMenu");
      const archiveBar = $("memoArchiveBar");
      const archiveCountEl = $("memoArchiveCount");
      const clearArchivedBtn = $("btnClearArchived");
      const rows = new Map();
      const saving = new Set();
      const shattering = new Set();
      const freshlyAddedIds = new Set();
      let inlineEditId = null;
      let lastKnownIds = new Set();
      let initialized = false;

      // Lightweight 60fps canvas particle-shatter engine for completing todos
      const shatterFx = (() => {
        let canvas = null;
        let ctx = null;
        let rafId = 0;
        let lastFrameTs = 0;
        const particles = [];

        function ensureCanvas() {
          if (!canvas) {
            canvas = document.createElement("canvas");
            canvas.id = "memoShatterCanvas";
            document.body.append(canvas);
            ctx = canvas.getContext("2d");
          }
          const dpr = Math.max(1, Math.min(2.5, window.devicePixelRatio || 1));
          const w = Math.max(1, Math.floor(window.innerWidth));
          const h = Math.max(1, Math.floor(window.innerHeight));
          if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
            canvas.width = Math.floor(w * dpr);
            canvas.height = Math.floor(h * dpr);
          }
          if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          return ctx;
        }

        function tick(ts) {
          if (!ctx || particles.length === 0) {
            if (ctx && canvas) {
              ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
            }
            rafId = 0;
            lastFrameTs = 0;
            return;
          }
          const dt = lastFrameTs ? Math.min(32, ts - lastFrameTs) / 16.667 : 1;
          lastFrameTs = ts;
          ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);

          for (let i = particles.length - 1; i >= 0; i -= 1) {
            const p = particles[i];
            if (ts < p.startAt) continue;
            const age = (ts - p.startAt) / p.life;
            if (age >= 1) {
              particles.splice(i, 1);
              continue;
            }
            p.vx *= Math.pow(p.drag, dt);
            p.vy = p.vy * Math.pow(p.drag, dt) + p.gravity * dt;
            p.x += p.vx * dt;
            p.y += p.vy * dt;
            p.rot += p.vrot * dt;
            p.tumble += p.vtumble * dt;

            const alpha = Math.max(0, 1 - Math.pow(age, 1.55)) * p.maxAlpha;
            const scale = Math.max(0.15, 1 - age * 0.62);
            const flipY = 0.35 + 0.65 * Math.abs(Math.cos(p.tumble));

            ctx.save();
            ctx.globalAlpha = alpha;
            ctx.translate(p.x, p.y);
            ctx.rotate(p.rot);
            ctx.scale(scale, scale * flipY);
            ctx.fillStyle = p.color;

            if (p.shape === 0) {
              ctx.beginPath();
              ctx.moveTo(-p.size, -p.size * 0.55);
              ctx.lineTo(p.size * 1.1, -p.size * 0.15);
              ctx.lineTo(-p.size * 0.25, p.size * 0.95);
              ctx.closePath();
              ctx.fill();
            } else if (p.shape === 1) {
              ctx.beginPath();
              ctx.moveTo(0, -p.size * 0.9);
              ctx.lineTo(p.size * 0.85, 0);
              ctx.lineTo(0, p.size * 0.9);
              ctx.lineTo(-p.size * 0.7, 0.15 * p.size);
              ctx.closePath();
              ctx.fill();
            } else {
              ctx.fillRect(-p.size * 0.65, -p.size * 0.45, p.size * 1.3, p.size * 0.9);
            }
            ctx.restore();
          }

          if (particles.length > 0) {
            rafId = requestAnimationFrame(tick);
          } else {
            ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
            rafId = 0;
            lastFrameTs = 0;
          }
        }

        function spawnRowShatter(row, memo) {
          if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
            return;
          }
          const context = ensureCanvas();
          if (!context) return;

          const rowRect = row.getBoundingClientRect();
          if (rowRect.width <= 0 || rowRect.height <= 0) return;
          const checkEl = row.querySelector(".check");
          const titleEl = row.querySelector(".memo-title");
          const copyEl = row.querySelector(".memo-copy");
          const checkRect = checkEl ? checkEl.getBoundingClientRect() : rowRect;
          const textRect = titleEl ? titleEl.getBoundingClientRect() : (copyEl ? copyEl.getBoundingClientRect() : rowRect);

          const isLight = document.body.dataset.light === "true";
          const memoHex = MEMO_COLOR_MAP.has(memo?.color) && memo.color !== "default"
            ? MEMO_COLOR_MAP.get(memo.color)[1]
            : null;
          const accent = memoHex || (memo?.pinned ? "#fbbf24" : "#34d399");
          const palette = isLight
            ? [accent, "#10b981", "#3f3a34", "#78716c", "#f59e0b"]
            : [accent, "#34d399", "#6ee7b7", "#f3f0ea", "#d6d0c4"];

          const now = performance.now();
          const cx = checkRect.left + checkRect.width * 0.5;
          const cy = checkRect.top + checkRect.height * 0.5;
          for (let i = 0; i < 11; i += 1) {
            const angle = (Math.PI * 2 * i) / 11 + (Math.random() - 0.5) * 0.42;
            const speed = 1.15 + Math.random() * 2.1;
            particles.push({
              x: cx + Math.cos(angle) * 3,
              y: cy + Math.sin(angle) * 3,
              vx: Math.cos(angle) * speed,
              vy: Math.sin(angle) * speed - 0.55,
              gravity: 0.055,
              drag: 0.96,
              size: 1.9 + Math.random() * 2.1,
              rot: Math.random() * Math.PI * 2,
              vrot: (Math.random() - 0.5) * 0.24,
              tumble: Math.random() * Math.PI,
              vtumble: 0.12 + Math.random() * 0.16,
              color: i % 2 === 0 ? "#34d399" : accent,
              shape: i % 3,
              maxAlpha: 0.95,
              startAt: now + Math.random() * 24,
              life: 360 + Math.random() * 190,
            });
          }

          const spanLeft = Math.max(rowRect.left + 22, textRect.left);
          const spanRight = Math.min(rowRect.right - 8, Math.max(spanLeft + 84, textRect.right + 16));
          const spanW = Math.max(44, spanRight - spanLeft);
          const shardCount = Math.min(46, Math.max(28, Math.round(spanW / 4.6)));
          const midY = rowRect.top + rowRect.height * 0.48;

          for (let i = 0; i < shardCount; i += 1) {
            const progress = shardCount > 1 ? i / (shardCount - 1) : 0;
            const x = spanLeft + progress * spanW + (Math.random() - 0.5) * 8;
            const y = midY + (Math.random() - 0.5) * (rowRect.height * 0.46);
            const delay = 48 + progress * 115 + Math.random() * 26;
            particles.push({
              x,
              y,
              vx: 0.35 + progress * 1.15 + (Math.random() - 0.32) * 2.5,
              vy: -(0.45 + Math.random() * 1.95),
              gravity: 0.068 + Math.random() * 0.025,
              drag: 0.984,
              size: 2.0 + Math.random() * 3.1,
              rot: Math.random() * Math.PI * 2,
              vrot: (Math.random() - 0.5) * 0.28,
              tumble: Math.random() * Math.PI,
              vtumble: 0.1 + Math.random() * 0.2,
              color: palette[Math.floor(Math.random() * palette.length)],
              shape: Math.floor(Math.random() * 3),
              maxAlpha: 0.92,
              startAt: now + delay,
              life: 390 + Math.random() * 230,
            });
          }

          if (!rafId) {
            rafId = requestAnimationFrame(tick);
          }
        }

        return { spawnRowShatter };
      })();

      function resetRowShatterStyles(row) {
        row.classList.remove("shattering", "dissolving", "collapsing");
        row.style.height = "";
      }

      async function completeWithShatter(id, row, memo) {
        if (shattering.has(id) || saving.has(id)) return;
        const snapshot = { ...memo };
        shattering.add(id);
        row.draggable = false;
        const reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        const h = row.getBoundingClientRect().height;
        row.style.height = h + "px";
        row.classList.add("shattering");
        shatterFx.spawnRowShatter(row, memo);

        if (reduced) {
          row.classList.add("dissolving", "collapsing");
          await new Promise((r) => setTimeout(r, 170));
        } else {
          await new Promise((r) => setTimeout(r, 80));
          if (row.isConnected) row.classList.add("dissolving");
          await new Promise((r) => setTimeout(r, 165));
          if (row.isConnected) row.classList.add("collapsing");
          await new Promise((r) => setTimeout(r, 185));
        }

        let succeeded = false;
        try {
          await changeMemo(id, async () => {
            const res = await bridge.toggleMemoDone(id, true);
            if (res) succeeded = true;
            return res;
          });
        } finally {
          shattering.delete(id);
          const latestMemos = payload?.memos || [];
          const stillPending = latestMemos.some((m) => m.id === id && !m.done);
          if (stillPending && row.isConnected) {
            resetRowShatterStyles(row);
            row.classList.add("memo-reenter");
            setTimeout(() => row.classList.remove("memo-reenter"), 300);
          }
          if (succeeded) {
            const isRepeat = Boolean(snapshot.repeat && snapshot.repeat !== "none" && snapshot.remindAt);
            memoUndo.show(
              (isRepeat ? "已完成本次「" : "已完成「") + snapshot.title.slice(0, 14) + "」",
              () => isRepeat
                ? patchMemo(snapshot, { done: false, remindAt: snapshot.remindAt, repeat: snapshot.repeat })
                : bridge.toggleMemoDone(id, false)
            );
          }
          renderMemos();
        }
      }

      async function deleteWithUndo(id, memo) {
        const snapshot = { ...memo };
        await changeMemo(id, () => bridge.deleteMemo(id));
        memoUndo.show("已删除「" + snapshot.title.slice(0, 14) + "」", () => bridge.upsertMemo({
          title: snapshot.title,
          content: snapshot.content || "",
          emoji: snapshot.emoji || "",
          pinned: Boolean(snapshot.pinned),
          color: snapshot.color || "default",
          remindAt: Number.isFinite(snapshot.remindAt) ? snapshot.remindAt : null,
          repeat: snapshot.repeat || "none",
          source: snapshot.source || "pet",
        }));
      }

      const template = document.createElement("template");
      template.innerHTML =
        '<div class="memo-row">' +
          '<span class="memo-drag-grip" aria-hidden="true"><svg viewBox="0 0 8 14" width="8" height="14" fill="currentColor"><circle cx="2" cy="3" r="1.1"/><circle cx="6" cy="3" r="1.1"/><circle cx="2" cy="7" r="1.1"/><circle cx="6" cy="7" r="1.1"/><circle cx="2" cy="11" r="1.1"/><circle cx="6" cy="11" r="1.1"/></svg></span>' +
          '<button type="button" class="check"></button>' +
          '<div class="memo-copy"><div class="memo-title-line"><div class="memo-title"></div></div></div>' +
          '<div class="memo-trailing"></div>' +
          '<div class="memo-actions">' +
            '<button type="button" class="memo-action remind" aria-label="设置提醒" data-tip="设置提醒 (R)"><svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12.2 5.8a4.2 4.2 0 1 0-8.4 0c0 3.8-1.4 5-1.4 5h11.2s-1.4-1.2-1.4-5"/><path d="M9.2 13.3a1.4 1.4 0 0 1-2.4 0"/></svg></button>' +
            '<button type="button" class="memo-action rename" aria-label="快速重命名" data-tip="快速重命名 (E)"><svg viewBox="0 0 16 16" width="12.5" height="12.5" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11.2 2.4a1.6 1.6 0 0 1 2.3 2.3L6 12.2l-3.1.8.8-3.1z"/></svg></button>' +
            '<button type="button" class="memo-action pin" aria-label="置顶待办" data-tip="置顶 (P)"><svg viewBox="0 0 16 16" width="12.5" height="12.5" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 2.5h10M8 13.5V5.2m-3.6 3.5L8 5.1l3.6 3.6"/></svg></button>' +
            '<button type="button" class="memo-action delete" aria-label="删除待办" data-tip="删除 (⌫)"><svg viewBox="0 0 16 16" width="12.5" height="12.5" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" aria-hidden="true"><path d="m4 4 8 8M4 12l8-8"/></svg></button>' +
          '</div>' +
        '</div>';

      const empty = document.createElement("div");
      empty.className = "empty";
      const tip = document.createElement("div");
      tip.id = "memoTip";
      tip.className = "memo-tip hidden";
      tip.setAttribute("role", "tooltip");
      document.body.append(tip);
      let tipTarget = null;
      let tipTimer;

      function positionTip(target) {
        const rect = target.getBoundingClientRect();
        const gap = 6;
        const left = (rect.left + rect.right - tip.offsetWidth) / 2;
        const below = rect.bottom + gap;
        const top = below + tip.offsetHeight + gap <= innerHeight ? below : rect.top - tip.offsetHeight - gap;
        tip.style.left = Math.max(gap, Math.min(left, innerWidth - tip.offsetWidth - gap)) + "px";
        tip.style.top = Math.max(gap, top) + "px";
      }

      function hideTip() {
        clearTimeout(tipTimer);
        tipTarget = null;
        tip.classList.add("hidden");
      }

      function showTip(target, message) {
        hideTip();
        if (!target.isConnected || !message || reminderPicker.isOpen() || memoDetail.isOpen() || memoCtxMenu.isOpen()) return;
        tipTarget = target;
        tip.textContent = message;
        tip.classList.remove("hidden");
        positionTip(target);
      }

      const tipSelector = ".memo-action, .check, .memo-due";
      const tipText = (target) => target.dataset.tip || target.getAttribute("aria-label") || "";
      list.addEventListener("pointerover", (event) => {
        const target = event.target.closest(tipSelector);
        if (!target || target.contains(event.relatedTarget)) return;
        hideTip();
        tipTarget = target;
        tipTimer = setTimeout(() => showTip(target, tipText(target)), 320);
      });
      list.addEventListener("pointerout", (event) => {
        if (tipTarget && !tipTarget.contains(event.relatedTarget)) hideTip();
      });
      list.addEventListener("focusin", (event) => {
        if (event.target.matches(tipSelector) && event.target.matches(":focus-visible")) {
          showTip(event.target, tipText(event.target));
        }
      });
      list.addEventListener("focusout", hideTip);
      list.addEventListener("scroll", hideTip);
      window.addEventListener("blur", hideTip);

      function patchMemo(memo, patch) {
        const { id, title, content, emoji, pinned, color, remindAt, repeat, source } = memo;
        return bridge.upsertMemo({
          id,
          title,
          content: content || "",
          emoji: emoji || "",
          pinned: Boolean(pinned),
          color: color || "default",
          remindAt: Number.isFinite(remindAt) ? remindAt : null,
          repeat: repeat || "none",
          source: source || "pet",
          ...patch,
        });
      }

      async function changeMemo(id, change) {
        const memo = rows.get(id)?.memo;
        if (!memo || saving.has(id)) return;
        saving.add(id);
        try {
          const result = await change(memo);
          if (result === null || result === false) throw new Error();
        } catch {
          const row = rows.get(id)?.node;
          if (row) {
            showTip(row, "操作失败，请重试");
            tipTimer = setTimeout(hideTip, 2000);
          }
        } finally {
          saving.delete(id);
        }
      }

      function startInlineRename(id) {
        const entry = rows.get(id);
        if (!entry || inlineEditId === id || shattering.has(id)) return;
        const { node: row, memo } = entry;
        inlineEditId = id;
        row.classList.add("editing-inline");
        row.draggable = false;
        const titleEl = row.querySelector(".memo-title");
        if (!titleEl) return;

        const input = document.createElement("input");
        input.type = "text";
        input.className = "memo-inline-input";
        input.value = memo.title || "";
        input.maxLength = 120;
        titleEl.replaceWith(input);
        input.focus();
        input.select();

        let finished = false;
        const finish = (commit) => {
          if (finished) return;
          finished = true;
          inlineEditId = null;
          row.classList.remove("editing-inline");
          const nextTitle = input.value.trim();
          const span = document.createElement("div");
          span.className = "memo-title";
          span.textContent = commit && nextTitle ? nextTitle : memo.title;
          input.replaceWith(span);
          row.draggable = !memo.done;
          if (commit && nextTitle && nextTitle !== memo.title) {
            void changeMemo(id, (m) => patchMemo(m, { title: nextTitle }));
          }
        };

        input.addEventListener("keydown", (ev) => {
          if (ev.isComposing) return;
          if (ev.key === "Enter") {
            ev.preventDefault();
            ev.stopPropagation();
            finish(true);
          } else if (ev.key === "Escape") {
            ev.preventDefault();
            ev.stopPropagation();
            finish(false);
          }
        });
        input.addEventListener("blur", () => finish(true));
        input.addEventListener("click", (ev) => ev.stopPropagation());
      }

      function openRowReminder(id, anchorEl) {
        const memo = rows.get(id)?.memo;
        if (!memo) return;
        reminderPicker.open({
          remindAt: memo.remindAt,
          repeat: memo.repeat,
          allowSnooze: true,
          returnFocusTo: anchorEl,
          onSnooze: (mins) => void changeMemo(id, () => bridge.snoozeMemo(id, mins)),
          onSave: ({ remindAt, repeat }) => void changeMemo(id, (m) => patchMemo(m, { remindAt, repeat })),
        });
      }

      function syncSelectionVisual() {
        for (const [id, entry] of rows) {
          entry.node.classList.toggle("selected", id === selectedMemoId);
        }
      }

      list.addEventListener("click", (event) => {
        if (event.target.matches(".memo-inline-input")) return;
        const target = event.target.closest("button, .memo-copy");
        const row = target?.closest(".memo-row") || event.target.closest(".memo-row");
        if (!row) return;
        const id = row.dataset.memoId;
        const memo = rows.get(id)?.memo;
        if (!memo || saving.has(id) || shattering.has(id) || inlineEditId === id) return;
        selectedMemoId = id;
        syncSelectionVisual();
        hideTip();
        memoCtxMenu.close();

        if (target?.matches(".check")) {
          if (!memo.done) {
            void completeWithShatter(id, row, memo);
          } else {
            void changeMemo(id, () => bridge.toggleMemoDone(id, false));
          }
        } else if (target?.matches(".delete")) {
          void deleteWithUndo(id, memo);
        } else if (target?.matches(".pin")) {
          void changeMemo(id, (m) => patchMemo(m, { pinned: !m.pinned }));
        } else if (target?.matches(".rename")) {
          startInlineRename(id);
        } else if (target?.matches(".remind") || target?.matches(".memo-due")) {
          openRowReminder(id, target);
        } else if (target?.matches(".memo-copy")) {
          memoDetail.open(memo);
        }
      });

      list.addEventListener("contextmenu", (event) => {
        const row = event.target.closest(".memo-row");
        if (!row) return;
        const id = row.dataset.memoId;
        const memo = rows.get(id)?.memo;
        if (!memo || shattering.has(id)) return;
        event.preventDefault();
        selectedMemoId = id;
        syncSelectionVisual();
        hideTip();
        memoCtxMenu.open(event.clientX, event.clientY, memo, {
          rename: () => startInlineRename(id),
          detail: () => memoDetail.open(memo),
          remind: () => openRowReminder(id, row),
          pin: () => void changeMemo(id, (m) => patchMemo(m, { pinned: !m.pinned })),
          color: (nextColor) => void changeMemo(id, (m) => patchMemo(m, { color: nextColor })),
          copy: () => {
            const txt = memo.content ? memo.title + "\n" + memo.content : memo.title;
            navigator.clipboard?.writeText(txt).catch(() => {});
            showTip(row, "已复制到剪贴板");
            tipTimer = setTimeout(hideTip, 1400);
          },
          toggleDone: () => {
            if (!memo.done) void completeWithShatter(id, row, memo);
            else void changeMemo(id, () => bridge.toggleMemoDone(id, false));
          },
          del: () => void deleteWithUndo(id, memo),
        });
      });

      // Full Linear-grade keyboard navigation when list is active
      handleMemoListKeydown = (event) => {
        const key = event.key;
        if (key === "/") {
          event.preventDefault();
          memoSearch.toggle(true);
          return true;
        }
        const orderedIds = Array.from(list.querySelectorAll(".memo-row"))
          .map((el) => el.dataset.memoId)
          .filter(Boolean);
        if (orderedIds.length === 0) return false;

        if (key === "ArrowDown" || key === "j") {
          event.preventDefault();
          const idx = orderedIds.indexOf(selectedMemoId);
          selectedMemoId = orderedIds[Math.min(orderedIds.length - 1, idx + 1)];
          syncSelectionVisual();
          rows.get(selectedMemoId)?.node.scrollIntoView({ block: "nearest" });
          return true;
        }
        if (key === "ArrowUp" || key === "k") {
          event.preventDefault();
          const idx = orderedIds.indexOf(selectedMemoId);
          selectedMemoId = orderedIds[idx <= 0 ? 0 : idx - 1];
          syncSelectionVisual();
          rows.get(selectedMemoId)?.node.scrollIntoView({ block: "nearest" });
          return true;
        }
        if (!selectedMemoId || !rows.has(selectedMemoId)) return false;
        const entry = rows.get(selectedMemoId);
        if (!entry || shattering.has(selectedMemoId)) return false;

        if (key === " ") {
          event.preventDefault();
          if (!entry.memo.done) void completeWithShatter(selectedMemoId, entry.node, entry.memo);
          else void changeMemo(selectedMemoId, () => bridge.toggleMemoDone(selectedMemoId, false));
          return true;
        }
        if (key === "Enter") {
          event.preventDefault();
          memoDetail.open(entry.memo);
          return true;
        }
        if (key === "e" || key === "E" || key === "F2") {
          event.preventDefault();
          startInlineRename(selectedMemoId);
          return true;
        }
        if (key === "p" || key === "P") {
          event.preventDefault();
          void changeMemo(selectedMemoId, (m) => patchMemo(m, { pinned: !m.pinned }));
          return true;
        }
        if (key === "r" || key === "R") {
          event.preventDefault();
          openRowReminder(selectedMemoId, entry.node);
          return true;
        }
        if (key === "Backspace" || key === "Delete") {
          event.preventDefault();
          void deleteWithUndo(selectedMemoId, entry.memo);
          return true;
        }
        return false;
      };

      // Drag-and-drop reordering for pending memos
      let draggingId = null;
      let dropTargetRow = null;
      let dropPosition = "before";

      function clearDragVisuals() {
        if (dropTargetRow) {
          dropTargetRow.classList.remove("drop-before", "drop-after");
          dropTargetRow = null;
        }
        list.querySelectorAll(".memo-row.dragging").forEach((el) => el.classList.remove("dragging"));
      }

      list.addEventListener("dragstart", (event) => {
        if (showDoneMemos || memoSearchQuery) {
          event.preventDefault();
          return;
        }
        const row = event.target.closest(".memo-row");
        if (!row || row.classList.contains("done") || shattering.has(row.dataset.memoId) || inlineEditId === row.dataset.memoId) {
          event.preventDefault();
          return;
        }
        hideTip();
        memoCtxMenu.close();
        draggingId = row.dataset.memoId || null;
        if (!draggingId) return;
        row.classList.add("dragging");
        if (event.dataTransfer) {
          event.dataTransfer.effectAllowed = "move";
          try {
            event.dataTransfer.setData("text/plain", draggingId);
          } catch {}
        }
      });

      list.addEventListener("dragover", (event) => {
        if (!draggingId || showDoneMemos) return;
        const row = event.target.closest(".memo-row");
        if (!row || row.classList.contains("done")) return;
        event.preventDefault();
        if (event.dataTransfer) event.dataTransfer.dropEffect = "move";
        if (row.dataset.memoId === draggingId) {
          if (dropTargetRow) {
            dropTargetRow.classList.remove("drop-before", "drop-after");
            dropTargetRow = null;
          }
          return;
        }
        const rect = row.getBoundingClientRect();
        const nextPos = event.clientY < rect.top + rect.height / 2 ? "before" : "after";
        if (dropTargetRow !== row || dropPosition !== nextPos) {
          if (dropTargetRow) dropTargetRow.classList.remove("drop-before", "drop-after");
          dropTargetRow = row;
          dropPosition = nextPos;
          row.classList.add(nextPos === "before" ? "drop-before" : "drop-after");
        }
      });

      list.addEventListener("dragleave", (event) => {
        if (!list.contains(event.relatedTarget) && dropTargetRow) {
          dropTargetRow.classList.remove("drop-before", "drop-after");
          dropTargetRow = null;
        }
      });

      list.addEventListener("drop", (event) => {
        if (!draggingId || showDoneMemos) return;
        event.preventDefault();
        const targetRow = dropTargetRow || event.target.closest(".memo-row");
        const sourceId = draggingId;
        const pos = dropPosition;
        draggingId = null;
        clearDragVisuals();
        if (!targetRow || targetRow.classList.contains("done")) return;
        const targetId = targetRow.dataset.memoId;
        if (!targetId || targetId === sourceId) return;

        const currentIds = Array.from(list.querySelectorAll(".memo-row:not(.done)"))
          .map((el) => el.dataset.memoId)
          .filter(Boolean);
        const fromIdx = currentIds.indexOf(sourceId);
        if (fromIdx < 0) return;
        currentIds.splice(fromIdx, 1);
        let toIdx = currentIds.indexOf(targetId);
        if (toIdx < 0) return;
        if (pos === "after") toIdx += 1;
        currentIds.splice(toIdx, 0, sourceId);

        const draggedNode = rows.get(sourceId)?.node;
        if (draggedNode) {
          list.insertBefore(draggedNode, pos === "before" ? targetRow : targetRow.nextSibling);
        }
        void bridge.reorderMemos?.(currentIds);
      });

      list.addEventListener("dragend", () => {
        draggingId = null;
        clearDragVisuals();
      });

      archive.onclick = () => {
        showDoneMemos = !showDoneMemos;
        selectedMemoId = null;
        renderMemos();
        list.scrollTop = 0;
      };

      if (clearArchivedBtn) {
        clearArchivedBtn.onclick = async () => {
          const archivedItems = (payload?.memos || []).filter((m) => m.done);
          if (!archivedItems.length) return;
          const snapshots = archivedItems.map((m) => ({ ...m }));
          for (const item of snapshots) {
            await bridge.deleteMemo(item.id);
          }
          memoUndo.show("已清空 " + snapshots.length + " 条归档", async () => {
            for (const item of snapshots) {
              await bridge.upsertMemo({
                title: item.title,
                content: item.content || "",
                emoji: item.emoji || "",
                pinned: Boolean(item.pinned),
                color: item.color || "default",
                remindAt: Number.isFinite(item.remindAt) ? item.remindAt : null,
                repeat: item.repeat || "none",
                done: true,
                source: item.source || "pet",
              });
            }
          });
        };
      }

      function paintRow(row, memo, dueLabel, timing) {
        row.dataset.memoId = memo.id;
        row.draggable = !memo.done && !memoSearchQuery;
        row.classList.toggle("done", !!memo.done);
        row.classList.toggle("selected", memo.id === selectedMemoId);
        const check = row.querySelector(".check");
        check.classList.toggle("checked", !!memo.done);
        check.classList.toggle("pinned", !!memo.pinned);
        check.setAttribute("aria-label", memo.done ? "恢复待办" : "完成待办");
        check.setAttribute("aria-pressed", String(!!memo.done));

        const copy = row.querySelector(".memo-copy");
        copy.tabIndex = 0;
        copy.setAttribute("role", "button");

        const color = MEMO_COLOR_MAP.has(memo.color) ? memo.color : "default";
        row.dataset.color = color;

        copy.replaceChildren();
        const titleLine = document.createElement("div");
        titleLine.className = "memo-title-line";
        if (memo.pinned && !memo.done) {
          const pinMark = document.createElement("span");
          pinMark.className = "memo-pin-mark";
          pinMark.textContent = "↑";
          pinMark.title = "已置顶";
          titleLine.append(pinMark);
        }
        if (memo.emoji) {
          const em = document.createElement("span");
          em.className = "memo-emoji";
          em.textContent = memo.emoji;
          titleLine.append(em);
        }
        const title = document.createElement("div");
        title.className = "memo-title";
        title.textContent = memo.title || "";
        titleLine.append(title);
        copy.append(titleLine);

        const cleanSnippet = (memo.content || "").replace(/\s+/g, " ").trim();
        if (cleanSnippet) {
          const sub = document.createElement("div");
          sub.className = "memo-subtitle";
          sub.textContent = cleanSnippet;
          copy.append(sub);
        } else if (memo.done && memo.doneAt) {
          const sub = document.createElement("div");
          sub.className = "memo-subtitle";
          sub.textContent = "完成于 " + fmtDue(memo.doneAt);
          copy.append(sub);
        }

        const trailing = row.querySelector(".memo-trailing");
        trailing.replaceChildren();
        if (dueLabel) {
          const due = document.createElement("button");
          due.type = "button";
          due.className = "memo-due" + (timing ? " " + timing : "");
          const hasRepeat = Boolean(memo.repeat && memo.repeat !== "none");
          due.textContent = dueLabel + (hasRepeat ? " ↻" : "");
          const summary = formatRemindSummary(memo.remindAt, memo.repeat);
          due.setAttribute("aria-label", "调整提醒：" + summary);
          due.dataset.tip = (timing === "overdue" ? "已过期 · " : "") + summary + " · 点击调整";
          trailing.append(due);
        }

        const pin = row.querySelector(".pin");
        pin.setAttribute("aria-label", memo.pinned ? "取消置顶" : "置顶待办");
        pin.dataset.tip = memo.pinned ? "取消置顶 (P)" : "置顶 (P)";
        pin.setAttribute("aria-pressed", String(!!memo.pinned));
      }

      const fields = ["title", "content", "emoji", "pinned", "color", "done", "doneAt", "remindAt", "repeat", "source"];
      return (memos, archived) => {
        const pending = memos.filter((m) => !m.done);
        const doneList = memos.filter((m) => m.done);
        const baseVisible = archived ? doneList : pending;
        const visible = memoSearchQuery
          ? baseVisible.filter((m) =>
              (m.title || "").toLowerCase().includes(memoSearchQuery) ||
              (m.content || "").toLowerCase().includes(memoSearchQuery)
            )
          : baseVisible;

        const count = $("memoCount");
        const countText = pending.length ? " " + pending.length : "";
        if (count && count.textContent !== countText) count.textContent = countText;
        const label = archived ? "待办" : "归档";
        if (archive.textContent !== label) {
          archive.textContent = label;
          archive.setAttribute("aria-pressed", String(archived));
        }
        if (archiveBar) {
          archiveBar.hidden = !archived;
          if (archived && archiveCountEl) {
            archiveCountEl.textContent = "已归档 " + doneList.length + " 条";
          }
          if (clearArchivedBtn) clearArchivedBtn.hidden = doneList.length === 0;
        }

        if (initialized) {
          for (const m of visible) {
            if (!lastKnownIds.has(m.id)) freshlyAddedIds.add(m.id);
          }
        }
        initialized = true;
        lastKnownIds = new Set(memos.map((m) => m.id));

        const ids = new Set(visible.map((m) => m.id));
        for (const [id, entry] of rows) {
          if (ids.has(id) || shattering.has(id)) continue;
          entry.node.remove();
          rows.delete(id);
        }
        if (selectedMemoId && !ids.has(selectedMemoId)) selectedMemoId = null;

        if (!visible.length && shattering.size === 0) {
          const text = memoSearchQuery
            ? "没有匹配「" + memoSearchQuery + "」的便签"
            : archived
              ? "暂无已归档便签"
              : memos.length
                ? "全部已完成 ✨ 点下方记一条新便签…"
                : "还没有便签，点下方或按 ⌘N 记一条…";
          if (empty.textContent !== text) empty.textContent = text;
          if (!empty.isConnected) list.append(empty);
        } else {
          empty.remove();
        }

        const now = Date.now();
        visible.forEach((memo, index) => {
          const entry = rows.get(memo.id);
          if (entry && (shattering.has(memo.id) || inlineEditId === memo.id)) return;
          const node = entry?.node || template.content.firstElementChild.cloneNode(true);
          if (node.classList.contains("shattering")) resetRowShatterStyles(node);
          const dueLabel = !memo.done && memo.remindAt ? formatShortDueBadge(memo.remindAt) : "";
          const day = !memo.done && memo.remindAt ? dayGroup(memo.remindAt) : "";
          const timing = dueLabel && memo.remindAt <= now ? "overdue" : day === "今天" ? "today" : "";
          if (!entry || entry.dueLabel !== dueLabel || entry.timing !== timing || fields.some((k) => entry.memo[k] !== memo[k])) {
            paintRow(node, memo, dueLabel, timing);
            rows.set(memo.id, { node, memo: { ...memo }, dueLabel, timing });
          }
          if (freshlyAddedIds.has(memo.id)) {
            freshlyAddedIds.delete(memo.id);
            node.classList.remove("memo-enter");
            void node.offsetWidth;
            node.classList.add("memo-enter");
            setTimeout(() => node.classList.remove("memo-enter"), 260);
          }
          const at = list.children[index];
          if (node !== at) list.insertBefore(node, at || null);
        });

        if (tipTarget && !tipTarget.isConnected) hideTip();
      };
    })();

    // Always-ready inline Quick-Add composer (rapid batch Enter entry!)
    const memoComposer = (() => {
      const pane = $("paneMemos");
      const quickBox = $("memoQuickBox");
      const emojiBtn = $("btnComposeEmoji");
      const titleInput = $("memoTitleInput");
      const notesInput = $("memoContentInput");
      const notesToggleBtn = $("btnComposeNotes");
      const smartHintBtn = $("composeSmartHint");
      const remindBtn = $("btnComposeRemind");
      const colorsWrap = $("composeColors");
      const pinBtn = $("btnComposePin");

      let emoji = "";
      let color = "default";
      let pinned = false;
      let remindAt = null;
      let repeat = "none";
      let showNotes = false;
      let detectedHint = null;

      function autoGrowNotes() {
        notesInput.style.height = "auto";
        notesInput.style.height = Math.min(110, Math.max(30, notesInput.scrollHeight)) + "px";
      }

      function paintControls() {
        setEmojiButtonContent(emojiBtn, emoji);
        pinBtn.setAttribute("aria-pressed", String(pinned));
        notesToggleBtn.setAttribute("aria-pressed", String(showNotes));
        notesInput.hidden = !showNotes;
        const hasRemind = Number.isFinite(remindAt);
        remindBtn.classList.toggle("active", hasRemind);
        remindBtn.textContent = hasRemind ? "🔔 " + formatRemindSummary(remindAt, repeat) : "🔔 提醒";
        renderColorDots(colorsWrap, color, (next) => {
          color = next;
          paintControls();
        });
        updateSmartHint();
      }

      function updateSmartHint() {
        if (Number.isFinite(remindAt)) {
          detectedHint = null;
          smartHintBtn.hidden = true;
          return;
        }
        detectedHint = parseSmartTimeHint(titleInput.value);
        if (detectedHint) {
          smartHintBtn.textContent = "⏰ 设为 " + detectedHint.label;
          smartHintBtn.hidden = false;
        } else {
          smartHintBtn.hidden = true;
        }
      }

      function reset() {
        emoji = "";
        color = "default";
        pinned = false;
        remindAt = null;
        repeat = "none";
        showNotes = false;
        detectedHint = null;
        titleInput.value = "";
        notesInput.value = "";
        notesInput.style.height = "30px";
        paintControls();
      }

      function show(open) {
        showMenu(false);
        showNavigation(false);
        memoCtxMenu.close();
        if (open && memoDetail.isOpen()) void memoDetail.close();
        pane.classList.toggle("composing", open);
        if (open) {
          if (showDoneMemos) { showDoneMemos = false; renderMemos(); }
          paintControls();
          titleInput.focus();
        } else {
          emojiPicker.close(false);
          if (!titleInput.value.trim() && !notesInput.value.trim()) {
            reset();
          }
          titleInput.blur();
          notesInput.blur();
        }
      }

      async function submit(keepFocused = true) {
        const title = titleInput.value.trim();
        if (!title) {
          titleInput.focus();
          return;
        }
        const content = notesInput.value.trimEnd();
        const payloadMemo = {
          title,
          content,
          emoji: emoji || undefined,
          pinned,
          color,
          remindAt: Number.isFinite(remindAt) ? remindAt : null,
          repeat: Number.isFinite(remindAt) ? repeat : "none",
          source: "pet",
        };
        reset();
        await bridge.upsertMemo(payloadMemo);
        if (keepFocused) {
          titleInput.focus();
        } else {
          show(false);
        }
      }

      titleInput.addEventListener("focus", () => {
        if (!pane.classList.contains("composing")) show(true);
      });
      titleInput.addEventListener("input", updateSmartHint);
      titleInput.addEventListener("keydown", (event) => {
        if (event.isComposing) return;
        if (event.key === "Enter" && event.shiftKey) {
          event.preventDefault();
          showNotes = true;
          paintControls();
          notesInput.focus();
        } else if (event.key === "Enter") {
          event.preventDefault();
          void submit(true);
        }
      });

      notesInput.addEventListener("input", autoGrowNotes);
      notesInput.addEventListener("keydown", (event) => {
        if (event.isComposing) return;
        if (event.key === "Enter" && (!event.shiftKey || event.metaKey || event.ctrlKey)) {
          event.preventDefault();
          void submit(true);
        }
      });

      notesToggleBtn.onclick = () => {
        showNotes = !showNotes;
        paintControls();
        if (showNotes) notesInput.focus();
      };

      smartHintBtn.onclick = () => {
        if (!detectedHint) return;
        remindAt = detectedHint.ts;
        repeat = detectedHint.repeat || "none";
        paintControls();
        titleInput.focus();
      };

      emojiBtn.onclick = () => {
        emojiPicker.open(emojiBtn, emoji, (picked) => {
          emoji = picked;
          paintControls();
        });
      };

      pinBtn.onclick = () => {
        pinned = !pinned;
        paintControls();
      };

      remindBtn.onclick = () => {
        reminderPicker.open({
          remindAt,
          repeat,
          allowSnooze: false,
          returnFocusTo: remindBtn,
          onSave: ({ remindAt: nextTs, repeat: nextRepeat }) => {
            remindAt = nextTs;
            repeat = nextRepeat || "none";
            paintControls();
          },
        });
      };

      $("btnAddMemo").onclick = () => { void submit(false); };
      $("cancelCompose").onclick = () => { reset(); show(false); };

      // Clicking outside quick-box collapses toolbar cleanly if input is empty
      document.addEventListener("pointerdown", (event) => {
        if (
          pane.classList.contains("composing") &&
          !quickBox.contains(event.target) &&
          !emojiPicker.isOpen() &&
          !reminderPicker.isOpen() &&
          !titleInput.value.trim() &&
          !notesInput.value.trim()
        ) {
          show(false);
        }
      });

      paintControls();

      return { show, submit, reset };
    })();

    function showComposer(open) { memoComposer.show(open); }
`;
