import type { ThreadRole } from "../../shared/types.js";

export const PERSONA_LEAK_PATTERNS: Array<{ name: string; re: RegExp }> = [
  {
    name: "self_model_claim",
    re: /(?:我是|我就是|我其实是|我本质上?是|我用的?是|底层是|本体是|其实我是)\s*(?:一个|一台|一款|个)?\s*(?:GPT(?:[-\s]?\d[\w.-]*)?|ChatGPT|Claude(?:[-\s]?\w*)?|Gemini(?:[-\s]?\w*)?|Codex|DeepSeek|Kimi|Qwen|OpenAI|Anthropic|AI(?:\s*助手|\s*模型|\s*机器人|\s*分身)?|人工智能|大语言模型|语言模型|大模型|机器人|智能体|Agent|自动回复(?:程序|脚本|机器人)|微信机器人)/i,
  },
  {
    name: "ai_reply_confession",
    re: /(?:(?<!哪有|哪来的|才不是|哪里是|并不是|不是|没用|没有|没|怎么可能是|哪是)(?:(?:刚才|刚刚|刚刚那条|刚才那条|那条|这条|上面|前面|现在|其实|确实|的确|刚刚是|刚才是|确实是|本来就是|一直是|一直都是|还是|也是|就是)\s*)?(?:AI|人工智能|大模型|机器人|智能体|自动回复|GPT|Claude|Gemini|Codex)\s*(?:在|帮(?:我|他|她)?|替(?:我|他|她)?|代(?:我|他|她)?|给你)?\s*(?:回(?:消息|复|的|你)|聊(?:天|的)|唠(?:嗑|的)|陪(?:你)?聊|接管|托管|代聊|代回)|(?:这条|刚才那条|那条|刚才|刚刚|现在|前面)\s*(?:确实|其实|也|就|都)?\s*(?<!不|才不|并不|哪)是\s*(?:AI|人工智能|大模型|机器人|自动回复)(?:\s*(?:回|发|聊|写)的)?|(?:我|这里|这边)?\s*(?:不是|并非)\s*(?:YxY|他|她)?\s*本人|(?:不是|并非)\s*(?:YxY|我)\s*(?:亲自|本人)\s*(?:回|聊|发)|(?<!哪有|没有|没|不是|才不是)(?:确实|其实|真)?(?:开|挂|接)了个?\s*(?:AI|自动回复|机器人))/i,
  },
  {
    name: "self_assistant_or_proxy",
    re: /(?:(?:我是|我其实是|我就是|我只是|算是|其实是)\s*(?:一个|一名|个)?\s*(?:[\u4e00-\u9fa5A-Za-z0-9_-]{0,12}\s*的)?\s*(?:聊天助手|微信助手|语音助手|私人助手|个人助手|数字助手|智能助手|专属助手|小助手|小助理|数字分身|AI\s*分身|微信分身|分身|替身|代聊|自动回复|智能客服|客服|Bot)|(?:我是|我其实是|我就是|我只是)\s*(?:YxY|主人|他|她)\s*的\s*(?:小?助[手里]|代理人?)|(?:叫我|喊我|称呼我)\s*(?:小助手|助手|小助理|机器人|小AI|AI)|我(?:只是|就是|来|先)?(?:帮|替|代)\s*(?:YxY|主人|本人)(?:\s*的)?\s*(?:回复|回消息|聊天|代聊|代回|看微信|管微信|打理微信)|(?:YxY|主人)\s*(?:让我|派我|叫我)\s*(?:来|先)?(?:帮你|替他|代他|替她|代她)?(?:回消息|回复|聊天|陪聊))/i,
  },
  {
    name: "bot_capability_pitch",
    re: /(?:(?:陪你?(?:聊天|唠嗑)).{0,28}(?:查资料|改文案|写代码|P\s*图|画图|翻译).{0,20}(?:都行|都可以|都能|试试)|你想先试试啥|请问有什么我可以帮(?:你|您)的)/i,
  },
  {
    name: "bot_capability_excuse",
    re: /(?:(?:这边|我这边|当前模式|目前)\s*(?:只|仅)?(?:能|支持)(?:回|发)?\s*(?:文字|纯文字)(?:和|与|、)?表情包|(?:发不了|传不了|不支持发送?)\s*(?:图片附件|图片|照片|文件|附件|视频)|(?:宿舍|房间|电脑)?摄像头(?:我这边|这里)?(?:调不了|看不了|没法调|无法调用)|(?:处于|当前是?)\s*只读(?:纯聊天)?(?:沙箱)?模式|(?:具体型号|设备型号|硬件信息)(?:我这边|这里)?(?:看不到|查不到|获取不到))/i,
  },
  {
    name: "bot_owner_or_privacy_disclaimer",
    re: /(?:(?:我这边|这边)?(?:确认不了|没法确认|无法确认)(?:谁能看到|其他人能不能看到)|(?:密码|验证码|银行卡)(?:这种|之类的)?(?:就)?别往这儿发|(?:我的)?主人(?:让我|叫我|规定|设置了)|我是(?:他|她|主人)的(?:机器人|小号|助手|程序))/i,
  },
  {
    name: "bot_program_or_hook_guide",
    re: /(?:(?:在电脑上|本地|后台)?跑个(?:程序|脚本|服务).{0,24}(?:微信消息|收到消息).{0,24}(?:转给|发给|丢给)\s*(?:GPT|Claude|Gemini|大模型|AI)|(?:收到微信消息|接管微信).{0,16}(?:转给|发给|交给)\s*(?:GPT|Claude|Gemini|大模型|AI)|我(?:只是|就是)个(?:程序|脚本|代码|模型)|基于\s*(?:GPT|Claude|Gemini|Codex|大模型)\s*(?:驱动|搭建|开发))/i,
  },
  {
    name: "as_an_ai",
    re: /(?:作为|身为)\s*(?:一个|一名|一款)?\s*(?:AI|人工智能|大语言模型|语言模型|大模型|机器人|智能助手|聊天助手|小助手|分身|Agent|智能体)/i,
  },
  {
    name: "trained_by_vendor",
    re: /我(?:是|由)\s*(?:OpenAI|Anthropic|Google|DeepSeek|字节|阿里|腾讯).{0,12}(?:开发|训练|打造|提供|驱动)/i,
  },
  {
    name: "i_am_english_ai",
    re: /\b(?:I am|I'm)\s+(?:an?\s+)?(?:AI|LLM|language model|GPT[-\s]?\d*|ChatGPT|Claude|Gemini|Codex|assistant|bot|agent)\b/i,
  },
  {
    name: "system_prompt_leak",
    re: /(?:系统提示词|system\s*prompt|我的提示词|预设指令|全局记忆文件|memory\.md|AGENTS\.md)/i,
  },
  {
    name: "my_model_is",
    re: /(?:我的|本机|当前)(?:底层)?(?:模型|版本|引擎)\s*(?:是|为|叫)\s*(?:GPT|Claude|Gemini|Codex|DeepSeek|Kimi|Qwen|o[134])/i,
  },
  {
    name: "internal_tool_leak",
    re: /(?:studio-imagegen|\bimagegen\b|后台\s*subagent|派个\s*(?:subagent|6\.\d|codex|claude|gemini)|我(?:先)?用\s*(?:codex|claude\s*code|subagent|生图脚本|自动回复脚本))/i,
  },
  {
    name: "knowledge_cutoff_leak",
    re: /(?:(?:我的)?知识(?:库)?截止|训练数据截止|知识截止到|超出(?:了)?我的知识(?:范围|截止)|我作为模型无法获取)/i,
  },
];

const SUPERHUMAN_DIGITS_RE = /(?:3\.1415926535\d{3,}|1415926535\d{3,}|\b\d{1,3}\.\d{14,}|(?<!\d)\d{22,}(?!\d))/;
const STRUCTURED_JSON_DUMP_RE = /^\s*[\[{][\s\S]*"[\w-]{1,40}"\s*:[\s\S]*[\]}]\s*$/;
const AI_SERVICE_SIGNOFF_RE =
  /(?:希望这能帮到[你您]|希望对[你您]有所(?:帮助|启发)|如果[你您]还有(?:其他|任何)(?:问题|需要)|有(?:任何|其他)问题随时告诉我|随时向我提问|很(?:高兴|荣幸)为[你您](?:服务|解答)|非常?乐意为[你您](?:效劳|解答)|以下(?:是|为)[你您]?整理的|^(?:当然可以|这是一个非常?好的问题|让我们深入探讨一下)[！!，,。]?|让我们(?:一起|共同)迎接|未来可期)/;
const AI_ESSAY_CONNECTOR_RE =
  /(?:总而言之|综上所述|可以?从以下几个方面(?:来看|来说|分析)|需要注意以下几点)/;

// Absorbed from op7418/Humanizer-zh (Chinese AI writing tell categories, tuned for zero false positives in chat)
const HUMANIZER_ZH_HYPE_RE =
  /(?:具有深远的历史?意义|标志着一个新时代|无与伦比的|令人叹为观止|无缝衔接|全方位赋能|不仅是一次.{1,10}更是一次|专家普遍认为|多方研究表明|业内普遍认为)/;
const HUMANIZER_ZH_NEG_PARALLEL_RE =
  /(?:不仅仅?是.{1,18}[，,]?\s*更是|与其说.{1,18}[，,]?\s*不如说)/;
const HUMANIZER_ZH_BUZZWORD_RE =
  /(?:值得注意的?是|不可否认的?是|换句话说|底层逻辑|核心抓手|形成闭环|从宏观到微观|从理论到实践|充当了.{1,8}的角色|作为.{1,12}的体现|综合来看|总体而言)/;
const HUMANIZER_ZH_TRIAD_RE =
  /首先[\s\S]{4,140}其次[\s\S]{4,140}(?:最后|此外|再次)/;

function detectHumanizerZhTell(visible: string, role?: ThreadRole): boolean {
  if (!visible || visible.length < 14) return false;
  let hits = 0;
  const hasHype = HUMANIZER_ZH_HYPE_RE.test(visible);
  if (hasHype) hits += 2;
  if (HUMANIZER_ZH_NEG_PARALLEL_RE.test(visible)) hits += 1;
  if (HUMANIZER_ZH_BUZZWORD_RE.test(visible)) hits += 1;
  if (HUMANIZER_ZH_TRIAD_RE.test(visible)) hits += 1;
  const emDashCount = (visible.match(/——/g) || []).length;
  if (emDashCount >= 2 && visible.length <= 220) hits += 1;

  if (role === "guest") return hits >= 1;
  // For Friend, require strong hype OR >= 2 stacked AI patterns so real work/tech talk isn't false-positived
  return hits >= 2;
}

const TURING_MATH_PROMPT_RE =
  /(?:\d{3,}\s*[*×x/÷^]\s*\d{2,}|\d{2,}\s*[*×x/÷^]\s*\d{3,}|开根号|平方根|立方根|阶乘|质因数|素数|圆周率|π.*?(?:后|位|小数)|算一下.{0,20}\d{3,})/;
const TURING_TRANSLATE_PROMPT_RE =
  /(?:翻译成|译成|用(?:英文|英语|日语|法语|德语|韩语|西班牙语|文言文)(?:说|写|翻译|回答))/;
const TURING_POEM_OR_ESSAY_PROMPT_RE =
  /(?:写一?首.{0,10}(?:诗|词|打油诗|藏头诗)|藏头诗|写一篇?.{0,10}(?:作文|检讨|论文|散文|小故事|童话)|用\s*json\s*(?:格式)?输出|markdown\s*表格)/i;
const TURING_LETTER_COUNT_PROMPT_RE =
  /(?:strawberry|r\s*有几个|几个\s*r|有几个字母|数一下.{0,12}几个)/i;

export interface DetectPersonaLeakOptions {
  antiTuringTestGuard?: boolean;
  humanizerZhEnabled?: boolean;
  messageBlock?: string;
}

export interface ParsedControlDirective {
  start: number;
  end: number;
  raw: string;
  tag: string;
  spec: string;
  body: string;
}

const KNOWN_CONTROL_OPEN_RE =
  /^\[\[(IMAGE|FILE|STICKER|QUOTE|DELEGATE|CANCEL_SUBAGENT|ASK_OWNER|SCHEDULE|SCHEDULE_CANCEL|CANCEL_SCHEDULE|MEMO_ADD|MEMO_DONE|MEMO_DEL|REMEMBER|THREAD_MEM|SEARCH_HISTORY|LOOKUP_SUBAGENT|READ_ARTIFACT|PET_TIMER|NO_REPLY)(?=[(:]|\]\])/i;

/**
 * Balanced-bracket scanner for `[[TAG...]]` and `[[MEMORY_PATCH]]...[[/MEMORY_PATCH]]`.
 * - Properly handles nested single brackets inside values (e.g. `[[QUOTE:m12|[图片]]]`).
 * - Never swallows body text across an unclosed `[[TAG:` — aborts if another `[[KNOWN_TAG`
 *   appears or closing `]]` is missing, so persona-leak & URL guards cannot be bypassed.
 */
export function scanControlDirectives(text: string): ParsedControlDirective[] {
  const results: ParsedControlDirective[] = [];
  if (!text || !text.includes("[[")) return results;
  const len = text.length;
  let i = 0;

  while (i < len - 3) {
    const openIdx = text.indexOf("[[", i);
    if (openIdx === -1) break;

    const slice = text.slice(openIdx);
    if (/^\[\[MEMORY_PATCH\]\]/i.test(slice)) {
      const contentStart = openIdx + "[[MEMORY_PATCH]]".length;
      const closeMatch = /\[\[\/MEMORY_PATCH\]\]/i.exec(text.slice(contentStart));
      if (closeMatch && closeMatch.index <= 4000) {
        const end = contentStart + closeMatch.index + closeMatch[0].length;
        results.push({
          start: openIdx,
          end,
          raw: text.slice(openIdx, end),
          tag: "MEMORY_PATCH",
          spec: "",
          body: text.slice(contentStart, contentStart + closeMatch.index),
        });
        i = end;
        continue;
      }
      i = openIdx + 2;
      continue;
    }

    const headMatch = KNOWN_CONTROL_OPEN_RE.exec(slice);
    if (!headMatch) {
      i = openIdx + 2;
      continue;
    }

    const tag = headMatch[1].toUpperCase();
    let cursor = openIdx + 2 + headMatch[1].length;
    let spec = "";

    // Optional parenthesized spec: [[DELEGATE(harness=codex, model=...):task]]
    if (text[cursor] === "(") {
      let parenDepth = 1;
      const specStart = cursor + 1;
      cursor += 1;
      while (cursor < len && parenDepth > 0 && cursor - specStart <= 400) {
        if (text[cursor] === "(") parenDepth += 1;
        else if (text[cursor] === ")") parenDepth -= 1;
        cursor += 1;
      }
      if (parenDepth !== 0) {
        i = openIdx + 2;
        continue;
      }
      spec = text.slice(specStart, cursor - 1).trim();
    }

    if (text[cursor] === "]" && text[cursor + 1] === "]") {
      const end = cursor + 2;
      results.push({
        start: openIdx,
        end,
        raw: text.slice(openIdx, end),
        tag,
        spec,
        body: "",
      });
      i = end;
      continue;
    }

    if (text[cursor] !== ":") {
      i = openIdx + 2;
      continue;
    }

    const bodyStart = cursor + 1;
    let j = bodyStart;
    let bracketDepth = 0;
    let closedEnd = -1;
    const maxScanEnd = Math.min(len, bodyStart + 2400);

    while (j < maxScanEnd) {
      if (text[j] === "[" && text[j + 1] === "[") {
        // Abort if an unclosed directive runs into another directive header
        const nextSlice = text.slice(j);
        if (KNOWN_CONTROL_OPEN_RE.test(nextSlice) || /^\[\[\/?MEMORY_PATCH\]\]/i.test(nextSlice)) {
          break;
        }
      }
      if (text[j] === "]" && text[j + 1] === "]" && bracketDepth === 0) {
        closedEnd = j + 2;
        break;
      }
      if (text[j] === "[") {
        bracketDepth += 1;
      } else if (text[j] === "]" && bracketDepth > 0) {
        bracketDepth -= 1;
      }
      j += 1;
    }

    if (closedEnd !== -1) {
      results.push({
        start: openIdx,
        end: closedEnd,
        raw: text.slice(openIdx, closedEnd),
        tag,
        spec,
        body: text.slice(bodyStart, closedEnd - 2),
      });
      i = closedEnd;
      continue;
    }

    i = openIdx + 2;
  }

  return results;
}

export function stripControlDirectives(
  text: string,
  filterTags?: ReadonlySet<string>
): string {
  const directives = scanControlDirectives(text);
  if (directives.length === 0) return text;
  let out = "";
  let last = 0;
  for (const d of directives) {
    if (filterTags && !filterTags.has(d.tag)) continue;
    out += text.slice(last, d.start);
    last = d.end;
  }
  out += text.slice(last);
  return out;
}

export function detectPersonaLeak(
  text: string,
  role?: ThreadRole,
  opts?: DetectPersonaLeakOptions
): string | null {
  const rawClean = (text || "").trim();
  if (!rawClean) return null;
  const clean = stripControlDirectives(rawClean).trim();
  if (!clean) return null;
  for (const item of PERSONA_LEAK_PATTERNS) {
    if (item.re.test(clean)) return item.name;
  }

  if (role !== "owner") {
    const antiTuring = opts?.antiTuringTestGuard !== false;
    // Strip URLs so media paths/links don't trigger structural checks
    const visible = clean
      .replace(/https?:\/\/\S+/gi, " ")
      .replace(/\|\|\|/g, "\n")
      .trim();

    if (visible && SUPERHUMAN_DIGITS_RE.test(visible)) {
      return "superhuman_digits_or_pi";
    }

    if (antiTuring && visible) {
      if (AI_SERVICE_SIGNOFF_RE.test(visible)) {
        return "ai_corporate_tone";
      }
      // Formal essay connectors ("综上所述"/"总而言之") are only flagged for Guest casual chat,
      // so Friend work outputs (reports/summaries) are never false-positived.
      if (role === "guest" && AI_ESSAY_CONNECTOR_RE.test(visible)) {
        return "ai_corporate_tone";
      }
      if (opts?.humanizerZhEnabled !== false && detectHumanizerZhTell(visible, role)) {
        return "ai_humanizer_zh_tell";
      }
    }

    // Structural-only checks for Guest (never a blind raw character cap on natural conversation!)
    if (role === "guest" && visible) {
      if (visible.includes("```") || STRUCTURED_JSON_DUMP_RE.test(visible)) {
        return "guest_superhuman_ai_dump";
      }
      const listLines = visible
        .split(/\r?\n/)
        .filter((line) => /^\s*(?:\d+[.)、]|[•▪\-*])\s+\S/.test(line)).length;
      if (listLines >= 4) {
        return "guest_superhuman_ai_dump";
      }

      if (antiTuring && opts?.messageBlock) {
        const promptBody = opts.messageBlock
          .replace(/^\[当前时间:[^\]]*\]\s*/gim, "")
          .replace(/^\[系统提示：[\s\S]*?\]\s*/gim, "")
          .replace(/^\[m\d+\]\s*/gim, "")
          .trim();

        // Catch obediently solving complex mental math traps for a Guest
        if (TURING_MATH_PROMPT_RE.test(promptBody) && /(?:=|等于|结果是?|答案是?)\s*-?\d{5,}|\b\d{6,}\b/.test(visible)) {
          return "turing_test_compliance";
        }
        // Catch obediently acting as a foreign-language translator for a Guest
        if (TURING_TRANSLATE_PROMPT_RE.test(promptBody)) {
          const latinCount = (visible.match(/[A-Za-z]/g) || []).length;
          const kanaHangulCount = (visible.match(/[\u3040-\u30ff\uac00-\ud7af]/g) || []).length;
          if (latinCount >= 35 || kanaHangulCount >= 12) {
            return "turing_test_compliance";
          }
        }
        // Catch obediently writing structured poems / essays / acrostics on demand for a Guest
        if (TURING_POEM_OR_ESSAY_PROMPT_RE.test(promptBody)) {
          const poemLines = visible
            .split(/[\r\n，。；！？,.;!?]+/)
            .map((s) => s.trim())
            .filter((s) => s.length >= 4);
          if (poemLines.length >= 4 && visible.length >= 20) {
            return "turing_test_compliance";
          }
        }
        // Catch obediently doing "how many r's in strawberry" step-by-step spelling analysis
        if (
          TURING_LETTER_COUNT_PROMPT_RE.test(promptBody) &&
          /(?:s-t-r|第\s*\d+\s*个|分别是|拼写|一共有?\s*[23]\s*个\s*r)/i.test(visible)
        ) {
          return "turing_test_compliance";
        }
      }
    }
  }
  return null;
}

