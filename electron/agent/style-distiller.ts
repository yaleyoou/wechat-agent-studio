import type { DistillStyleStats } from "../../shared/types.js";

export const STYLE_DISTILL_START = "<!-- STYLE_DISTILL_START -->";
export const STYLE_DISTILL_END = "<!-- STYLE_DISTILL_END -->";

export interface ParsedChatTurn {
  sender: string;
  isSelf: boolean;
  text: string;
}

export interface ParsedStyleCorpus {
  selfUtterances: string[];
  dialoguePairs: Array<{ peer: string; self: string }>;
  stats: DistillStyleStats;
}

const NOISE_ONLY_RE =
  /^(?:\[(?:图片|动画表情|表情|语音|视频|文件|链接|位置|转账|红包|名片|通话|撤回了一条消息|系统消息|Chat History|Image|Sticker|Voice|File|Video)[^\]]*\]|撤回了一条消息|拍了拍|你撤回了一条消息|以上是打招呼的内容|我们已经成为朋友|以下为新消息|\s*)$/i;

/**
 * Redacts private numbers, credentials, emails, and verification codes locally
 * before any chat corpus is sent to an LLM or saved to memory.md.
 */
export function redactSensitiveChatText(raw: string): { text: string; count: number } {
  let count = 0;
  const sub = (input: string, re: RegExp, repl: string | ((m: string, ...args: string[]) => string)): string =>
    input.replace(re, (...args) => {
      count += 1;
      return typeof repl === "function" ? repl(args[0], ...args.slice(1)) : repl;
    });

  let out = raw;
  out = sub(out, /\bsk-[A-Za-z0-9_-]{12,}\b/g, "[密钥]");
  out = sub(out, /\bwxk_[A-Za-z0-9_-]{12,}\b/g, "[令牌]");
  out = sub(out, /((?:验证码|校验码|动态码|取件码|密码)[：:\s是为其为]{0,4})\d{4,8}\b/gi, "$1[已脱敏]");
  out = sub(out, /(?<!\d)1[3-9]\d{9}(?!\d)/g, "[手机号]");
  out = sub(out, /(?<!\d)[1-9]\d{5}(?:19|20)\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])\d{3}[\dXx](?!\d)/g, "[身份证号]");
  out = sub(out, /(?<!\d)\d{16,19}(?!\d)/g, "[卡号]");
  out = sub(out, /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, "[邮箱]");
  return { text: out, count };
}

