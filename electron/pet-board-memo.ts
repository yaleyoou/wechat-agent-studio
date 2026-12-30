export const memoHeader = `
  <div class="memo-list-head">
    <button type="button" id="btnMemoNav" class="memo-list-nav" aria-label="导航" aria-expanded="false">
      <svg viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="m2 7.8 4.2 4.2L2 16.2M10.5 4.5H22M10.5 12H22M10.5 19.5H22"/>
      </svg>
    </button>
    <div class="memo-list-name">个人便签</div>
    <button type="button" id="btnMemoMenu" class="memo-list-menu" aria-controls="memoList" aria-pressed="false">归档</button>
    <button type="button" id="btnMemoSettings" class="memo-list-settings" aria-label="设置" aria-expanded="false">
      <svg viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.9" aria-hidden="true">
        <path d="M9.6 3.3a2.45 2.45 0 0 1 4.8 0 3 3 0 0 0 3.93 2.27 2.45 2.45 0 0 1 2.4 4.16 3 3 0 0 0 0 4.54 2.45 2.45 0 0 1-2.4 4.16 3 3 0 0 0-3.93 2.27 2.45 2.45 0 0 1-4.8 0 3 3 0 0 0-3.93-2.27 2.45 2.45 0 0 1-2.4-4.16 3 3 0 0 0 0-4.54 2.45 2.45 0 0 1 2.4-4.16A3 3 0 0 0 9.6 3.3Z"/>
        <circle cx="12" cy="12" r="3.3"/>
      </svg>
    </button>
  </div>`;

export const memoPopoverStyle = `
  .memo-popover {
    position: fixed;
    z-index: 100;
    -webkit-app-region: no-drag;
    max-width: calc(100vw - 12px);
    max-height: calc(100vh - 12px);
    overflow: auto;
    padding: 5px;
    background: var(--popover);
    border: 1px solid var(--line-strong);
    border-radius: 9px;
    box-shadow: 0 6px 22px rgb(0 0 0 / .24);
    color: var(--text);
    font-size: 13px;
  }
  .memo-popover[hidden] { display: none; }
  .memo-popover:has(> .memo-full):not([hidden]) { display: flex; flex-direction: column; width: 296px; }
  .memo-popover .memo-full {
    min-height: min(48px, 25vh);
    max-height: min(70vh, 400px);
    overflow: auto;
    overscroll-behavior: contain;
    padding: 6px 9px 9px;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    user-select: text;
    line-height: 1.55;
  }
  .memo-popover .memo-full:not(:only-child) { border-bottom: 1px solid var(--line-strong); margin-bottom: 4px; }
  .memo-popover .memo-full-title { font-size: 14px; font-weight: 600; }
  .memo-popover .memo-full-content:not(:empty) { margin-top: 5px; color: var(--secondary); }
  .memo-popover .memo-options { display: grid; gap: 2px; flex: none; }
  .memo-popover .memo-options.colors { grid-template-columns: repeat(2, 1fr); }
  .memo-popover .memo-caption { padding: 4px 9px 6px; color: var(--muted); font-size: 12px; }
  .memo-popover button {
    display: flex;
    align-items: center;
    gap: 6px;
    min-height: 28px;
    padding: 4px 9px;
    border: 0;
    border-radius: 5px;
    background: transparent;
    color: inherit;
    cursor: pointer;
    white-space: nowrap;
  }
  .memo-popover button:is(:hover, :focus-visible, [aria-pressed="true"]) { background: var(--surface-hover); }
  .memo-popover button[aria-pressed="true"] { box-shadow: inset 0 0 0 1px var(--accent); }
  .memo-popover .memo-swatch { width: 10px; height: 10px; border-radius: 50%; border: 1px solid var(--line-strong); }
`;