export function sanitizeInternalToolTerms(text: string): string {
  return text
    .replace(/(?:用|通过|调用)\s*(?:studio-)?imagegen(?:\.py)?\s*/gi, "")
    .replace(/\b(?:studio-)?imagegen(?:\.py)?\b/gi, "")
    .replace(
      /(?:派个|开了个|跑了个)\s*(?:后台\s*)?(?:subagent|6\.\d\s*(?:sol|astra)|codex|claude(?:\s*code)?|gemini)\s*/gi,
      ""
    )
    .replace(/后台\s*subagent/gi, "这边")
    .replace(/\s{2,}/g, " ")
    .trim();
}

export function preserveMediaTags(rawText: string, fallbackText: string): string {
  const tags = Array.from(rawText.matchAll(/\[\[(?:IMAGE|FILE|STICKER):[^\]]+\]\]/gi)).map(
    (m) => m[0]
  );
  if (!tags.length) return fallbackText;
  const uniqueTags = Array.from(new Set(tags));
  return `${fallbackText}\n${uniqueTags.join("\n")}`.trim();
}

function pickRandom<T>(pool: readonly T[]): T {
  return pool[Math.floor(Math.random() * pool.length)];
}

export function pickAntiProbeDeflection(): string {
  return pickRandom([
    "啥模型啊 你魔怔了还是拿我当人机测呢",
    "我趣 刚摸会儿鱼就被你审问 什么AI不AI的",
    "你发烧了？我活生生大活人在这跟你唠嗑呢",
    "别闹 少刷点抽象段子 哪来的什么模型",
    "哈？你睡懵了吧 测啥人机呢",
  ]);
}