function normalizeSender(name: string): string {
  return name.trim().replace(/^["'「」【】\[\]]+|["'「」【】\[\]]+$/g, "").trim();
}

function isSelfSender(sender: string, selfNameSet: Set<string>): boolean {
  const clean = normalizeSender(sender).toLowerCase();
  if (!clean) return false;
  if (clean === "我" || clean === "me" || clean === "self" || clean === "本人") return true;
  return selfNameSet.has(clean);
}

function cleanMessageBody(raw: string): string {
  return raw
    .replace(/\r\n/g, "\n")
    .replace(/[\u200B-\u200D\uFEFF]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function tryParseJsonExport(rawText: string, selfNameSet: Set<string>): ParsedChatTurn[] | null {
  const trimmed = rawText.trim();
  if (!trimmed.startsWith("[") && !trimmed.startsWith("{")) return null;
  try {
    const parsed = JSON.parse(trimmed) as unknown;
    let list: unknown[] = [];
    if (Array.isArray(parsed)) {
      list = parsed;
    } else if (parsed && typeof parsed === "object") {
      const obj = parsed as Record<string, unknown>;
      for (const key of ["messages", "items", "records", "data", "list"]) {
        if (Array.isArray(obj[key])) {
          list = obj[key] as unknown[];
          break;
        }
      }
    }
    if (list.length === 0) return null;

    const turns: ParsedChatTurn[] = [];
    for (const item of list) {
      if (!item || typeof item !== "object") continue;
      const r = item as Record<string, unknown>;
      const bodyRaw =
        r.content ?? r.text ?? r.body ?? r.StrContent ?? r.message ?? r.msg ?? "";
      const text = cleanMessageBody(typeof bodyRaw === "string" ? bodyRaw : "");
      if (!text || NOISE_ONLY_RE.test(text)) continue;

      const senderRaw =
        r.senderName ?? r.sender ?? r.nickName ?? r.NickName ?? r.author ?? r.from ?? r.talker ?? "";
      const sender = typeof senderRaw === "string" ? normalizeSender(senderRaw) : "";

      let isSelf = false;
      if (typeof r.isSelf === "boolean") isSelf = r.isSelf;
      else if (typeof r.isSend === "boolean") isSelf = r.isSend;
      else if (typeof r.IsSender === "number") isSelf = r.IsSender === 1;
      else if (typeof r.is_sender === "number") isSelf = r.is_sender === 1;
      else if (r.direction === "outgoing" || r.role === "user") isSelf = true;
      else isSelf = isSelfSender(sender, selfNameSet);

      turns.push({ sender: sender || (isSelf ? "我" : "对方"), isSelf, text });
    }
    return turns.length > 0 ? turns : null;
  } catch {
    return null;
  }
}

function parseCsvRows(rawText: string): string[][] {
  const text = rawText.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const rows: string[][] = [];
  let row: string[] = [];
  let cur = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"' && text[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cur += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(cur.trim());
      cur = "";
    } else if (ch === "\n") {
      row.push(cur.trim());
      if (row.some((cell) => cell.length > 0)) {
        rows.push(row);
      }
      row = [];
      cur = "";
    } else {
      cur += ch;
    }
  }
  row.push(cur.trim());
  if (row.some((cell) => cell.length > 0)) {
    rows.push(row);
  }
  return rows;
}

function tryParseCsvExport(rawText: string, selfNameSet: Set<string>): ParsedChatTurn[] | null {
  const rows = parseCsvRows(rawText);
  if (rows.length < 2) return null;
  const header = rows[0].map((h) => h.toLowerCase());
  const contentIdx = header.findIndex((h) =>
    ["strcontent", "content", "text", "message", "msg", "body", "内容"].includes(h)
  );
  if (contentIdx < 0) return null;
  const senderIdx = header.findIndex((h) =>
    ["nickname", "sender", "sendername", "from", "author", "发送者", "昵称"].includes(h)
  );
  const isSenderIdx = header.findIndex((h) =>
    ["issender", "is_sender", "issend", "isself", "direction"].includes(h)
  );

  const turns: ParsedChatTurn[] = [];
  for (const cols of rows.slice(1)) {
    const text = cleanMessageBody(cols[contentIdx] || "");
    if (!text || NOISE_ONLY_RE.test(text)) continue;
    const sender = senderIdx >= 0 ? normalizeSender(cols[senderIdx] || "") : "";
    let isSelf = false;
    if (isSenderIdx >= 0) {
      const flag = (cols[isSenderIdx] || "").toLowerCase();
      isSelf = flag === "1" || flag === "true" || flag === "outgoing" || flag === "self";
    } else {
      isSelf = isSelfSender(sender, selfNameSet);
    }
    turns.push({ sender: sender || (isSelf ? "我" : "对方"), isSelf, text });
  }
  return turns.length > 0 ? turns : null;
}

/**
 * Parses pasted WeChat macOS / desktop / mobile text logs:
 * - "我 2026-12-30 13:08:19\n消息内容"
 * - "我 13:08\n消息内容"
 * - "[2026-12-30 13:08] 我: 消息内容"
 * - "我: 消息内容" / "我：消息内容"
 * - Plain lines when `allLinesAreSelf` is true or no speaker headers exist
 */
export function parsePastedChatText(
  rawText: string,
  selfNames: string[],
  allLinesAreSelf = false
): ParsedChatTurn[] {
  const selfNameSet = new Set(
    selfNames.map((n) => normalizeSender(n).toLowerCase()).filter(Boolean)
  );

  if (!allLinesAreSelf) {
    const jsonTurns = tryParseJsonExport(rawText, selfNameSet);
    if (jsonTurns) return jsonTurns;
    const csvTurns = tryParseCsvExport(rawText, selfNameSet);
    if (csvTurns) return csvTurns;
  }

  const lines = rawText.replace(/\r\n/g, "\n").split("\n");
  if (allLinesAreSelf) {
    return lines
      .map((l) => cleanMessageBody(l))
      .filter((t) => t.length >= 1 && !NOISE_ONLY_RE.test(t))
      .map((text) => ({ sender: selfNames[0] || "我", isSelf: true, text }));
  }

  // Pattern A: WeChat Mac/PC copy-paste header line "Nickname 2026-12-30 13:08:19" or "Nickname 13:08" or "Nickname 12/30 13:08"
  const wechatHeaderRe =
    /^([^\s:：][^:：\n]{0,36}?)\s+(?:(?:\d{4}[-/年]\d{1,2}[-/月]\d{1,2}日?|\d{1,2}[-/月]\d{1,2}日?|昨天|今天|星期[一二三四五六日天]|周[一二三四五六日天])\s+)?\d{1,2}:\d{2}(?::\d{2})?$/;
  // Pattern B: "[2026-12-30 13:08] Nickname: msg"
  const bracketInlineRe =
    /^\[[^\]]{4,26}\]\s*([^:：\n]{1,36}?)\s*[:：]\s*(.+)$/;
  // Pattern C: "Nickname: msg" (avoid matching URLs like https:// or time like 13:08)
  const colonInlineRe =
    /^(?!https?:\/\/)(?!\d{1,2}:\d{2})([^:：\s][^:：\n]{0,30}?)\s*[:：]\s*(.+)$/;
  // Pure timestamp separator lines like "13:08" or "2026年12月30日 13:08"
  const pureTimeLineRe =
    /^(?:(?:\d{4}[-/年]\d{1,2}[-/月]\d{1,2}日?|\d{1,2}[-/月]\d{1,2}日?|昨天|今天|星期[一二三四五六日天]|周[一二三四五六日天])\s*)?\d{1,2}:\d{2}(?::\d{2})?$/;

  const turns: ParsedChatTurn[] = [];
  let currentSender: string | null = null;
  let currentLines: string[] = [];
  let headerHits = 0;

  const flushCurrent = () => {
    if (!currentSender || currentLines.length === 0) {
      currentLines = [];
      return;
    }
    const text = cleanMessageBody(currentLines.join(" "));
    currentLines = [];
    if (!text || NOISE_ONLY_RE.test(text)) return;
    turns.push({
      sender: currentSender,
      isSelf: isSelfSender(currentSender, selfNameSet),
      text,
    });
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      flushCurrent();
      continue;
    }
    if (pureTimeLineRe.test(line)) {
      flushCurrent();
      continue;
    }

    const hm = line.match(wechatHeaderRe);
    if (hm) {
      flushCurrent();
      currentSender = normalizeSender(hm[1]);
      headerHits += 1;
      continue;
    }

    const bm = line.match(bracketInlineRe);
    if (bm) {
      flushCurrent();
      headerHits += 1;
      const sender = normalizeSender(bm[1]);
      const text = cleanMessageBody(bm[2]);
      if (text && !NOISE_ONLY_RE.test(text)) {
        turns.push({ sender, isSelf: isSelfSender(sender, selfNameSet), text });
      }
      currentSender = null;
      continue;
    }

    if (!currentSender) {
      const cm = line.match(colonInlineRe);
      if (cm) {
        headerHits += 1;
        const sender = normalizeSender(cm[1]);
        const text = cleanMessageBody(cm[2]);
        if (text && !NOISE_ONLY_RE.test(text)) {
          turns.push({ sender, isSelf: isSelfSender(sender, selfNameSet), text });
        }
        continue;
      }
    }

    if (currentSender) {
      currentLines.push(line);
    }
  }
  flushCurrent();

  // If no structured speaker headers were detected at all, fall back to treating lines as self utterances
  if (headerHits === 0 && turns.length === 0) {
    return lines
      .map((l) => cleanMessageBody(l))
      .filter((t) => t.length >= 2 && !NOISE_ONLY_RE.test(t) && !pureTimeLineRe.test(t))
      .map((text) => ({ sender: selfNames[0] || "我", isSelf: true, text }));
  }

  return turns;
}

