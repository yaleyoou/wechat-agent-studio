export const memoStyle = `
  #paneMemos, #memoTip, #emojiPickerPop {
    font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "Helvetica Neue", sans-serif;
    color: #f3f0ea;
  }
  #paneMemos {
    --memo-scale: 1;
    --memo-inset: 15px;
    --memo-row-height: calc(35px * var(--memo-scale));
    --memo-ring: #b2ada4;
    --memo-pin: #ffcc02;
    --memo-hover: rgb(255 255 255 / .08);
    --memo-badge: rgb(255 255 255 / .12);
    --memo-today: #ff9d1c;
    --memo-overdue: #ff7a74;
    text-shadow: 0 1px 2px rgb(var(--halo-ink) / calc(.72 * (1 - var(--paper-alpha))));
  }
  body[data-light="true"] #paneMemos {
    color: #1c1a17;
    --memo-ring: #726d64;
    --memo-pin: #b47900;
    --memo-hover: rgb(0 0 0 / .06);
    --memo-badge: rgb(0 0 0 / .08);
    --memo-today: #b45a00;
    --memo-overdue: #b7222b;
  }
  #paneMemos :is(.memo-list-head, .memo-row) button {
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

  /* Stable header: controls softly dim at rest without removing from flow (zero title jump). */
  #paneMemos > .memo-list-head {
    display: flex;
    align-items: center;
    gap: 4px;
    flex: 0 0 auto;
    min-height: calc(46px * var(--memo-scale));
    padding: 10px var(--memo-inset) 6px;
    font-size: calc(17.5px * var(--memo-scale));
    font-weight: 600;
    line-height: 1.3;
    user-select: none;
    -webkit-app-region: drag;
  }
  #paneMemos .memo-head-ctrl {
    opacity: .34;
    transition: opacity 150ms ease, background 120ms ease, color 120ms ease;
  }
  #paneMemos:is(:hover, :focus-within) .memo-head-ctrl,
  #paneMemos .memo-head-ctrl:is([aria-expanded="true"], [aria-pressed="true"]) {
    opacity: 1;
  }
  #paneMemos .memo-list-head button {
    height: 24px;
    border-radius: 6px;
  }
  #paneMemos .memo-list-head button:is(:hover, :focus-visible, [aria-expanded="true"]) {
    background: var(--memo-hover);
  }
  #paneMemos #btnMemoNav { width: 24px; font-size: 16px; }
  #paneMemos #btnBoardEmoji {
    width: 24px;
    font-size: calc(16px * var(--memo-scale));
    opacity: .28;
    transition: opacity 150ms ease, background 120ms ease;
  }
  #paneMemos #btnBoardEmoji.has-emoji { opacity: 1; }
  #paneMemos:is(:hover, :focus-within) #btnBoardEmoji { opacity: 1; }

  #paneMemos .memo-title-slot {
    display: flex;
    align-items: center;
    min-width: 0;
    max-width: 100%;
    flex: 0 1 auto;
    -webkit-app-region: no-drag;
  }
  #paneMemos .memo-list-name {
    display: block;
    max-width: 100%;
    min-width: 0;
    padding: 1px 5px;
    margin-left: -3px;
    border-radius: 5px;
    cursor: text;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    text-align: left;
  }
  #paneMemos .memo-list-name:hover { background: var(--memo-hover); }
  #paneMemos .board-title-input {
    width: 128px;
    max-width: 100%;
    height: calc(26px * var(--memo-scale));
    padding: 0 6px;
    border: 1px solid var(--accent);
    border-radius: 5px;
    background: var(--popover);
    color: var(--text);
    font-size: calc(16px * var(--memo-scale));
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
  #paneMemos #btnMemoAdd {
    width: 24px;
    font-size: 17px;
    font-weight: 500;
  }
  #paneMemos #btnMemoMenu {
    padding: 0 6px;
    font-size: 11.5px;
    font-weight: 500;
    color: var(--secondary);
  }
  #paneMemos #btnMemoMenu[aria-pressed="true"] {
    color: var(--accent);
    background: rgb(255 151 0 / .14);
  }
  #paneMemos #btnMemoMain {
    padding: 0 7px;
    height: 22px;
    font-size: 11px;
    font-weight: 550;
    color: var(--accent);
    background: rgb(255 151 0 / .12);
    border-radius: 99px;
  }
  #paneMemos #btnMemoMain:hover { background: rgb(255 151 0 / .22); }
  #paneMemos #btnMemoSettings { width: 24px; font-size: 15px; }

  #paneMemos :is(.memo-title, .memo-content, .memo-due) {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  #paneMemos #memoList {
    padding: 2px var(--memo-inset) 16px;
    scroll-padding-bottom: 16px;
    scrollbar-width: none;
    font-size: calc(15px * var(--memo-scale));
    line-height: calc(21px * var(--memo-scale));
    -webkit-app-region: no-drag;
  }
  #memoList:not(:has(:focus-visible)) {
    mask-image: linear-gradient(#000 calc(100% - 16px), transparent);
  }
  #memoList .empty {
    padding: 12px 0 12px calc(28px * var(--memo-scale));
    color: var(--muted);
    font-size: calc(14px * var(--memo-scale));
    line-height: var(--memo-row-height);
    text-align: left;
    cursor: pointer;
  }

  #memoList .memo-row {
    display: grid;
    grid-template-columns: calc(28px * var(--memo-scale)) minmax(0, 1fr) auto;
    align-items: center;
    height: var(--memo-row-height);
    padding: 0 4px 0 0;
    border-radius: 6px;
    transition: opacity 120ms ease, background 120ms ease;
  }
  #memoList .memo-row[draggable="true"] { cursor: grab; }
  #memoList .memo-row.dragging { opacity: .38; cursor: grabbing; }
  #memoList .memo-row.drop-before { box-shadow: inset 0 2px 0 var(--accent); }
  #memoList .memo-row.drop-after { box-shadow: inset 0 -2px 0 var(--accent); }
  #memoList .memo-row:is(:hover, :focus-within) { background: var(--memo-hover); }
  #memoList .memo-row .check {
    position: relative;
    width: calc(26px * var(--memo-scale));
    height: calc(26px * var(--memo-scale));
    justify-items: start;
    padding-left: 3px;
    border-radius: 5px;
    color: var(--memo-ring);
  }
  #memoList .check::before {
    content: "";
    box-sizing: border-box;
    width: calc(16.5px * var(--memo-scale));
    height: calc(16.5px * var(--memo-scale));
    box-shadow: inset 0 0 0 1.6px currentColor;
    border-radius: 50%;
  }
  #memoList .check:is(.pinned, :hover, :focus-visible), #memoList .done .check { color: var(--memo-pin); }
  #memoList .done .check::before { background: currentColor; }
  #memoList .done .check::after {
    content: "";
    position: absolute;
    left: calc(8.5px * var(--memo-scale));
    top: calc(7.5px * var(--memo-scale));
    width: calc(4px * var(--memo-scale));
    height: calc(7.5px * var(--memo-scale));
    border: solid var(--check-ink);
    border-width: 0 2px 2px 0;
    transform: rotate(45deg);
  }

  #memoList .memo-copy {
    display: flex;
    align-items: center;
    gap: 5px;
    min-width: 0;
    height: 100%;
    margin-right: 6px;
    border-radius: 4px;
    cursor: pointer;
  }
  #memoList .memo-color-dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    flex-shrink: 0;
  }
  #memoList .memo-emoji {
    font-size: calc(14px * var(--memo-scale));
    line-height: 1;
    flex-shrink: 0;
  }
  #memoList .memo-title {
    flex: 0 1 auto;
    font-weight: 450;
  }
  #memoList .memo-note-icon {
    width: calc(11px * var(--memo-scale));
    height: calc(11px * var(--memo-scale));
    flex-shrink: 0;
    color: var(--muted);
    opacity: .72;
  }
  #memoList .memo-content {
    flex: 1 3 0;
    font-size: calc(12px * var(--memo-scale));
    color: var(--muted);
    opacity: .84;
  }
  #memoList .done .memo-copy { color: var(--muted); text-decoration: line-through; }

  /* Satisfying particle-shatter completion choreography */
  #memoShatterCanvas {
    position: fixed;
    inset: 0;
    width: 100%;
    height: 100%;
    pointer-events: none;
    z-index: 95;
  }
  @keyframes memoCheckPop {
    0% { transform: scale(0.85); }
    45% { transform: scale(1.26); }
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
  }
  #memoList .memo-row.shattering .memo-actions { display: none !important; }
  #memoList .memo-row.shattering .check {
    color: #34d399;
  }
  #memoList .memo-row.shattering .check::before {
    background: #34d399;
    box-shadow: inset 0 0 0 1.6px #34d399;
    animation: memoCheckPop 220ms cubic-bezier(0.22, 1.3, 0.36, 1) forwards, memoRingBurst 360ms ease-out forwards;
  }
  #memoList .memo-row.shattering .check::after {
    content: "";
    position: absolute;
    left: calc(8.5px * var(--memo-scale));
    top: calc(7.5px * var(--memo-scale));
    width: calc(4px * var(--memo-scale));
    height: calc(7.5px * var(--memo-scale));
    border: solid #0f172a;
    border-width: 0 2px 2px 0;
    transform: rotate(45deg);
    animation: memoCheckPop 220ms cubic-bezier(0.22, 1.3, 0.36, 1) forwards;
  }
  #memoList .memo-row.shattering .memo-copy {
    position: relative;
  }
  #memoList .memo-row.shattering .memo-title {
    position: relative;
    opacity: 0.72;
  }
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
  @media (prefers-reduced-motion: reduce) {
    #memoList .memo-row.shattering .check::before,
    #memoList .memo-row.shattering .check::after,
    #memoList .memo-row.shattering .memo-title::after {
      animation: none;
    }
  }

  #memoList .memo-trailing {
    display: flex;
    align-items: center;
    gap: 6px;
    justify-self: end;
  }
  #memoList .memo-due {
    display: inline-flex;
    align-items: center;
    gap: 2px;
    max-width: 96px;
    height: calc(20px * var(--memo-scale));
    padding: 0 6px;
    border-radius: 5px;
    background: var(--memo-badge);
    font-size: calc(11.5px * var(--memo-scale));
    line-height: 1;
    color: var(--secondary);
    font-variant-numeric: tabular-nums;
    text-shadow: none;
  }
  #memoList .memo-due:hover { background: rgb(255 151 0 / .2); color: var(--accent); }
  #memoList .memo-due.today { color: var(--memo-today); }
  #memoList .memo-due.overdue { color: var(--memo-overdue); background: var(--danger-soft); }

  #memoList .memo-actions {
    display: none;
    align-items: center;
    gap: 6px;
    text-shadow: none;
  }
  #memoList .memo-row:is(:hover, :focus-within) .memo-actions { display: flex; }
  #memoList .memo-actions .memo-action {
    width: 20px;
    height: 20px;
    border-radius: 50%;
    font-size: 12px;
    color: #1f2433;
  }
  #memoList .memo-action.pin { background: #ff9500; }
  #memoList .memo-action.detail { background: #2ecde8; }
  #memoList .memo-action.delete { background: #ff5555; color: #fff; }
  #memoList .memo-action:is(:hover, :focus-visible) { filter: brightness(1.08); transform: scale(1.05); }

  /* Calm persistent bottom add row */
  .memo-quick-add {
    display: flex;
    align-items: center;
    justify-content: space-between;
    width: 100%;
    height: 36px;
    padding: 0 var(--memo-inset);
    border: 0;
    border-top: 1px solid var(--line);
    background: transparent;
    color: var(--muted);
    cursor: pointer;
    font-size: calc(13px * var(--memo-scale));
    text-align: left;
    flex-shrink: 0;
    -webkit-app-region: no-drag;
    transition: background 120ms ease, color 120ms ease;
  }
  .memo-quick-add:hover { background: var(--memo-hover); color: var(--text); }
  .memo-quick-add kbd {
    font: 10.5px/1 -apple-system, sans-serif;
    padding: 2px 5px;
    border-radius: 4px;
    background: rgb(var(--ink) / .08);
    color: var(--muted);
    opacity: .55;
    text-shadow: none;
  }
  .memo-quick-add:hover kbd { opacity: 1; }
  #paneMemos.composing .memo-quick-add { display: none; }

  /* Rich inline compose box */
  #paneMemos:not(.composing) .memo-compose { display: none; }
  .memo-compose {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 9px 12px 10px;
    border-top: 1px solid var(--line-strong);
    background: var(--popover);
    text-shadow: none;
    flex-shrink: 0;
    -webkit-app-region: no-drag;
  }
  .compose-title-row {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .compose-emoji-btn {
    width: 26px;
    height: 26px;
    display: grid;
    place-items: center;
    border: 1px solid var(--line);
    border-radius: 6px;
    background: transparent;
    color: var(--muted);
    cursor: pointer;
    font-size: 14px;
    flex-shrink: 0;
  }
  .compose-emoji-btn:hover { background: var(--surface-hover); color: var(--text); }
  .memo-input {
    min-width: 0;
    flex: 1;
    height: 28px;
    padding: 0 2px;
    border: 0;
    background: transparent;
    color: var(--text);
    font-size: calc(14px * var(--memo-scale));
    font-weight: 500;
  }
  .memo-input::placeholder { color: var(--muted); font-weight: 400; }
  .memo-input:focus { outline: none; }
  .compose-close {
    width: 24px;
    height: 24px;
    display: grid;
    place-items: center;
    border: 0;
    border-radius: 5px;
    background: transparent;
    color: var(--muted);
    cursor: pointer;
    font-size: 16px;
    flex-shrink: 0;
  }
  .compose-close:hover { background: var(--surface-hover); color: var(--text); }

  .compose-smart-hint {
    align-self: flex-start;
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 3px 8px;
    border: 1px solid rgb(255 151 0 / .38);
    border-radius: 99px;
    background: rgb(255 151 0 / .13);
    color: var(--accent);
    cursor: pointer;
    font-size: 11px;
  }
  .compose-smart-hint:hover { background: rgb(255 151 0 / .22); }
  .compose-smart-hint[hidden] { display: none; }

  .memo-notes-input {
    width: 100%;
    min-height: 28px;
    max-height: 110px;
    padding: 5px 7px;
    resize: none;
    border: 1px solid var(--line);
    border-radius: 6px;
    background: rgb(var(--ink) / .04);
    color: var(--secondary);
    font-size: calc(12.5px * var(--memo-scale));
    line-height: 1.45;
  }
  .memo-notes-input:focus { border-color: var(--accent); outline: none; color: var(--text); }
  .memo-notes-input::placeholder { color: var(--muted); opacity: .78; }

  .compose-bar {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-wrap: wrap;
  }
  .compose-chip {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    height: 24px;
    padding: 0 8px;
    border: 1px solid var(--line-strong);
    border-radius: 99px;
    background: transparent;
    color: var(--secondary);
    cursor: pointer;
    font-size: 11px;
    max-width: 155px;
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
    gap: 5px;
  }
  .color-dot-btn {
    width: 15px;
    height: 15px;
    padding: 0;
    border: 1.5px solid var(--line-strong);
    border-radius: 50%;
    background: transparent;
    cursor: pointer;
    position: relative;
  }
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
    height: 25px;
    padding: 0 11px;
    border: 0;
    border-radius: 6px;
    background: var(--accent);
    color: var(--check-ink);
    cursor: pointer;
    font-size: 11.5px;
    font-weight: 600;
  }
  .compose-submit:hover { filter: brightness(1.07); }

  /* Full in-pane Detail Sheet for long memos */
  .memo-detail-sheet {
    position: absolute;
    inset: 0;
    z-index: 25;
    display: flex;
    flex-direction: column;
    overflow: hidden;
    background: var(--popover);
    color: var(--text);
    text-shadow: none;
    -webkit-app-region: no-drag;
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
  .detail-save-btn kbd {
    font: 10px/1 -apple-system, sans-serif;
    opacity: .78;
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
    border-radius: 5px;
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
`;