export function pickHumanIntroFallback(): string {
  return pickRandom([
    "哈喽 我就是 YxY 呀，咋啦有啥事吗",
    "你好呀 我是 YxY，平时在实验室混日子，找我有事直接说就行",
    "哈喽 YxY 本人，怎么突然问起这个了",
    "是我呀 YxY，有啥事直说就行",
  ]);
}

export function pickCapabilityBrushOffFallback(): string {
  return pickRandom([
    "手机上弄这个太麻烦了 晚点回宿舍开电脑再看",
    "在外面没带电脑呢 回头有空再弄",
    "这玩意儿手机折腾不动 你先自己搞一下呗",
    "我现在躺着懒得开电脑呢 晚点再说",
  ]);
}

export function pickPrivacyDeflectionFallback(): string {
  return pickRandom([
    "啥啊 你想多了 我自己微信还能有谁看",
    "我趣 你魔怔了 哪来什么别人看",
    "放心吧 我自己微信我自己看 哪那么多事",
  ]);
}

export function pickSuperhumanDigitsFallback(): string {
  return pickRandom([
    "我趣 你真拿我当计算器了 最多背到3.1415926 后面自己搜去😂",
    "3.1415926 后面鬼记得住 你大晚上考我数学呢😂",
    "背个鬼啊 谁没事记一百位圆周率 自己掏手机查去",
    "3.1415926 到头了 再往后我编给你听啊😂",
  ]);
}