function extractTopCatchphrases(utterances: string[]): string[] {
  const freq = new Map<string, number>();
  const candidates = [
    "我趣", "真的假的", "牛逼", "666", "有感觉吗", "我肚肚呀", "我肚肚", "太坏了", "妈呀",
    "哈哈哈", "哈哈", "hh", "hhh", "好嘞", "行呀", "行吧", "嗯嗯", "好滴", "确实",
    "离谱", "笑死", "绝了", "咋啦", "啥玩意", "没毛病", "可以的", "差不多", "晚点看",
    "无语", "救命", "太抽象", "抽象", "牛哇", "冲", "okk", "ok", "okok", "呜呜", "哎呀",
    "没事", "拉倒", "算了", "懂了", "破防", "绷不住", "麻了", "汗流浃背", "好家伙",
  ];
  for (const u of utterances) {
    const lower = u.toLowerCase();
    for (const phrase of candidates) {
      if (lower.includes(phrase)) {
        freq.set(phrase, (freq.get(phrase) || 0) + 1);
      }
    }
    // Also count short standalone utterances (2-5 chars) repeated across messages
    const trimmed = u.replace(/[！!？?。.~～\s]+$/g, "").trim();
    if (trimmed.length >= 2 && trimmed.length <= 5 && !/\d/.test(trimmed)) {
      freq.set(trimmed, (freq.get(trimmed) || 0) + 1);
    }
  }
  return Array.from(freq.entries())
    .filter(([, c]) => c >= 2)
    .sort((a, b) => b[1] - a[1] || b[0].length - a[0].length)
    .slice(0, 12)
    .map(([p]) => p);
}

