export const memoStyle = `
  #paneMemos, #memoTip {
    font-family: "PingFang SC", sans-serif;
    color: #eee;
    text-shadow: none;
  }
  #paneMemos {
    --memo-inset: 21.5px;
    --memo-row-height: 34.5px;
    --memo-ring: #a6a6a6;
    --memo-pin: #ffcc02;
    --memo-hover: rgb(255 255 255 / .06);
    --memo-badge: #4c4c4c;
    --memo-today: #ff8800;
    --memo-overdue: #ff7770;
  }
  body[data-light="true"] #paneMemos {
    color: #191919;
    --memo-ring: #727272;
    --memo-pin: #b47900;
    --memo-hover: rgb(0 0 0 / .06);
    --memo-badge: #e8e8e8;
    --memo-today: #a95700;
    --memo-overdue: #b12028;
  }
  #paneMemos :is(.memo-list-head, .memo-row) button {
    display: grid;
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

  #paneMemos > .memo-list-head {
    display: flex;
    align-items: center;
    flex: 0 0 57.5px;
    padding: 13.5px var(--memo-inset) 0;
    font-size: 20.25px;
    font-weight: 600;
    line-height: 28px;
    user-select: none;
  }
  /* Keep Tab access without reserving space to the left of the resting title. */
  #paneMemos:not(:hover, :has(:focus-visible)) .memo-list-head button {
    position: absolute;
    opacity: 0;
    pointer-events: none;
  }
  #paneMemos .memo-list-name { -webkit-app-region: drag; }
  #paneMemos .memo-list-head button { height: 26px; border-radius: 5px; }
  #paneMemos .memo-list-head button:is(:hover, :focus-visible, [aria-expanded="true"]) {
    background: var(--memo-hover);
  }
  #paneMemos #btnMemoNav { width: 22.5px; margin-right: 10px; }
  #paneMemos #btnMemoSettings { width: 22.5px; margin-left: auto; }
  #paneMemos #btnMemoMenu { margin-left: 12px; color: color-mix(in srgb, currentColor 32%, transparent); }
  #paneMemos #btnMemoMenu:is(:hover, :focus-visible, [aria-pressed="true"]) { color: inherit; }
  #paneMemos :is(.memo-list-name, .memo-title, .memo-content, .memo-due) {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  #paneMemos #memoList {
    padding: 0 var(--memo-inset) 24px;
    scroll-padding-bottom: 24px;
    scrollbar-width: none;
    font-size: 16.2px;
    line-height: 22px;
    -webkit-app-region: no-drag;
  }
  #paneMemos:not(.composing) #memoList { margin-bottom: 47.5px; }
  #memoList:not(:has(:focus-visible)) {
    mask-image: linear-gradient(#000 calc(100% - 24px), transparent);
  }
  #memoList .empty {
    padding: 0 0 0 30.5px;
    color: var(--muted);
    font-size: inherit;
    line-height: var(--memo-row-height);
    text-align: left;
  }
  #memoList .memo-row {
    display: grid;
    grid-template-columns: 30.5px minmax(0, 1fr) auto;
    align-items: center;
    height: var(--memo-row-height);
    border-radius: 3px;
  }
  #memoList .memo-row:is(:hover, :has(:focus-visible)) { background: var(--memo-hover); }
  #memoList .memo-row .check {
    position: relative;
    height: 26px;
    justify-items: start;
    padding-left: 3px;
    border-radius: 5px;
    color: var(--memo-ring);
  }
  #memoList .check::before {
    content: "";
    box-sizing: border-box;
    width: 17.5px;
    height: 17.5px;
    box-shadow: inset 0 0 0 1.5px currentColor;
    border-radius: 50%;
  }
  #memoList .check:is(.pinned, :hover, :focus-visible), #memoList .done .check { color: var(--memo-pin); }
  #memoList .done .check::before { background: currentColor; }
  #memoList .done .check::after {
    content: "";
    position: absolute;
    left: 9px;
    top: 7.5px;
    width: 4px;
    height: 8px;
    border: solid var(--check-ink);
    border-width: 0 2px 2px 0;
    transform: rotate(45deg);
  }
  #memoList .memo-copy {
    display: flex;
    align-items: baseline;
    gap: 6px;
    min-width: 0;
    margin-right: 6px;
    border-radius: 3px;
  }
  #memoList .memo-copy[role="button"] { cursor: pointer; }
  #memoList .memo-content { flex: 1; font-size: 13px; color: var(--muted); }
  #memoList .done .memo-copy { color: var(--muted); text-decoration: line-through; }

  /* Stack the date and tools in one grid cell so the ellipsis stays put. */
  #memoList :is(.memo-due, .memo-actions) { grid-area: 1 / 3; justify-self: end; }
  #memoList .memo-due {
    max-width: 92px;
    padding: 0 3px;
    border-radius: 5px;
    background: var(--memo-badge);
    font-size: 12.15px;
    line-height: 20px;
  }
  #memoList .memo-due.today { color: var(--memo-today); }
  #memoList .memo-due.overdue { color: var(--memo-overdue); }
  #memoList .memo-actions {
    display: flex;
    gap: 8.5px;
    margin-right: 5.5px;
    opacity: 0;
    pointer-events: none;
  }
  #memoList .memo-row:is(:hover, :has(:focus-visible)) .memo-due { visibility: hidden; }
  #memoList .memo-row:is(:hover, :has(:focus-visible)) .memo-actions { opacity: 1; pointer-events: auto; }
  #memoList .memo-actions .memo-action {
    width: 20px;
    height: 20px;
    border-radius: 50%;
    font-size: 13px;
    color: #303957;
  }
  #memoList .memo-action.pin { background: #ff8800; }
  #memoList .memo-action.tag { background: #35d5f5; }
  #memoList .memo-action.delete { background: #ff5050; }
  #memoList .memo-action:is(:hover, :focus-visible) { filter: brightness(1.08); }

  #memoTip.memo-tip {
    position: fixed;
    z-index: 101;
    width: max-content;
    max-width: min(280px, calc(100vw - 12px));
    padding: 5px 7px;
    border-radius: 3px;
    background: #2c2c2c;
    font-size: 12px;
    line-height: 18px;
    overflow-wrap: anywhere;
    pointer-events: none;
  }
  body[data-light="true"] #memoTip { background: #fafafa; color: #191919; }
`;