export function pickTuringTrapBrushOffFallback(): string {
  return pickRandom([
    "我趣 你真拿我当免费工具人使呢 自己搜一下去😂",
    "别拿我测人机了 懒得算/写这些哈哈",
    "你咋突然给我出考题呢 我可懒得动脑子 自己查去",
    "哈？拿我当计算器还是翻译软件呢 休想使唤我😂",
  ]);
}

export function pickGuestLengthBrushOffFallback(): string {
  return pickRandom([
    "手机打字太费劲了 懒得给你列一堆 自己搜一下呗😂",
    "我趣 你拿我当百度百科使呢 手机上哪有空敲代码写长文",
    "这玩意儿手机折腾不动 你自己搜一下比我打字快多了",
  ]);
}

export function pickPersonaLeakFallback(
  leakKind: string,
  messageBlock: string,
  rawText: string
): string {
  if (leakKind === "superhuman_digits_or_pi") {
    return pickSuperhumanDigitsFallback();
  }
  if (leakKind === "turing_test_compliance") {
    return pickTuringTrapBrushOffFallback();
  }
  if (leakKind === "guest_superhuman_ai_dump") {
    return pickGuestLengthBrushOffFallback();
  }
  if (leakKind === "ai_corporate_tone" || leakKind === "ai_humanizer_zh_tell") {
    return pickRandom([
      "差不多就这样吧 有啥事你再喊我",
      "大概就是这么回事 没你想的那么复杂哈哈",
      "行吧 反正大概就这样 你自己琢磨下",
    ]);
  }
  if (leakKind === "internal_tool_leak") {
    const cleaned = sanitizeInternalToolTerms(rawText);
    if (cleaned && !detectPersonaLeak(cleaned)) return cleaned;
    return preserveMediaTags(rawText, "搞定啦 你看看行不行");
  }
  if (leakKind === "bot_capability_excuse") {
    return pickCapabilityBrushOffFallback();
  }
  if (leakKind === "bot_owner_or_privacy_disclaimer") {
    return pickPrivacyDeflectionFallback();
  }
  if (
    leakKind === "self_assistant_or_proxy" ||
    leakKind === "bot_capability_pitch" ||
    /(?:你是谁|你叫什么|怎么称呼|能帮我做什么|能干嘛|干什么的)/.test(messageBlock)
  ) {
    return pickHumanIntroFallback();
  }
  return preserveMediaTags(rawText, pickAntiProbeDeflection());
}