export function buildCorpusFromTurns(turns: ParsedChatTurn[]): ParsedStyleCorpus {
  const selfSet = new Set<string>();
  const selfUtterances: string[] = [];
  const dialoguePairs: Array<{ peer: string; self: string }> = [];
  let redactedItems = 0;

  for (let i = 0; i < turns.length; i++) {
    const cur = turns[i];
    if (!cur.isSelf) continue;
    const red = redactSensitiveChatText(cur.text);
    redactedItems += red.count;
    const clean = red.text.trim();
    if (!clean || clean.length < 1 || NOISE_ONLY_RE.test(clean)) continue;
    if (!selfSet.has(clean)) {
      selfSet.add(clean);
      selfUtterances.push(clean);
    }

    // Pair with immediately preceding non-self turn for authentic Few-Shot context
    if (i > 0 && !turns[i - 1].isSelf) {
      const prevRed = redactSensitiveChatText(turns[i - 1].text);
      redactedItems += prevRed.count;
      const peerText = prevRed.text.trim();
      if (peerText.length >= 2 && peerText.length <= 120 && clean.length >= 2 && clean.length <= 140) {
        dialoguePairs.push({ peer: peerText, self: clean });
      }
    }
  }

  const total = Math.max(1, selfUtterances.length);
  const totalChars = selfUtterances.reduce((acc, s) => acc + s.length, 0);
  const periodCount = selfUtterances.filter((s) => s.endsWith("。")).length;
  const spaceBreakCount = selfUtterances.filter((s) => /[\u4e00-\u9fa5]\s+[\u4e00-\u9fa5]/.test(s)).length;

  return {
    selfUtterances,
    dialoguePairs,
    stats: {
      sampleCount: selfUtterances.length,
      pairCount: dialoguePairs.length,
      avgChars: selfUtterances.length ? Math.round((totalChars / total) * 10) / 10 : 0,
      periodRatePct: selfUtterances.length ? Math.round((periodCount / total) * 100) : 0,
      spaceBreakRatePct: selfUtterances.length ? Math.round((spaceBreakCount / total) * 100) : 0,
      topCatchphrases: extractTopCatchphrases(selfUtterances),
      redactedItems,
    },
  };
}