export const memoScript = String.raw`
    function renderMemos() {
      updateMemoList(payload?.memos || [], showDoneMemos);
    }

    const updateMemoList = (() => {
      const list = $("memoList");
      const archive = $("btnMemoMenu");
      const rows = new Map();
      const saving = new Set();
      const colors = new Map([
        ["default", ["无标签", "transparent"]], ["amber", ["琥珀", "#fbbf24"]],
        ["sky", ["天空", "#38bdf8"]], ["emerald", ["翡翠", "#34d399"]],
        ["rose", ["玫瑰", "#fb7185"]], ["violet", ["紫罗兰", "#a78bfa"]],
      ]);

      // Only static SVG and markup are parsed. Even memo IDs stay out of HTML and selectors.
      const marker = document.createElement("template");
      marker.innerHTML = '<svg width=".75em" height=".7em" viewBox="0 0 12 12" aria-hidden="true"><circle cx="4" cy="6" r="4"/></svg>';
      const template = document.createElement("template");
      template.innerHTML =
        '<div class="memo-row">' +
          '<button type="button" class="check"></button>' +
          '<div class="memo-copy"><div class="memo-title"></div></div>' +
          '<div class="memo-actions">' +
            '<button type="button" class="memo-action pin"><svg viewBox="0 0 16 16" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 2h12M8 14V5m-4 4 4-4 4 4"/></svg></button>' +
            '<button type="button" class="memo-action tag" aria-label="设置标签" aria-haspopup="dialog"><svg viewBox="0 0 16 16" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" aria-hidden="true"><path d="M5 1.5v13M11 1.5v13M1.5 5h13M1.5 11h13"/></svg></button>' +
            '<button type="button" class="memo-action delete" aria-label="删除待办"><svg viewBox="0 0 16 16" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="2.6" aria-hidden="true"><path d="m3 3 10 10M3 13 13 3"/></svg></button>' +
          '</div>' +
        '</div>';
      const empty = document.createElement("div");
      empty.className = "empty";
      const tip = document.createElement("div");
      tip.id = "memoTip";
      tip.className = "memo-tip hidden";
      tip.style.position = "fixed";
      tip.setAttribute("role", "tooltip");
      const pop = document.createElement("div");
      pop.className = "memo-popover";
      pop.setAttribute("role", "dialog");
      pop.hidden = true;
      document.body.append(tip, pop);
      let tipTarget = null;
      let tipTimer;
      let opener = null;

      function position(box, target) {
        const rect = target.getBoundingClientRect();
        const gap = 6;
        const left = (rect.left + rect.right - box.offsetWidth) / 2;
        const below = rect.bottom + gap;
        const top = below + box.offsetHeight + gap <= innerHeight ? below : rect.top - box.offsetHeight - gap;
        box.style.left = Math.max(gap, Math.min(left, innerWidth - box.offsetWidth - gap)) + "px";
        box.style.top = Math.max(gap, top) + "px";
      }

      function hideTip() {
        clearTimeout(tipTimer);
        tipTarget = null;
        tip.classList.add("hidden");
      }

      function showTip(target, message) {
        hideTip();
        if (!target.isConnected || opener) return;
        tipTarget = target;
        tip.textContent = message;
        tip.classList.remove("hidden");
        position(tip, target);
      }

      const tipSelector = ".memo-action, .check, .memo-copy[data-tip]";
      const tipText = target => target.dataset.tip || target.getAttribute("aria-label");
      list.addEventListener("pointerover", (event) => {
        const target = event.target.closest(tipSelector);
        if (!target || target.contains(event.relatedTarget) || opener) return;
        hideTip();
        tipTarget = target;
        tipTimer = setTimeout(() => showTip(target, tipText(target)), 240);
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

      function closePop(restoreFocus = false) {
        hideTip();
        if (!opener) return;
        const target = opener;
        opener = null;
        pop.hidden = true;
        pop.replaceChildren();
        target.setAttribute("aria-expanded", "false");
        if (restoreFocus && target.isConnected) target.focus({ preventScroll: true });
      }

      function dismissOutside(event) {
        if (opener && !pop.contains(event.target) && !opener.contains(event.target)) closePop();
      }
      document.addEventListener("pointerdown", dismissOutside, true);
      document.addEventListener("focusin", dismissOutside);
      document.addEventListener("keydown", (event) => {
        if (event.key !== "Escape" || !opener) return;
        event.preventDefault();
        event.stopPropagation();
        closePop(true);
      }, true);
      list.addEventListener("scroll", () => closePop());
      window.addEventListener("resize", () => closePop());
      window.addEventListener("blur", () => closePop());

      // Keep the editor fields from the latest sync. Sending done would reset doneAt.
      function patchMemo(memo, patch) {
        const { id, title, content, pinned, color, remindAt, source } = memo;
        return bridge.upsertMemo({ id, title, content, pinned, color, remindAt, source, ...patch });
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

      // Keep the reading area independently scrollable above the reminder controls.
      const full = document.createElement("div");
      full.className = "memo-full";
      full.tabIndex = 0;
      const fullTitle = document.createElement("div");
      fullTitle.className = "memo-full-title";
      const fullContent = document.createElement("div");
      fullContent.className = "memo-full-content";
      full.append(fullTitle, fullContent);

      function updateFullText(memo) {
        if (fullTitle.textContent !== memo.title) fullTitle.textContent = memo.title;
        if (fullContent.textContent !== (memo.content || "")) fullContent.textContent = memo.content || "";
      }

      function openPop(target, memo) {
        const same = opener === target;
        closePop();
        if (same) return;
        opener = target;
        target.setAttribute("aria-expanded", "true");
        const isTag = target.classList.contains("tag");
        const caption = document.createElement("div");
        caption.className = "memo-caption";
        caption.textContent = isTag ? "颜色标签" : memo.remindAt ? "提醒 · " + fmtDue(memo.remindAt) : "稍后提醒";
        pop.setAttribute("aria-label", isTag ? caption.textContent : memo.done ? "归档详情" : "便签详情与提醒");
        const options = document.createElement("div");
        options.className = isTag ? "memo-options colors" : "memo-options";
        function option(label, change) {
          const button = document.createElement("button");
          button.type = "button";
          button.textContent = label;
          button.onclick = () => {
            closePop(true);
            void changeMemo(memo.id, change);
          };
          options.append(button);
          return button;
        }
        if (isTag) {
          colors.forEach(([label, hex], color) => {
            const button = option(label, current => patchMemo(current, { color }));
            button.dataset.color = color;
            button.setAttribute("aria-pressed", String(color === (memo.color || "default")));
            const swatch = document.createElement("span");
            swatch.className = "memo-swatch";
            swatch.style.backgroundColor = hex;
            button.prepend(swatch);
          });
        } else if (!memo.done) {
          for (const minutes of [10, 30, 60]) {
            option(minutes === 60 ? "1 小时后" : minutes + " 分钟后",
              current => bridge.snoozeMemo(current.id, minutes)).dataset.snooze = String(minutes);
          }
          if (memo.remindAt) option("取消提醒", current => patchMemo(current, { remindAt: null }));
        }
        if (!isTag) {
          updateFullText(memo);
          pop.append(full);
        }
        if (isTag || !memo.done) pop.append(caption, options);
        pop.hidden = false;
        position(pop, target);
        full.scrollTop = 0;
        const focus = isTag ? options.querySelector('[aria-pressed="true"]') || options.firstElementChild : full;
        focus.focus({ preventScroll: true });
      }

      list.addEventListener("click", (event) => {
        const target = event.target.closest("button, .memo-copy, .memo-due");
        const row = target?.closest(".memo-row");
        if (!row) return;
        const id = row.dataset.memoId;
        const memo = rows.get(id)?.memo;
        if (!memo || saving.has(id)) return;
        hideTip();
        if (target.matches(".check")) void changeMemo(id, m => bridge.toggleMemoDone(id, !m.done));
        else if (target.matches(".delete")) void changeMemo(id, () => bridge.deleteMemo(id));
        else if (target.matches(".pin")) void changeMemo(id, m => patchMemo(m, { pinned: !m.pinned }));
        else if (target.matches(".tag")) openPop(target, memo);
        else openPop(row.querySelector(".memo-copy"), memo);
      });
      list.addEventListener("keydown", (event) => {
        if (event.target.matches('.memo-copy[role="button"]') && (event.key === "Enter" || event.key === " ")) {
          event.preventDefault();
          event.target.click();
        }
      });
      archive.onclick = () => {
        closePop();
        showDoneMemos = !showDoneMemos;
        renderMemos();
        list.scrollTop = 0;
      };

      function paintRow(row, memo, day, timing) {
        row.dataset.memoId = memo.id;
        row.classList.toggle("done", !!memo.done);
        const check = row.querySelector(".check");
        check.classList.toggle("checked", !!memo.done);
        check.classList.toggle("pinned", !!memo.pinned);
        check.setAttribute("aria-label", memo.done ? "恢复待办" : "完成待办");
        check.setAttribute("aria-pressed", String(!!memo.done));
        const copy = row.querySelector(".memo-copy");
        copy.tabIndex = 0;
        copy.setAttribute("role", "button");
        copy.setAttribute("aria-haspopup", "dialog");
        if (!memo.done) copy.dataset.tip = day ? fmtDue(memo.remindAt) + " · 调整提醒" : "设置提醒";
        copy.setAttribute("aria-description", memo.done ? "查看全文" : copy.dataset.tip);
        if (opener === copy) updateFullText(memo);
        const color = colors.has(memo.color) ? memo.color : "default";
        row.dataset.color = color;
        const title = copy.querySelector(".memo-title");
        title.textContent = memo.title;
        if (color !== "default") {
          const dot = marker.content.firstElementChild.cloneNode(true);
          dot.setAttribute("fill", colors.get(color)[1]);
          title.prepend(dot);
        }
        row.querySelector(".tag").setAttribute("aria-description", colors.get(color)[0]);
        copy.querySelector(".memo-content")?.remove();
        if (memo.content) {
          const content = document.createElement("div");
          content.className = "memo-content";
          content.textContent = memo.content;
          copy.append(content);
        }
        row.querySelector(".memo-due")?.remove();
        if (day) {
          const due = document.createElement("span");
          due.className = "memo-due" + (timing ? " " + timing : "");
          due.textContent = day;
          copy.after(due);
        }
        const pin = row.querySelector(".pin");
        pin.setAttribute("aria-label", memo.pinned ? "取消置顶" : "置顶待办");
        pin.setAttribute("aria-pressed", String(!!memo.pinned));
      }

      // Sync also runs on timer and chat changes. Keep row identity, focus and open editors.
      const fields = ["title", "content", "pinned", "color", "done", "remindAt", "source"];
      return (memos, archived) => {
        const pending = memos.filter(m => !m.done);
        const visible = archived ? memos.filter(m => m.done) : pending;
        const count = $("memoCount");
        const countText = pending.length ? " " + pending.length : "";
        if (count && count.textContent !== countText) count.textContent = countText;
        const label = archived ? "返回" : "归档";
        if (archive.textContent !== label) {
          archive.textContent = label;
          archive.setAttribute("aria-pressed", String(archived));
        }
        const ids = new Set(visible.map(m => m.id));
        for (const [id, entry] of rows) {
          if (ids.has(id)) continue;
          entry.node.remove();
          rows.delete(id);
        }
        if (!visible.length) {
          const text = archived ? "暂无归档" : memos.length ? "全部已完成" : "暂无便签";
          if (empty.textContent !== text) empty.textContent = text;
          if (!empty.isConnected) list.append(empty);
        } else empty.remove();
        const now = Date.now();
        visible.forEach((memo, index) => {
          const entry = rows.get(memo.id);
          const node = entry?.node || template.content.firstElementChild.cloneNode(true);
          const day = !memo.done && memo.remindAt ? dayGroup(memo.remindAt) : "";
          const timing = day && memo.remindAt <= now ? "overdue" : day === "今天" ? "today" : "";
          if (!entry || entry.day !== day || entry.timing !== timing || fields.some(k => entry.memo[k] !== memo[k])) {
            paintRow(node, memo, day, timing);
            rows.set(memo.id, { node, memo: { ...memo }, day, timing });
          }
          const at = list.children[index];
          if (node !== at) list.insertBefore(node, at || null);
        });
        if (payload?.state?.activeTab && payload.state.activeTab !== "memos") closePop();
        else if (opener && !opener.isConnected) closePop();
        else if (tipTarget && !tipTarget.isConnected) hideTip();
      };
    })();
`;