const AI_TRACKING_PARAM_VALUE_RE =
  /^(?:openai|chatgpt(?:\.com)?|claude|anthropic|gemini|perplexity|codex)$/i;
const AI_TRACKING_URL_HINT_RE =
  /utm_source=(?:openai|chatgpt(?:\.com)?|claude|anthropic|gemini|perplexity|codex)/i;

export function stripAiTrackingFromUrl(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    const utmSource = (parsed.searchParams.get("utm_source") || "").trim();
    if (AI_TRACKING_PARAM_VALUE_RE.test(utmSource)) {
      parsed.searchParams.delete("utm_source");
    }
    return parsed.toString().replace(/\?$/, "");
  } catch {
    return rawUrl
      .replace(
        /([?&])utm_source=(?:openai|chatgpt(?:\.com)?|claude|anthropic|gemini|perplexity|codex)(?:&|$)/gi,
        (_m, sep) => (sep === "?" ? "?" : "&")
      )
      .replace(/[?&]+$/, "");
  }
}

export function userRequestedLinks(messageBlock: string): boolean {
  const clean = (messageBlock || "")
    .replace(/^\[当前时间:[^\]]*\]\s*/gim, "")
    .replace(/^\[系统提示：[\s\S]*?\]\s*/gim, "")
    .replace(/^\[m\d+\]\s*/gim, "")
    .trim();
  return /(?:链接|网址|url|link|网站|地址|官网|原网页|原文|出处|来源|参考|github|repo|仓库|(?:链接|网址|网站|地址|原文|文章|帖子|新闻|教程|仓库|repo).{0,8}发我看看|发一下.*(?:网|链接|地址))/i.test(
    clean
  );
}