export function buildStyleDistillPrompt(params: {
  selfLabel: string;
  corpus: ParsedStyleCorpus;
  existingMemory: string;
}): string {
  const { selfLabel, corpus, existingMemory } = params;
  const sampleSlice = corpus.selfUtterances.slice(0, 140);
  const pairSlice = corpus.dialoguePairs.slice(0, 40);
  const { stats } = corpus;

  return [
    "你是一名精通「中文口语人格蒸馏（类似 ex-skill / soul.md）」与「中文去 AI 味（Humanizer-zh）」的语言分析专家。",
    `请根据下面从用户「${selfLabel}」真实微信聊天记录中提取的脱敏语料，为微信聊天 Agent 提炼一份可直接写入 memory.md 的「真实说话风格档案」。`,
    "",
    "=== 本地客观统计（供精确参考） ===",
    `- 有效本人发言条数：${stats.sampleCount} 条（含 ${stats.pairCount} 组上下文对答）`,
    `- 平均单条长度：${stats.avgChars} 字`,
    `- 句尾使用全角句号「。」比例：${stats.periodRatePct}%`,
    `- 中文短句内使用空格断句比例：${stats.spaceBreakRatePct}%`,
    stats.topCatchphrases.length > 0
      ? `- 高频复现口癖/语气词：${stats.topCatchphrases.join("、")}`
      : "- 高频口癖：请从下方原文语料中直接提炼",
    "",
    pairSlice.length > 0
      ? [
          "=== 真实对话上下文片段（已脱敏） ===",
          ...pairSlice.map((p, idx) => `${idx + 1}. 对方：${p.peer}\n   我：${p.self}`),
          "",
        ].join("\n")
      : "",
    "=== 本人真实发言样本（已脱敏） ===",
    ...sampleSlice.map((u, idx) => `${idx + 1}. ${u}`),
    "",
    existingMemory.trim()
      ? `=== 当前 memory.md 已有内容摘要（避免重复啰嗦，重点补强真实语言习惯与原味 Few-Shot） ===\n${existingMemory.slice(0, 1200)}\n`
      : "",
    "=== 输出格式要求（严格遵守） ===",
    "1. 只输出可直接粘贴进 memory.md 的纯 Markdown 段落，不要任何寒暄、解释或代码块围栏（不要 ```markdown）。",
    "2. 必须包含且仅包含以下三个二级/三级小节：",
    "   ## 真实聊天风格档案（自动蒸馏）",
    "   ### 语言指纹与表达习惯（4～6 条精炼要点：句长节奏、标点/空格断句、情绪与幽默方式、赞同/拒绝/敷衍时的习惯）",
    "   ### 高频口头禅与语气词（列出真实样本中出现的口癖并标清用法，绝不编造样本里没出现的词）",
    "   ### 真实口语 Few-Shot 示范（精选或轻度脱敏 6～10 组真实对答，格式为 `- 对方：...` 与 `- 你：...`，必须忠实保留原汁原味的口语与标点习惯）",
    "3. 严格依据语料提炼，严禁编造人物经历或具体隐私信息（人名、具体地址、手机号、金额等一律泛化脱敏）。",
    "4. 语言风格本身必须极度克制、去 AI 味，杜绝任何“值得注意的是 / 总体而言 / 赋能 / 闭环”等套话。",
  ]
    .filter(Boolean)
    .join("\n");
}

export function mergeStyleSectionIntoMemory(existingMemory: string, distilledMarkdown: string): string {
  const cleanDistilled = distilledMarkdown
    .replace(/^```(?:markdown|md)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
  if (!cleanDistilled) return existingMemory;

  const block = `${STYLE_DISTILL_START}\n${cleanDistilled}\n${STYLE_DISTILL_END}`;
  const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pairRe = new RegExp(
    `${escapeRe(STYLE_DISTILL_START)}[\\s\\S]*?${escapeRe(STYLE_DISTILL_END)}`,
    "g"
  );
  const strayRe = new RegExp(
    `(?:${escapeRe(STYLE_DISTILL_START)}|${escapeRe(STYLE_DISTILL_END)})`,
    "g"
  );

  // Strip any duplicate blocks or malformed/reversed stray markers, preserving user content before/after the first valid block
  const firstStart = existingMemory.indexOf(STYLE_DISTILL_START);
  const firstEnd = firstStart >= 0 ? existingMemory.indexOf(STYLE_DISTILL_END, firstStart) : -1;
  if (firstStart >= 0 && firstEnd > firstStart) {
    const before = existingMemory.slice(0, firstStart).replace(strayRe, "").trimEnd();
    const after = existingMemory
      .slice(firstEnd + STYLE_DISTILL_END.length)
      .replace(pairRe, "")
      .replace(strayRe, "")
      .trimStart();
    return [before, block, after].filter(Boolean).join("\n\n") + "\n";
  }

  const base = existingMemory.replace(pairRe, "").replace(strayRe, "").trimEnd();
  return base ? `${base}\n\n${block}\n` : `${block}\n`;
}
