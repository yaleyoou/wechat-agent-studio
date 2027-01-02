export const memoStyle = `
  #paneMemos, #memoTip, #emojiPickerPop, #memoContextMenu, #memoUndoToast {
    font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "Helvetica Neue", sans-serif;
    color: #f3f0ea;
  }
  #paneMemos {
    --memo-scale: 1;
    --memo-inset: 14px;
    --memo-ring: #b8b3aa;
    --memo-pin: #ffcc02;
    --memo-hover: rgb(255 255 255 / .085);
    --memo-selected: rgb(255 151 0 / .13);
    --memo-badge: rgb(255 255 255 / .11);
    --memo-today: #ffb038;
    --memo-overdue: #ff7a74;
    --memo-action-scrim: rgb(28 26 23 / .92);
    text-shadow: 0 1px 2px rgb(var(--halo-ink) / calc(.72 * (1 - var(--paper-alpha))));
  }
  body[data-light="true"] #paneMemos {
    color: #1c1a17;
    --memo-ring: #767066;
    --memo-pin: #b47900;
    --memo-hover: rgb(0 0 0 / .055);
    --memo-selected: rgb(180 90 0 / .11);
    --memo-badge: rgb(0 0 0 / .075);
    --memo-today: #b45a00;
    --memo-overdue: #c5222c;
    --memo-action-scrim: rgb(250 246 238 / .94);
  }
  #paneMemos :is(.memo-list-head, .memo-row, .memo-archive-bar) button {
    display: inline-grid;
    place-items: center;
    flex: none;
    padding: 0;
    border: 0;
    background: transparent;
    color: inherit;
    font: inherit;
    cursor: pointer;
    -webkit-app-region: no-drag;
  }
  #paneMemos :is(.memo-list-head, .memo-row) button svg { display: block; pointer-events: none; }
  #paneMemos :is(.memo-list-head, .memo-row) :focus-visible {
    outline: 1.5px solid var(--accent);
    outline-offset: 1px;
  }

  /* Calm, legible header at every transparency level */
  #paneMemos > .memo-list-head {
    display: flex;
    align-items: center;
    gap: 3px;
    flex: 0 0 auto;
    min-height: calc(44px * var(--memo-scale));
    padding: 9px var(--memo-inset) 5px;
    font-size: calc(17px * var(--memo-scale));
    font-weight: 600;
    line-height: 1.3;
    user-select: none;
    -webkit-app-region: drag;
  }
  #paneMemos .memo-head-ctrl {
    opacity: .62;
    transition: opacity 140ms ease, background 120ms ease, color 120ms ease, transform 120ms ease;
  }
  #paneMemos:is(:hover, :focus-within) .memo-head-ctrl,
  #paneMemos .memo-head-ctrl:is([aria-expanded="true"], [aria-pressed="true"]) {
    opacity: 1;
  }
  #paneMemos .memo-list-head button {
    height: 25px;
    border-radius: 6px;
  }
  #paneMemos .memo-list-head button:is(:hover, :focus-visible, [aria-expanded="true"]) {
    background: var(--memo-hover);
  }
  #paneMemos #btnMemoNav { width: 25px; font-size: 15px; }
  #paneMemos #btnBoardEmoji {
    min-width: 24px;
    width: calc(24px * var(--memo-scale));
    min-height: 25px;
    height: calc(26px * var(--memo-scale));
    font-size: calc(15.5px * var(--memo-scale));
    opacity: .42;
    transition: opacity 150ms ease, background 120ms ease;
  }
  #paneMemos #btnBoardEmoji.has-emoji,
  #paneMemos:is(:hover, :focus-within) #btnBoardEmoji { opacity: 1; }

  #paneMemos .memo-title-slot {
    display: flex;
    align-items: center;
    min-width: 0;
    max-width: 100%;
    flex: 0 1 auto;
    -webkit-app-region: no-drag;
  }
  #paneMemos #boardTitle.memo-list-name {
    display: block;
    flex: 0 1 auto;
    width: auto;
    height: auto;
    min-height: calc(26px * var(--memo-scale));
    max-width: 100%;
    min-width: 0;
    padding: 2px 6px;
    margin: 0;
    border-radius: 6px;
    line-height: 1.3;
    cursor: text;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    text-align: left;
  }
  #paneMemos #boardTitle.memo-list-name:hover { background: var(--memo-hover); }
  #paneMemos .board-title-input {
    width: 132px;
    max-width: 100%;
    height: calc(26px * var(--memo-scale));
    padding: 0 6px;
    border: 1px solid var(--accent);
    border-radius: 6px;
    background: var(--popover);
    color: var(--text);
    font-size: calc(15.5px * var(--memo-scale));
    font-weight: 600;
    text-shadow: none;
    -webkit-app-region: no-drag;
  }
  #paneMemos .board-title-input:focus { outline: none; }
  #paneMemos .memo-head-drag {
    flex: 1 1 8px;
    min-width: 8px;
    align-self: stretch;
    -webkit-app-region: drag;
  }
  #paneMemos #btnMemoSearch { width: 25px; font-size: 13px; }
  #paneMemos #btnMemoSearch[aria-pressed="true"] {
    color: var(--accent);
    background: rgb(255 151 0 / .16);
  }
  #paneMemos #btnMemoMenu {
    padding: 0 7px;
    font-size: 11.5px;
    font-weight: 550;
    color: var(--secondary);
  }
  #paneMemos #btnMemoMenu[aria-pressed="true"] {
    color: var(--accent);
    background: rgb(255 151 0 / .16);
  }
  #paneMemos #btnMemoMain {
    width: 25px;
    color: var(--secondary);
  }
  #paneMemos #btnMemoMain:hover { color: var(--accent); }
  #paneMemos #btnMemoSettings { width: 25px; font-size: 14.5px; }

  /* Optional quick-search filter bar (⌘F or /) */
  .memo-search-bar {
    display: flex;
    align-items: center;
    gap: 6px;
    margin: 0 var(--memo-inset) 5px;
    padding: 0 8px;
    height: 28px;
    border-radius: 7px;
    border: 1px solid var(--line-strong);
    background: rgb(var(--ink) / .06);
    text-shadow: none;
    flex-shrink: 0;
    -webkit-app-region: no-drag;
  }
  .memo-search-bar[hidden] { display: none; }
  .memo-search-icon { color: var(--muted); flex-shrink: 0; }
  .memo-search-input {
    flex: 1;
    min-width: 0;
    border: 0;
    background: transparent;
    color: var(--text);
    font-size: 12px;
  }
  .memo-search-input:focus { outline: none; }
  .memo-search-input::placeholder { color: var(--muted); }
  .memo-search-clear {
    width: 18px;
    height: 18px;
    border: 0;
    border-radius: 50%;
    background: rgb(var(--ink) / .1);
    color: var(--secondary);
    cursor: pointer;
    font-size: 12px;
    line-height: 1;
    display: grid;
    place-items: center;
  }
  .memo-search-clear:hover { background: var(--surface-hover); color: var(--text); }

  /* Calm archive banner with batch clear */
  .memo-archive-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    margin: 0 var(--memo-inset) 4px;
    padding: 4px 8px;
    border-radius: 7px;
    background: rgb(var(--ink) / .055);
    font-size: 11.5px;
    color: var(--muted);
    text-shadow: none;
    flex-shrink: 0;
    -webkit-app-region: no-drag;
  }
  .memo-archive-bar[hidden] { display: none; }
  .memo-archive-clear {
    height: 22px;
    padding: 0 8px !important;
    border-radius: 5px;
    font-size: 11px !important;
    color: var(--danger) !important;
  }
  .memo-archive-clear:hover { background: var(--danger-soft) !important; }

  #paneMemos #memoList {
    padding: 2px var(--memo-inset) 18px;
    scroll-padding-bottom: 18px;
    scrollbar-width: thin;
    scrollbar-color: var(--line-strong) transparent;
    font-size: calc(14.5px * var(--memo-scale));
    line-height: calc(20px * var(--memo-scale));
    -webkit-app-region: no-drag;
  }
  #memoList:not(:has(:focus-visible)) {
    mask-image: linear-gradient(#000 calc(100% - 14px), transparent);
  }
  #memoList .empty {
    padding: 18px 8px;
    color: var(--muted);
    font-size: calc(13px * var(--memo-scale));
    line-height: 1.6;
    text-align: center;
    cursor: pointer;
    border-radius: 8px;
    transition: background 120ms ease, color 120ms ease;
  }
  #memoList .empty:hover { background: var(--memo-hover); color: var(--secondary); }

  /* Two-line calm, Apple Reminders / Things 3 grade row */
  #memoList .memo-row {
    position: relative;
    display: grid;
    grid-template-columns: calc(26px * var(--memo-scale)) minmax(0, 1fr) auto;
    align-items: start;
    min-height: calc(35px * var(--memo-scale));
    padding: calc(6px * var(--memo-scale)) 6px calc(6px * var(--memo-scale)) 6px;
    margin: 1px 0;
    border-radius: 8px;
    transition: background 120ms ease, opacity 120ms ease, transform 140ms ease;
  }

  #memoList .memo-row[draggable="true"] { cursor: pointer; }
  #memoList .memo-row:is(:hover, :focus-within) { background: var(--memo-hover); }
  #memoList .memo-row.selected {
    background: var(--memo-selected);
    box-shadow: inset 0 0 0 1px rgb(255 151 0 / .28);
  }
  #memoList .memo-row.dragging {
    opacity: .34;
    transform: scale(0.985);
    cursor: grabbing;
  }

  /* Linear-style crisp insertion indicator with endpoint dot */
  #memoList .memo-row.drop-before::before,
  #memoList .memo-row.drop-after::after {
    content: "";
    position: absolute;
    left: 6px;
    right: 6px;
    height: 2px;
    border-radius: 99px;
    background: var(--accent);
    box-shadow: 0 0 8px rgb(255 151 0 / .55);
    pointer-events: none;
    z-index: 6;
  }
  #memoList .memo-row.drop-before::before { top: -1px; }
  #memoList .memo-row.drop-after::after { bottom: -1px; }

  /* Subtle hover-revealed drag handle on the far left */
  #memoList .memo-drag-grip {
    position: absolute;
    left: -10px;
    top: 50%;
    transform: translateY(-50%);
    width: 10px;
    height: 18px;
    display: grid;
    place-items: center;
    color: var(--muted);
    opacity: 0;
    pointer-events: none;
    transition: opacity 130ms ease;
  }
  #memoList .memo-row[draggable="true"]:hover .memo-drag-grip { opacity: .68; }

  /* Color-tinted tactile checkbox ring */
  #memoList .memo-row .check {
    position: relative;
    width: calc(22px * var(--memo-scale));
    height: calc(22px * var(--memo-scale));
    margin-top: 0px;
    justify-items: center;
    border-radius: 50%;
    color: var(--memo-ring);
    transition: transform 140ms cubic-bezier(0.22, 1.3, 0.36, 1), color 120ms ease;
  }
  #memoList .memo-row .check:hover { transform: scale(1.1); }
  #memoList .memo-row .check:active { transform: scale(0.92); }
  #memoList .check::before {
    content: "";
    box-sizing: border-box;
    width: calc(16.5px * var(--memo-scale));
    height: calc(16.5px * var(--memo-scale));
    box-shadow: inset 0 0 0 1.65px currentColor;
    border-radius: 50%;
    transition: background 120ms ease, box-shadow 120ms ease;
  }
  #memoList .memo-row[data-color="amber"] .check { color: #fbbf24; }
  #memoList .memo-row[data-color="sky"] .check { color: #38bdf8; }
  #memoList .memo-row[data-color="emerald"] .check { color: #34d399; }
  #memoList .memo-row[data-color="rose"] .check { color: #fb7185; }
  #memoList .memo-row[data-color="violet"] .check { color: #a78bfa; }
  #memoList .check.pinned { color: var(--memo-pin); }
  #memoList .check:is(:hover, :focus-visible) { color: #34d399; }
  #memoList .done .check { color: #34d399; }
  #memoList .done .check::before { background: currentColor; box-shadow: inset 0 0 0 1.65px currentColor; }
  #memoList .done .check::after {
    content: "";
    position: absolute;
    left: 50%;
    top: 47%;
    width: calc(4.2px * var(--memo-scale));
    height: calc(7.6px * var(--memo-scale));
    border: solid #0f172a;
    border-width: 0 2px 2px 0;
    transform: translate(-50%, -55%) rotate(45deg);
  }

  /* Two-line clean memo copy */
  #memoList .memo-copy {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
    padding: 0 6px 0 3px;
    border-radius: 5px;
    cursor: pointer;
  }
  #memoList .memo-title-line {
    display: flex;
    align-items: center;
    gap: 5px;
    min-width: 0;
  }
  #memoList .memo-pin-mark {
    color: var(--memo-pin);
    font-size: 10.5px;
    line-height: 1;
    flex-shrink: 0;
    opacity: .9;
  }
  #memoList .memo-emoji {
    font-size: calc(13.5px * var(--memo-scale));
    line-height: 1;
    flex-shrink: 0;
  }
  #memoList .memo-title {
    min-width: 0;
    flex: 1;
    font-weight: 460;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  #memoList .memo-subtitle {
    min-width: 0;
    font-size: calc(11.5px * var(--memo-scale));
    line-height: 1.38;
    color: var(--muted);
    opacity: .88;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  #memoList .done .memo-title { color: var(--muted); text-decoration: line-through; opacity: .78; }
  #memoList .done .memo-subtitle { opacity: .6; }

  /* True inline quick-rename input right on the row */
  #memoList .memo-inline-input {
    width: 100%;
    min-width: 0;
    height: calc(22px * var(--memo-scale));
    padding: 0 5px;
    margin: -1px 0;
    border: 1px solid var(--accent);
    border-radius: 5px;
    background: var(--popover);
    color: var(--text);
    font-size: calc(14px * var(--memo-scale));
    font-weight: 500;
    text-shadow: none;
  }
  #memoList .memo-inline-input:focus { outline: none; }

  /* Trailing due badge (exact time!) */
  #memoList .memo-trailing {
    display: flex;
    align-items: center;
    padding-top: 1px;
    justify-self: end;
  }
  #memoList .memo-due {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    max-width: 112px;
    height: calc(20px * var(--memo-scale));
    padding: 0 6px;
    border-radius: 5px;
    background: var(--memo-badge);
    font-size: calc(11px * var(--memo-scale));
    font-weight: 500;
    line-height: 1;
    color: var(--secondary);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
    text-shadow: none;
    transition: background 120ms ease, color 120ms ease;
  }
  #memoList .memo-due:hover { background: rgb(255 151 0 / .22); color: var(--accent); }
  #memoList .memo-due.today { color: var(--memo-today); }
  #memoList .memo-due.overdue {
    color: var(--memo-overdue);
    background: var(--danger-soft);
    font-weight: 600;
  }

  /* Zero-layout-jump frosted hover actions overlay (no text reflow!) */
  #memoList .memo-actions {
    position: absolute;
    right: 4px;
    top: 50%;
    transform: translateY(-50%) translateX(3px);
    display: flex;
    align-items: center;
    gap: 2px;
    padding: 2px 3px 2px 14px;
    border-radius: 7px;
    background: linear-gradient(90deg, transparent 0%, var(--memo-action-scrim) 18%, var(--memo-action-scrim) 100%);
    opacity: 0;
    pointer-events: none;
    text-shadow: none;
    transition: opacity 120ms ease, transform 130ms ease;
    z-index: 4;
  }
  #memoList .memo-row:is(:hover, :focus-within):not(.editing-inline):not(.shattering) .memo-actions {
    opacity: 1;
    pointer-events: auto;
    transform: translateY(-50%) translateX(0);
  }
  #memoList .memo-actions .memo-action {
    width: 24px;
    height: 24px;
    border-radius: 6px;
    color: var(--secondary);
    transition: background 110ms ease, color 110ms ease, transform 110ms ease;
  }
  #memoList .memo-action:hover { background: var(--surface-hover); color: var(--text); }
  #memoList .memo-action.remind:hover { color: var(--accent); }
  #memoList .memo-action.pin[aria-pressed="true"] { color: var(--memo-pin); }
  #memoList .memo-action.pin:hover { color: var(--memo-pin); }
  #memoList .memo-action.delete:hover { background: var(--danger-soft); color: var(--danger); }

  /* Entrance & shatter particle animations */
  @keyframes memoEnter {
    from { opacity: 0; transform: translateY(-6px) scale(0.985); }
    to { opacity: 1; transform: translateY(0) scale(1); }
  }
  #memoList .memo-row.memo-enter {
    animation: memoEnter 220ms cubic-bezier(0.22, 1, 0.36, 1) both;
  }
  #memoShatterCanvas {
    position: fixed;
    inset: 0;
    width: 100%;
    height: 100%;
    pointer-events: none;
    z-index: 95;
  }
  @keyframes memoCheckPop {
    0% { transform: scale(0.84); }
    45% { transform: scale(1.28); }
    75% { transform: scale(0.95); }
    100% { transform: scale(1); }
  }
  @keyframes memoRingBurst {
    0% { box-shadow: 0 0 0 0 rgba(52, 211, 153, 0.72); }
    100% { box-shadow: 0 0 0 11px rgba(52, 211, 153, 0); }
  }
  @keyframes memoStrikeSweep {
    from { transform: scaleX(0); }
    to { transform: scaleX(1); }
  }
  @keyframes memoReenter {
    from { opacity: 0; transform: translateY(4px) scale(0.985); }
    to { opacity: 1; transform: translateY(0) scale(1); }
  }
  #memoList .memo-row.shattering {
    pointer-events: none;
    overflow: hidden;
    background: transparent !important;
    border-left-color: transparent !important;
  }
  #memoList .memo-row.shattering .memo-actions,
  #memoList .memo-row.shattering .memo-drag-grip { display: none !important; }
  #memoList .memo-row.shattering .check { color: #34d399; }
  #memoList .memo-row.shattering .check::before {
    background: #34d399;
    box-shadow: inset 0 0 0 1.65px #34d399;
    animation: memoCheckPop 220ms cubic-bezier(0.22, 1.3, 0.36, 1) forwards, memoRingBurst 360ms ease-out forwards;
  }
  #memoList .memo-row.shattering .check::after {
    content: "";
    position: absolute;
    left: 50%;
    top: 47%;
    width: calc(4.2px * var(--memo-scale));
    height: calc(7.6px * var(--memo-scale));
    border: solid #0f172a;
    border-width: 0 2px 2px 0;
    transform: translate(-50%, -55%) rotate(45deg);
    animation: memoCheckPop 220ms cubic-bezier(0.22, 1.3, 0.36, 1) forwards;
  }
  #memoList .memo-row.shattering .memo-title { position: relative; opacity: 0.72; }
  #memoList .memo-row.shattering .memo-title::after {
    content: "";
    position: absolute;
    left: 0;
    right: 0;
    top: 52%;
    height: 1.5px;
    border-radius: 99px;
    background: currentColor;
    transform-origin: left center;
    animation: memoStrikeSweep 130ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
  }
  #memoList .memo-row.shattering .memo-copy,
  #memoList .memo-row.shattering .memo-trailing,
  #memoList .memo-row.shattering .check {
    clip-path: inset(0 0 0 0);
    transition: clip-path 230ms cubic-bezier(0.42, 0, 0.2, 1), opacity 200ms ease, filter 200ms ease, transform 220ms ease;
  }
  #memoList .memo-row.shattering.dissolving .check {
    opacity: 0;
    transform: scale(0.65);
    filter: blur(1px);
  }
  #memoList .memo-row.shattering.dissolving .memo-copy,
  #memoList .memo-row.shattering.dissolving .memo-trailing {
    clip-path: inset(0 0 0 100%);
    opacity: 0;
    filter: blur(1.2px);
    transform: translateX(6px);
  }
  #memoList .memo-row.shattering.collapsing {
    height: 0 !important;
    min-height: 0 !important;
    padding-top: 0 !important;
    padding-bottom: 0 !important;
    margin-top: 0 !important;
    margin-bottom: 0 !important;
    opacity: 0;
    transition: height 190ms cubic-bezier(0.32, 0, 0.2, 1), opacity 150ms ease, padding 190ms ease, margin 190ms ease;
  }
  #memoList .memo-row.memo-reenter {
    animation: memoReenter 260ms cubic-bezier(0.22, 1, 0.36, 1) both;
  }

  /* Always-ready zero-friction inline quick-add footer (Apple Reminders / 小黄条 style) */
  .memo-quick-box {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 7px 12px 8px;
    border-top: 1px solid var(--line);
    background: rgb(var(--paper) / max(.28, calc(var(--paper-alpha) * .85)));
    flex-shrink: 0;
    -webkit-app-region: no-drag;
    transition: background 150ms ease, border-color 150ms ease;
  }
  #paneMemos.composing .memo-quick-box {
    background: var(--popover);
    border-top-color: var(--line-strong);
    padding: 9px 12px 10px;
    text-shadow: none;
  }
  .compose-title-row {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .compose-plus-glyph {
    width: 22px;
    height: 22px;
    display: grid;
    place-items: center;
    color: var(--accent);
    font-size: 16px;
    font-weight: 500;
    flex-shrink: 0;
  }
  #paneMemos.composing .compose-plus-glyph { display: none; }
  .compose-emoji-btn {
    width: 25px;
    height: 25px;
    display: none;
    place-items: center;
    border: 1px solid var(--line);
    border-radius: 6px;
    background: transparent;
    color: var(--muted);
    cursor: pointer;
    font-size: 14px;
    flex-shrink: 0;
  }
  #paneMemos.composing .compose-emoji-btn { display: grid; }
  .compose-emoji-btn:hover { background: var(--surface-hover); color: var(--text); }
  .memo-input {
    min-width: 0;
    flex: 1;
    height: 26px;
    padding: 0 2px;
    border: 0;
    background: transparent;
    color: var(--text);
    font-size: calc(13.5px * var(--memo-scale));
    font-weight: 450;
  }
  .memo-input::placeholder { color: var(--secondary); opacity: .72; font-weight: 400; }
  .memo-input:focus { outline: none; }
  .compose-kbd {
    font: 10.5px/1 -apple-system, sans-serif;
    padding: 2px 5px;
    border-radius: 4px;
    background: rgb(var(--ink) / .11);
    color: var(--secondary);
    opacity: .72;
    flex-shrink: 0;
    pointer-events: none;
  }
  #paneMemos.composing .compose-kbd { display: none; }
  .compose-close {
    width: 22px;
    height: 22px;
    display: none;
    place-items: center;
    border: 0;
    border-radius: 5px;
    background: transparent;
    color: var(--muted);
    cursor: pointer;
    font-size: 15px;
    flex-shrink: 0;
  }
  #paneMemos.composing .compose-close { display: grid; }
  .compose-close:hover { background: var(--surface-hover); color: var(--text); }

  .compose-extras {
    display: none;
    flex-direction: column;
    gap: 6px;
  }
  #paneMemos.composing .compose-extras { display: flex; }

  .compose-smart-hint {
    align-self: flex-start;
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 3px 9px;
    border: 1px solid rgb(255 151 0 / .42);
    border-radius: 99px;
    background: rgb(255 151 0 / .14);
    color: var(--accent);
    cursor: pointer;
    font-size: 11px;
    font-weight: 500;
  }
  .compose-smart-hint:hover { background: rgb(255 151 0 / .24); }
  .compose-smart-hint[hidden] { display: none; }

  .memo-notes-input {
    width: 100%;
    min-height: 30px;
    max-height: 110px;
    padding: 5px 8px;
    resize: none;
    border: 1px solid var(--line);
    border-radius: 6px;
    background: rgb(var(--ink) / .045);
    color: var(--secondary);
    font-size: calc(12.5px * var(--memo-scale));
    line-height: 1.45;
  }
  .memo-notes-input[hidden] { display: none; }
  .memo-notes-input:focus { border-color: var(--accent); outline: none; color: var(--text); }
  .memo-notes-input::placeholder { color: var(--muted); opacity: .78; }

  .compose-bar {
    display: flex;
    align-items: center;
    gap: 5px;
    flex-wrap: wrap;
  }
  .compose-chip {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    height: 23px;
    padding: 0 7px;
    border: 1px solid var(--line-strong);
    border-radius: 99px;
    background: transparent;
    color: var(--secondary);
    cursor: pointer;
    font-size: 11px;
    max-width: 148px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .compose-chip:hover { border-color: var(--accent); color: var(--text); }
  .compose-chip.active, .compose-chip[aria-pressed="true"] {
    background: rgb(255 151 0 / .16);
    border-color: var(--accent);
    color: var(--accent);
    font-weight: 550;
  }
  .color-dots {
    display: inline-flex;
    align-items: center;
    gap: 4px;
  }
  .color-dot-btn {
    width: 14px;
    height: 14px;
    padding: 0;
    border: 1.5px solid var(--line-strong);
    border-radius: 50%;
    background: transparent;
    cursor: pointer;
    position: relative;
    transition: transform 110ms ease;
  }
  .color-dot-btn:hover { transform: scale(1.15); }
  .color-dot-btn[aria-pressed="true"] {
    box-shadow: 0 0 0 1.5px var(--popover), 0 0 0 3px var(--accent);
  }
  .color-dot-btn[data-color="default"]::after {
    content: "";
    position: absolute;
    inset: 2px;
    border-radius: 50%;
    background: linear-gradient(135deg, transparent 44%, var(--muted) 45%, var(--muted) 55%, transparent 56%);
  }
  .compose-submit {
    margin-left: auto;
    height: 24px;
    padding: 0 10px;
    border: 0;
    border-radius: 6px;
    background: var(--accent);
    color: var(--check-ink);
    cursor: pointer;
    font-size: 11.5px;
    font-weight: 600;
  }
  .compose-submit:hover { filter: brightness(1.07); }

  /* Crisp opaque Detail Sheet (zero ghosting bleed-through) */
  @keyframes detailSlideIn {
    from { opacity: 0; transform: translateY(8px); }
    to { opacity: 1; transform: translateY(0); }
  }
  .memo-detail-sheet {
    position: absolute;
    inset: 0;
    z-index: 25;
    display: flex;
    flex-direction: column;
    overflow: hidden;
    background: rgb(var(--paper) / .99);
    backdrop-filter: blur(22px);
    color: var(--text);
    text-shadow: none;
    -webkit-app-region: no-drag;
    animation: detailSlideIn 150ms cubic-bezier(0.22, 1, 0.36, 1) both;
  }
  .memo-detail-sheet[hidden] { display: none !important; }
  .detail-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    padding: 9px 12px 8px;
    border-bottom: 1px solid var(--line);
    flex-shrink: 0;
  }
  .detail-back {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    height: 26px;
    padding: 0 8px;
    border: 0;
    border-radius: 6px;
    background: transparent;
    color: var(--text);
    cursor: pointer;
    font-size: 12.5px;
    font-weight: 550;
  }
  .detail-back:hover { background: var(--surface-hover); }
  .detail-head-actions { display: flex; align-items: center; gap: 4px; }
  .detail-head-btn {
    height: 25px;
    padding: 0 8px;
    border: 1px solid var(--line-strong);
    border-radius: 6px;
    background: transparent;
    color: var(--secondary);
    cursor: pointer;
    font-size: 11.5px;
    white-space: nowrap;
  }
  .detail-head-btn:hover { background: var(--surface-hover); color: var(--text); }
  .detail-head-btn[aria-pressed="true"] {
    background: rgb(255 151 0 / .16);
    border-color: var(--accent);
    color: var(--accent);
    font-weight: 550;
  }
  .detail-head-btn.danger { color: var(--danger); border-color: rgb(255 110 110 / .32); }
  .detail-head-btn.danger:hover { background: var(--danger-soft); }

  .detail-body {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    padding: 12px 14px;
    display: flex;
    flex-direction: column;
    gap: 10px;
    scrollbar-width: thin;
    scrollbar-color: var(--line-strong) transparent;
  }
  .detail-title-row {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .detail-emoji-btn {
    width: 32px;
    height: 32px;
    display: grid;
    place-items: center;
    border: 1px solid var(--line-strong);
    border-radius: 8px;
    background: rgb(var(--ink) / .04);
    color: var(--muted);
    cursor: pointer;
    font-size: 17px;
    flex-shrink: 0;
  }
  .detail-emoji-btn:hover { background: var(--surface-hover); color: var(--text); border-color: var(--accent); }
  .detail-title-input {
    min-width: 0;
    flex: 1;
    height: 34px;
    padding: 0 8px;
    border: 1px solid transparent;
    border-radius: 7px;
    background: rgb(var(--ink) / .04);
    color: var(--text);
    font-size: calc(16px * var(--memo-scale));
    font-weight: 600;
  }
  .detail-title-input:focus { border-color: var(--accent); background: rgb(var(--ink) / .07); outline: none; }

  .detail-content-input {
    width: 100%;
    flex: 1 0 auto;
    min-height: 112px;
    padding: 10px 11px;
    resize: vertical;
    border: 1px solid var(--line);
    border-radius: 8px;
    background: rgb(var(--ink) / .04);
    color: var(--text);
    font-size: calc(13.5px * var(--memo-scale));
    line-height: 1.65;
    user-select: text;
  }
  .detail-content-input:focus { border-color: var(--accent); outline: none; }
  .detail-content-input::placeholder { color: var(--muted); opacity: .78; }

  .detail-meta-card {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 7px 10px;
    border: 1px solid var(--line);
    border-radius: 8px;
    background: rgb(var(--ink) / .03);
  }
  .detail-remind-btn {
    flex: 1;
    min-width: 0;
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 2px 0;
    border: 0;
    background: transparent;
    color: var(--secondary);
    cursor: pointer;
    font-size: 12.5px;
    text-align: left;
  }
  .detail-remind-btn:hover { color: var(--accent); }
  .detail-remind-btn.has-remind { color: var(--accent); font-weight: 550; }
  .detail-remind-btn.overdue { color: var(--danger); }
  .detail-remind-clear {
    width: 22px;
    height: 22px;
    display: grid;
    place-items: center;
    border: 0;
    border-radius: 5px;
    background: transparent;
    color: var(--muted);
    cursor: pointer;
    font-size: 14px;
    flex-shrink: 0;
  }
  .detail-remind-clear:hover { background: var(--surface-hover); color: var(--danger); }
  .detail-remind-clear[hidden] { display: none; }

  .detail-colors-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 6px 10px;
    border: 1px solid var(--line);
    border-radius: 8px;
    background: rgb(var(--ink) / .03);
  }
  .detail-meta-label { font-size: 11.5px; color: var(--muted); }
  .detail-colors { display: flex; align-items: center; gap: 8px; }
  .detail-colors .color-dot-btn { width: 18px; height: 18px; }

  .detail-foot {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 8px 12px 9px;
    border-top: 1px solid var(--line);
    flex-shrink: 0;
  }
  .detail-status {
    font-size: 11px;
    color: var(--muted);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .detail-save-btn {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    height: 27px;
    padding: 0 11px;
    border: 0;
    border-radius: 6px;
    background: var(--accent);
    color: var(--check-ink);
    cursor: pointer;
    font-size: 12px;
    font-weight: 600;
    flex-shrink: 0;
  }
  .detail-save-btn:hover { filter: brightness(1.07); }
  .detail-save-btn kbd { font: 10px/1 -apple-system, sans-serif; opacity: .78; }

  /* Native-feel macOS Row Context Menu */
  #memoContextMenu {
    position: fixed;
    z-index: 112;
    min-width: 176px;
    padding: 5px;
    border: 1px solid var(--line-strong);
    border-radius: 10px;
    background: var(--popover);
    color: var(--text);
    box-shadow: 0 12px 32px rgb(0 0 0 / .34);
    text-shadow: none;
    -webkit-app-region: no-drag;
  }
  #memoContextMenu[hidden] { display: none; }
  .ctx-item {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    width: 100%;
    height: 27px;
    padding: 0 8px;
    border: 0;
    border-radius: 6px;
    background: transparent;
    color: var(--text);
    cursor: pointer;
    font-size: 12px;
    text-align: left;
  }
  .ctx-item:hover { background: var(--surface-hover); }
  .ctx-item.danger { color: var(--danger); }
  .ctx-item.danger:hover { background: var(--danger-soft); }
  .ctx-item kbd {
    font: 10.5px/1 -apple-system, sans-serif;
    color: var(--muted);
  }
  .ctx-sep { height: 1px; margin: 4px 4px; background: var(--line); }
  .ctx-colors {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 5px 8px;
  }

  /* Linear-grade floating 5s Undo Toast */
  @keyframes toastSlideUp {
    from { opacity: 0; transform: translate(-50%, 8px); }
    to { opacity: 1; transform: translate(-50%, 0); }
  }
  @keyframes toastShrink {
    from { transform: scaleX(1); }
    to { transform: scaleX(0); }
  }
  #memoUndoToast {
    position: absolute;
    left: 50%;
    bottom: 48px;
    transform: translateX(-50%);
    z-index: 90;
    max-width: calc(100% - 20px);
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 7px 10px 8px 12px;
    border-radius: 99px;
    border: 1px solid var(--line-strong);
    background: rgb(26 24 21 / .96);
    color: #f5f2eb;
    box-shadow: 0 10px 26px rgb(0 0 0 / .36);
    font-size: 12px;
    overflow: hidden;
    text-shadow: none;
    -webkit-app-region: no-drag;
    animation: toastSlideUp 180ms cubic-bezier(0.22, 1, 0.36, 1) both;
  }
  body[data-light="true"] #memoUndoToast {
    background: rgb(252 249 240 / .98);
    color: #1c1a17;
  }
  #memoUndoToast[hidden] { display: none; }
  .undo-text {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .undo-btn {
    flex-shrink: 0;
    height: 22px;
    padding: 0 8px !important;
    border: 0;
    border-radius: 99px;
    background: rgb(255 151 0 / .2) !important;
    color: var(--accent) !important;
    font-size: 11.5px !important;
    font-weight: 600;
    cursor: pointer;
  }
  .undo-btn:hover { background: rgb(255 151 0 / .32) !important; }
  .undo-progress {
    position: absolute;
    left: 10px;
    right: 10px;
    bottom: 0;
    height: 2px;
    border-radius: 99px;
    background: var(--accent);
    transform-origin: left center;
    opacity: .75;
  }

  /* Shared 20-emoji picker popover */
  #emojiPickerPop {
    position: fixed;
    z-index: 110;
    width: 204px;
    padding: 7px;
    border: 1px solid var(--line-strong);
    border-radius: 10px;
    background: var(--popover);
    color: var(--text);
    box-shadow: 0 10px 28px rgb(0 0 0 / .32);
    text-shadow: none;
    -webkit-app-region: no-drag;
  }
  #emojiPickerPop[hidden] { display: none; }
  .emoji-grid {
    display: grid;
    grid-template-columns: repeat(5, 1fr);
    gap: 3px;
  }
  .emoji-item {
    height: 32px;
    display: grid;
    place-items: center;
    border: 0;
    border-radius: 6px;
    background: transparent;
    cursor: pointer;
    font-size: 17px;
    padding: 0;
  }
  .emoji-item:hover { background: var(--surface-hover); transform: scale(1.1); }
  .emoji-item[aria-pressed="true"] {
    background: rgb(255 151 0 / .2);
    box-shadow: inset 0 0 0 1px var(--accent);
  }
  .emoji-clear {
    width: 100%;
    height: 26px;
    margin-top: 6px;
    border: 0;
    border-top: 1px solid var(--line);
    border-radius: 5px;
    background: transparent;
    color: var(--muted);
    cursor: pointer;
    font-size: 11.5px;
  }
  .emoji-clear:hover { background: var(--surface-hover); color: var(--text); }

  #memoTip.memo-tip {
    position: fixed;
    z-index: 115;
    width: max-content;
    max-width: min(280px, calc(100vw - 12px));
    padding: 5px 8px;
    border-radius: 6px;
    background: #262523;
    color: #f3f0ea;
    box-shadow: 0 4px 12px rgb(0 0 0 / .28);
    font-size: 11.5px;
    line-height: 1.45;
    overflow-wrap: anywhere;
    pointer-events: none;
    text-shadow: none;
  }
  body[data-light="true"] #memoTip { background: #fcfbf9; color: #1c1a17; border: 1px solid rgb(0 0 0 / .1); }

  @media (prefers-reduced-motion: reduce) {
    #memoList .memo-row.memo-enter,
    #memoList .memo-row.memo-reenter,
    .memo-detail-sheet,
    #memoUndoToast,
    #memoList .memo-row.shattering .check::before,
    #memoList .memo-row.shattering .check::after,
    #memoList .memo-row.shattering .memo-title::after {
      animation: none !important;
    }
  }
`;