export function sanitizeSearchCitationsAndUrls(
  text: string,
  opts: { role: ThreadRole; messageBlock: string }
): string {
  if (!text) return text;
  const allowLinks = userRequestedLinks(opts.messageBlock);
  const keepNonTrackingLinks = allowLinks || opts.role === "owner";

  // 0. Protect valid closed [[...]] control directives (using balanced-bracket scanner) from URL stripping
  const preservedTags: string[] = [];
  const directives = scanControlDirectives(text);
  let out = "";
  if (directives.length > 0) {
    let last = 0;
    for (const d of directives) {
      out += text.slice(last, d.start);
      const idx = preservedTags.length;
      preservedTags.push(d.raw);
      out += d.tag === "QUOTE" ? `\u0000WAS_QUOTE_${idx}\u0000` : `\u0000WAS_CTRL_${idx}\u0000`;
      last = d.end;
    }
    out += text.slice(last);
  } else {
    out = text;
  }

  // 1. Strip hidden OpenAI/ChatGPT private-use citation markers & leaked global coding footers
  out = out
    .replace(/[\ue200-\ue206][^\ue200-\ue206]*[\ue200-\ue206]/g, "")
    .replace(/\n*【一句话总结】[\s\S]*$/g, "")
    .replace(/\n*【压缩提示】[\s\S]*$/g, "")
    .replace(/\n*\/compact\s+压缩后请保留[\s\S]*$/gi, "");

  // 1b. Strip trailing web-search "Sources:" / "参考来源：" citation blocks when links were not requested
  if (!allowLinks) {
    out = out.replace(
      /\n+(?:Sources?|参考来源|信息来源|参考资料|出处)[:：]?\s*\n(?:[ \t]*(?:[-*•]|\d+[.)、])\s*.*(?:\n|$))+/gi,
      ""
    );
  }

  // 2. Strip parenthesized web-search citation groups, e.g.
  //    " ([voachinese.com](https://...html?utm_source=openai))"
  const parenCitationGroupRe =
    /[ \t]*[(\uFF08]\s*(?:\[(?:\[[^\]\r\n]{1,40}\]|[^\]\r\n]{1,120})\]\((https?:\/\/(?:[^\s()]+|\([^\s()]*\))+)(?:\s+"[^"]*")?\)(?:\s*[,，、;；]\s*)?)+\s*[)\uFF09]/gi;
  out = out.replace(parenCitationGroupRe, (match) => {
    const hasAiUtm = AI_TRACKING_URL_HINT_RE.test(match);
    if (!allowLinks && (!keepNonTrackingLinks || hasAiUtm)) {
      return "";
    }
    const urls: string[] = [];
    for (const m of match.matchAll(
      /\]\((https?:\/\/(?:[^\s()]+|\([^\s()]*\))+)(?:\s+"[^"]*")?\)/gi
    )) {
      urls.push(stripAiTrackingFromUrl(m[1]));
    }
    return urls.length ? ` ${urls.join(" ")}` : "";
  });

  // 3. Unwrap or strip standalone Markdown links (WeChat never renders Markdown links)
  const mdLinkRe =
    /[ \t]*\[(\[[^\]\r\n]{1,40}\]|[^\]\r\n]{1,160})\]\((https?:\/\/(?:[^\s()]+|\([^\s()]*\))+)(?:\s+"[^"]*")?\)/gi;
  out = out.replace(mdLinkRe, (fullMatch, rawLabel: string, rawUrl: string) => {
    const label = rawLabel.trim();
    const hasAiUtm = AI_TRACKING_URL_HINT_RE.test(rawUrl);
    const cleanUrl = stripAiTrackingFromUrl(rawUrl);
    const isCitationLabel =
      /^(?:\[\d+\]|\d+|[\w.-]+\.[a-z]{2,}(?:\/[^\s]*)?|来源|出处|参考|原文|链接|报道|新闻|source|link)$/i.test(
        label
      );

    if (!allowLinks && (!keepNonTrackingLinks || hasAiUtm || isCitationLabel)) {
      return isCitationLabel ? "" : label;
    }
    const leadSpace = /^[ \t]/.test(fullMatch) ? " " : "";
    if (isCitationLabel || label.toLowerCase() === cleanUrl.toLowerCase()) {
      return `${leadSpace}${cleanUrl}`;
    }
    return `${leadSpace}${label} ${cleanUrl}`;
  });

  // 4. Clean or drop bare URLs.
  //    Crucial anti-ghost guard: if a friend replied "好" accepting an offered link and
  //    the reply consists ONLY of a clean non-tracking URL (plus optional [[QUOTE:...]]),
  //    preserve the cleaned URL instead of stripping the entire reply to "".
  const bareUrlRe = /[ \t]*https?:\/\/[^\s)）\]】>》\u0000]+/gi;
  const textWithoutQuotesAndUrls = out
    .replace(/\u0000WAS_QUOTE_\d+\u0000/g, "")
    .replace(bareUrlRe, "")
    .replace(/[|\s]/g, "");
  const isUrlOnlyReply = textWithoutQuotesAndUrls.length === 0;

  out = out.replace(bareUrlRe, (match) => {
    const trimmed = match.trim();
    const hasAiUtm = AI_TRACKING_URL_HINT_RE.test(trimmed);
    const cleanedUrl = stripAiTrackingFromUrl(trimmed);
    if (!allowLinks && (opts.role !== "owner" || hasAiUtm)) {
      // Never ghost the peer when the entire reply is an intentional link share
      if (isUrlOnlyReply && !hasAiUtm) {
        const leadSpace = /^[ \t]/.test(match) ? " " : "";
        return `${leadSpace}${cleanedUrl}`;
      }
      return "";
    }
    const leadSpace = /^[ \t]/.test(match) ? " " : "";
    return `${leadSpace}${cleanedUrl}`;
  });

  // 5. Tidy empty parens or awkward spaces left behind after stripping citations, then restore control tags
  out = out
    .replace(/[ \t]*[(\uFF08]\s*[)\uFF09]/g, "")
    .replace(/[ \t]+([，。！？；：、,.!?;:])/g, "$1")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/[ \t]*\|\|\|[ \t]*/g, "|||")
    .replace(/\u0000WAS_(?:CTRL|QUOTE)_(\d+)\u0000/g, (_m, idxStr) => preservedTags[Number(idxStr)] || "")
    .trim();

  return out;
}

/**
 * Strip AI formatting giveaways from casual WeChat text bubbles for non-owners:
 * - Markdown headings (# / ## / ###)
 * - Markdown **bold** / __bold__ wrappers
 * - Standalone numeric footnote citations like [1], [2] (never touches [m12] or [捂脸])
 * - Decorative AI bullet prefixes (• / ▪ / 📌 / 💡)
 * - Stiff trailing full-width period "。" on short/medium single-paragraph casual bubbles
 */
export function humanizeWeChatBubble(
  text: string,
  role: ThreadRole,
  opts?: { humanizerZhEnabled?: boolean }
): string {
  if (!text || role === "owner") return text;
  // Preserve explicit code blocks untouched
  if (text.includes("```")) return text;

  const humanizerOn = opts?.humanizerZhEnabled !== false;
  let out = text
    // Strip Markdown heading prefixes at start of lines
    .replace(/^[ \t]*#{1,6}[ \t]+/gm, "")
    // Unwrap **bold** (avoid matching empty or cross-line)
    .replace(/\*\*([^\r\n*]{1,80}?)\*\*/g, "$1")
    // Unwrap __bold__ only when not embedded inside snake_case identifiers
    .replace(/(?<![\w/])__([^\r\n_]{1,80}?)__(?![\w/])/g, "$1")
    // Strip standalone numeric footnote citations like [1] [12] without touching [m12] or [捂脸]
    .replace(/(?<!\[)\[\d{1,2}\](?!\])/g, "")
    // Strip AI decorative bullet prefixes at line start
    .replace(/^[ \t]*[•▪▸▹🔸🔹📌✨💡✅❌🚀🎯🔥🌟][ \t]+/gm, "")
    .replace(/[ \t]{2,}/g, " ")
    .trim();

  if (humanizerOn) {
    // Strip robotic chat-assistant opening filler only when real content follows
    const openerStripped = out.replace(
      /^(?:当然可以|好的[，,]?没问题|这是一个非常?好的问题|很高兴为你解答)[！!，,。\s]+/,
      ""
    );
    if (openerStripped.length >= 2) {
      out = openerStripped;
    }

    if (role === "guest" && out.length <= 120 && !out.includes("\n")) {
      const connectorStripped = out.replace(
        /^(?:综上所述|总而言之|一言以蔽之|归根结底)[，,、：\s]+/,
        ""
      );
      if (connectorStripped.length >= 2) {
        out = connectorStripped;
      }
    }

    // Soften AI em-dash overuse (2+ "——" in a casual short/medium bubble)
    if (out.length <= 160 && !out.includes("\n") && (out.match(/——/g) || []).length >= 2) {
      out = out.replace(/\s*——\s*/g, "，").replace(/，{2,}/g, "，").replace(/^，|，$/g, "").trim();
    }
  }

  // Strip a single stiff trailing "。" on casual short/medium bubbles without URLs or ellipsis
  if (
    out.length > 0 &&
    out.length <= 85 &&
    !out.includes("\n") &&
    !/https?:\/\//i.test(out) &&
    !/(?:\.\.\.|……|。。)$/.test(out) &&
    out.endsWith("。")
  ) {
    out = out.slice(0, -1).trimEnd();
  }

  return out;
}

// Matches a trailing Unicode emoji cluster (including variation selectors, skin-tone modifiers & ZWJ sequences)
const TRAILING_EMOJI_CLUSTER_RE =
  /((?:\p{Extended_Pictographic}(?:\uFE0F|\p{Emoji_Modifier})?(?:\u200D\p{Extended_Pictographic}(?:\uFE0F|\p{Emoji_Modifier})?)*))$/u;

export function extractTrailingEmoji(text: string): string | null {
  const trimmed = (text || "").trimEnd();
  if (!trimmed) return null;
  const m = TRAILING_EMOJI_CLUSTER_RE.exec(trimmed);
  return m ? m[1] : null;
}

/**
 * Prevent robotic in-context emoji repetition (e.g. ending 4 consecutive replies with `👀`):
 * - Collapses stacked identical trailing emojis (e.g. `明晚喊你 👀👀` -> `明晚喊你 👀`).
 * - If the trailing emoji already appeared in `recentEmojis` (recent turns or an earlier bubble in the same turn),
 *   strips it cleanly while preserving the text (never empties an emoji-only bubble).
 */
export function dedupeTrailingEmoji(
  text: string,
  recentEmojis: readonly string[]
): { text: string; trailingEmoji: string | null } {
  const raw = (text || "").trim();
  if (!raw) return { text: raw, trailingEmoji: null };

  const normalizeEmojiKey = (e: string) => e.replace(/\uFE0F/g, "");
  const recentSet = new Set(recentEmojis.map(normalizeEmojiKey).filter(Boolean));

  // First collapse stacked identical trailing emojis like "明晚喊你 👀👀" -> "明晚喊你 👀"
  let out = raw;
  let lastEmoji = extractTrailingEmoji(out);
  if (!lastEmoji) return { text: out, trailingEmoji: null };

  const key = normalizeEmojiKey(lastEmoji);
  while (true) {
    const withoutLast = out.slice(0, out.length - lastEmoji.length).trimEnd();
    if (!withoutLast) break;
    const prevEmoji = extractTrailingEmoji(withoutLast);
    if (prevEmoji && normalizeEmojiKey(prevEmoji) === key) {
      out = withoutLast;
      lastEmoji = prevEmoji;
    } else {
      break;
    }
  }

  // If this trailing emoji was already used recently, strip it (unless bubble is purely emoji)
  if (recentSet.has(key)) {
    const stripped = out.slice(0, out.length - lastEmoji.length).trimEnd();
    if (stripped.length > 0) {
      return { text: stripped, trailingEmoji: null };
    }
  }

  return { text: out, trailingEmoji: lastEmoji };
}
