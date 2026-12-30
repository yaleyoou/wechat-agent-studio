import path from "node:path";
import type {
  ActivityEvent,
  AgentConfig,
  ProactiveConfig,
  SendQuoteTarget,
} from "../../shared/types.js";
import type { IHubManager } from "../wechat/interface.js";
import {
  createActivityEvent,
  formatBeijingNow,
  getBeijingParts,
  isWithinActiveHours,
  loadJsonFile,
  saveJsonAtomic,
} from "./memory-manager.js";

export type OutgoingAction =
  | { kind: "text"; text: string; quote?: SendQuoteTarget }
  | { kind: "image"; filePath: string; quote?: SendQuoteTarget }
  | { kind: "file"; filePath: string }
  | { kind: "sticker"; stickerId: string };

export interface ProactiveThreadState {
  lastActivityAt: number;
  lastProactiveAt: number | null;
  unansweredCount: number;
  nextDueAt: number;
  dailyCounts: Record<string, number>;
}

export interface ProactiveTriggerOptions {
  force?: boolean;
  dryRun?: boolean;
}

export interface ProactiveTriggerResult {
  ok: boolean;
  preview?: string;
  error?: string;
}

export interface ProactiveSchedulerOptions {
  storeDir: string;
  hubManager: IHubManager;
  getConfig: () => AgentConfig;
  getChatLabel: (threadId: string) => Promise<string>;
  isThreadBusy: (threadId: string) => boolean;
  enqueueThread: <T>(threadId: string, fn: () => Promise<T>) => Promise<T>;
  allowRateLimit: (maxPerMinute: number) => boolean;
  callHarnessForThread: (threadId: string, messageBlock: string, imagePaths?: string[]) => Promise<string>;
  parseOutgoingActions: (
    rawReply: string,
    cfgOverride?: Partial<AgentConfig>,
    context?: { threadId?: string }
  ) => OutgoingAction[];
  sendActions: (
    threadId: string,
    seedId: string,
    actions: OutgoingAction[],
    opts?: { keyPrefix?: string; skipFirstDelay?: boolean; dryRunOverride?: boolean }
  ) => Promise<void>;
  onActivity?: (event: ActivityEvent) => void;
}

export function formatActionsPreview(actions: OutgoingAction[], maxLen = 160): string {
  const joined = actions
    .map((a) => {
      if (a.kind === "text") return a.quote ? `[引用] ${a.text}` : a.text;
      if (a.kind === "sticker") return `[sticker:${a.stickerId}]`;
      if (a.kind === "image" && a.quote) return `[引用][image:${path.basename(a.filePath)}]`;
      return `[${a.kind}:${path.basename(a.filePath)}]`;
    })
    .join(" ||| ");
  return joined.length > maxLen ? joined.slice(0, maxLen - 1) + "…" : joined;
}

function randomSilenceDelayMs(proactiveCfg?: Partial<ProactiveConfig>): number {
  const minMin = Math.max(5, Number(proactiveCfg?.minSilenceMinutes) || 90);
  const maxMin = Math.max(minMin, Number(proactiveCfg?.maxSilenceMinutes) || 240);
  const minutes = minMin + Math.random() * (maxMin - minMin);
  return Math.round(minutes * 60_000);
}

export class ProactiveScheduler {
  private readonly stateFile: string;
  private readonly hubManager: IHubManager;
  private readonly getConfig: () => AgentConfig;
  private readonly getChatLabel: (threadId: string) => Promise<string>;
  private readonly isThreadBusy: (threadId: string) => boolean;
  private readonly enqueueThread: <T>(threadId: string, fn: () => Promise<T>) => Promise<T>;
  private readonly allowRateLimit: (maxPerMinute: number) => boolean;
  private readonly callHarnessForThread: (
    threadId: string,
    messageBlock: string,
    imagePaths?: string[]
  ) => Promise<string>;
  private readonly parseOutgoingActions: (
    rawReply: string,
    cfgOverride?: Partial<AgentConfig>,
    context?: { threadId?: string }
  ) => OutgoingAction[];
  private readonly sendActions: (
    threadId: string,
    seedId: string,
    actions: OutgoingAction[],
    opts?: { keyPrefix?: string; skipFirstDelay?: boolean; dryRunOverride?: boolean }
  ) => Promise<void>;
  private readonly onActivity?: (event: ActivityEvent) => void;

  private state: Record<string, ProactiveThreadState>;

  constructor(opts: ProactiveSchedulerOptions) {
    this.stateFile = path.join(opts.storeDir, "state", "proactive.json");
    this.hubManager = opts.hubManager;
    this.getConfig = opts.getConfig;
    this.getChatLabel = opts.getChatLabel;
    this.isThreadBusy = opts.isThreadBusy;
    this.enqueueThread = opts.enqueueThread;
    this.allowRateLimit = opts.allowRateLimit;
    this.callHarnessForThread = opts.callHarnessForThread;
    this.parseOutgoingActions = opts.parseOutgoingActions;
    this.sendActions = opts.sendActions;
    this.onActivity = opts.onActivity;

    this.state = loadJsonFile<Record<string, ProactiveThreadState>>(this.stateFile, {});
  }

  private emitActivity(partial: Omit<ActivityEvent, "id" | "ts">): void {
    this.onActivity?.(createActivityEvent(partial));
  }

  private persistState(): void {
    saveJsonAtomic(this.stateFile, this.state).catch((err) => {
      this.emitActivity({
        level: "warn",
        category: "proactive",
        title: "保存主动聊天调度状态失败",
        detail: err instanceof Error ? err.message : String(err),
      });
    });
  }

  noteActivity(threadId: string, direction: string): void {
    const cfg = this.getConfig();
    const now = Date.now();
    const prev: ProactiveThreadState = this.state[threadId] || {
      lastActivityAt: now,
      lastProactiveAt: null,
      unansweredCount: 0,
      nextDueAt: now + randomSilenceDelayMs(cfg.proactive),
      dailyCounts: {},
    };
    prev.lastActivityAt = now;
    if (direction === "incoming") {
      prev.unansweredCount = 0;
    }
    prev.nextDueAt = now + randomSilenceDelayMs(cfg.proactive);
    this.state[threadId] = prev;
    this.persistState();
  }

  private async ensureEntry(threadId: string): Promise<ProactiveThreadState> {
    if (this.state[threadId]) return this.state[threadId];
    const cfg = this.getConfig();
    const now = Date.now();
    let lastActivityAt = now;

    const client = this.hubManager.getClient();
    const accountId = this.hubManager.getActiveAccountId();
    if (client && accountId) {
      try {
        const info = await client.getChat(accountId, threadId);
        const parsed = info.lastMessage?.createdAt ? Date.parse(info.lastMessage.createdAt) : NaN;
        if (Number.isFinite(parsed)) lastActivityAt = parsed;
      } catch {
        // Fallback to current timestamp if chat lookup fails
      }
    }

    const delayMs = randomSilenceDelayMs(cfg.proactive);
    const entry: ProactiveThreadState = {
      lastActivityAt,
      lastProactiveAt: null,
      unansweredCount: 0,
      nextDueAt: Math.max(now + 10 * 60_000, lastActivityAt + delayMs),
      dailyCounts: {},
    };
    this.state[threadId] = entry;
    this.persistState();
    return entry;
  }

  async tick(): Promise<void> {
    const client = this.hubManager.getClient();
    const accountId = this.hubManager.getActiveAccountId();
    if (!client || !accountId) return;

    const cfg = this.getConfig();
    const pCfg = cfg.proactive;
    if (!pCfg?.enabled) return;
    if (!isWithinActiveHours(pCfg.activeHoursBeijing)) return;

    const targets = Array.isArray(pCfg.threads) ? pCfg.threads : [];
    for (const threadId of targets) {
      if (!threadId) continue;
      if (this.isThreadBusy(threadId)) continue;

      const entry = await this.ensureEntry(threadId);
      const now = Date.now();
      const todayKey = getBeijingParts().dateKey;
      const todayCount = Number(entry.dailyCounts?.[todayKey] || 0);
      const rawMaxDay = Number(pCfg.maxPerThreadPerDay);
      const maxPerDay = Number.isFinite(rawMaxDay) ? Math.max(0, rawMaxDay) : 2;
      const rawMaxUnanswered = Number(pCfg.maxUnanswered);
      const maxUnanswered = Number.isFinite(rawMaxUnanswered) ? Math.max(0, rawMaxUnanswered) : 1;
      const minSilenceMs = Math.max(5, Number(pCfg.minSilenceMinutes) || 90) * 60_000;

      if (
        entry.unansweredCount < maxUnanswered &&
        todayCount < maxPerDay &&
        now >= entry.nextDueAt &&
        now - entry.lastActivityAt >= minSilenceMs
      ) {
        this.enqueueThread(threadId, () => this.runForThread(threadId, { force: false })).catch(
          (err) => {
            this.emitActivity({
              level: "error",
              category: "proactive",
              title: "主动聊天定时任务异常",
              detail: err instanceof Error ? err.message : String(err),
              threadId,
            });
          }
        );
        // At most one proactive message per tick to avoid simultaneous wake-from-sleep bursts
        break;
      }
    }
  }

  triggerNow(threadId: string, opts: ProactiveTriggerOptions = {}): Promise<ProactiveTriggerResult> {
    const force = opts.force ?? true;
    return this.enqueueThread(threadId, () =>
      this.runForThread(threadId, { force, dryRun: opts.dryRun })
    );
  }

  private async runForThread(
    threadId: string,
    opts: ProactiveTriggerOptions = {}
  ): Promise<ProactiveTriggerResult> {
    const client = this.hubManager.getClient();
    const accountId = this.hubManager.getActiveAccountId();
    if (!client || !accountId) {
      return { ok: false, error: "微信 Hub 未连接或未选择账号" };
    }

    const cfg = this.getConfig();
    const pCfg = cfg.proactive;
    const force = Boolean(opts.force);
    const effectiveDryRun = opts.dryRun ?? cfg.dryRun;

    if (!force && !pCfg?.enabled) {
      return { ok: false, error: "主动找人聊天未启用" };
    }
    if (!force && !isWithinActiveHours(pCfg?.activeHoursBeijing)) {
      return { ok: false, error: "当前不在主动聊天活跃时段" };
    }

    const entry = await this.ensureEntry(threadId);
    const now = Date.now();
    const todayKey = getBeijingParts().dateKey;
    const todayCount = Number(entry.dailyCounts?.[todayKey] || 0);
    const rawMaxDay = Number(pCfg?.maxPerThreadPerDay);
    const maxPerDay = Number.isFinite(rawMaxDay) ? Math.max(0, rawMaxDay) : 2;
    const rawMaxUnanswered = Number(pCfg?.maxUnanswered);
    const maxUnanswered = Number.isFinite(rawMaxUnanswered) ? Math.max(0, rawMaxUnanswered) : 1;
    const minSilenceMs = Math.max(5, Number(pCfg?.minSilenceMinutes) || 90) * 60_000;

    if (!force) {
      if (entry.unansweredCount >= maxUnanswered) {
        return { ok: false, error: "已达到最大未回复追问次数" };
      }
      if (todayCount >= maxPerDay) {
        return { ok: false, error: "已达到今日该会话主动发起上限" };
      }
      if (now < entry.nextDueAt || now - entry.lastActivityAt < minSilenceMs) {
        return { ok: false, error: "未到达下次主动聊天冷却时间" };
      }
    }

    if (!this.allowRateLimit(cfg.maxRepliesPerMinute || 12)) {
      this.emitActivity({
        level: "warn",
        category: "proactive",
        title: "触发频率限制，延后主动聊天",
        threadId,
      });
      return { ok: false, error: "触发每分钟发送频率限制" };
    }

    const peerLabel = await this.getChatLabel(threadId);
    const silentMins = Math.max(1, Math.round((now - entry.lastActivityAt) / 60_000));
    const block =
      `[当前时间: ${formatBeijingNow()} | 主动找对方聊天 | 对方备注: ${peerLabel} | 会话ID: ${threadId} | 距上次对话约 ${silentMins} 分钟]\n` +
      "现在你想主动找对方随手冒泡聊一句（结合你当下在实验室或宿舍的真实状态、时段或刚才刷到的碎碎念，自然提起个轻松话题或顺嘴问问对方在干嘛）。" +
      "像真人突然想起对方随手打字一样自然简短（1～2 条短气泡，可用 ||| 分隔），贴合前面聊过的氛围，绝不要像群发问候或打卡；如果前面记录里对方明确说过在忙、要睡了或连续没回，可以直接输出 [[NO_REPLY]] 暂不打扰。只输出要发给对方的正文。";

    this.emitActivity({
      level: "info",
      category: "proactive",
      title: `正在生成对 ${peerLabel} 的主动冒泡消息`,
      detail: `距上次对话约 ${silentMins} 分钟${effectiveDryRun ? " [模拟]" : ""}`,
      threadId,
      harness: cfg.activeHarness,
      meta: { silentMins, force, dryRun: effectiveDryRun },
    });

    const startedAt = Date.now();
    let rawReply: string;
    try {
      rawReply = await this.callHarnessForThread(threadId, block);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.emitActivity({
        level: "error",
        category: "proactive",
        title: `生成对 ${peerLabel} 的主动消息失败`,
        detail: msg,
        threadId,
        harness: cfg.activeHarness,
      });
      if (!force) {
        entry.nextDueAt = Date.now() + 20 * 60_000;
        this.state[threadId] = entry;
        this.persistState();
      }
      return { ok: false, error: msg };
    }

    const advanceCooldownOnSkip = (cooldownMs: number) => {
      if (force) return;
      entry.nextDueAt = Date.now() + cooldownMs;
      this.state[threadId] = entry;
      void this.persistState();
    };

    if (!rawReply || /^\s*\[\[NO_REPLY\]\]\s*$/i.test(rawReply)) {
      advanceCooldownOnSkip(randomSilenceDelayMs(pCfg));
      this.emitActivity({
        level: "info",
        category: "proactive",
        title: `决定暂不打扰 ${peerLabel}`,
        detail: "模型返回空内容或 [[NO_REPLY]]，已顺延下次主动冒泡冷却时间",
        threadId,
        harness: cfg.activeHarness,
      });
      return { ok: true, preview: "[[NO_REPLY]]" };
    }

    const actions = this.parseOutgoingActions(
      rawReply,
      { maxBubbles: Math.min(2, Number(cfg.maxBubbles) || 2) },
      { threadId }
    );
    if (!actions.length) {
      advanceCooldownOnSkip(randomSilenceDelayMs(pCfg));
      return { ok: true, preview: "[[NO_REPLY]]" };
    }

    const preview = formatActionsPreview(actions);
    const elapsedMs = Date.now() - startedAt;

    const seed = `${threadId}-${now}`;
    try {
      await this.sendActions(threadId, seed, actions, {
        keyPrefix: "codex-pro",
        skipFirstDelay: true,
        dryRunOverride: effectiveDryRun,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      advanceCooldownOnSkip(20 * 60_000);
      this.emitActivity({
        level: "error",
        category: "proactive",
        title: `发送主动消息给 ${peerLabel} 失败`,
        detail: msg,
        threadId,
      });
      return { ok: false, error: msg };
    }

    if (!effectiveDryRun) {
      const sentAt = Date.now();
      entry.lastActivityAt = sentAt;
      entry.lastProactiveAt = sentAt;
      entry.unansweredCount = (entry.unansweredCount || 0) + 1;
      entry.dailyCounts = { [todayKey]: todayCount + 1 };
      entry.nextDueAt = sentAt + randomSilenceDelayMs(pCfg);
      this.state[threadId] = entry;
      this.persistState();
    }

    this.emitActivity({
      level: effectiveDryRun ? "info" : "success",
      category: "proactive",
      title: `${effectiveDryRun ? "[模拟] " : ""}已向 ${peerLabel} 主动发起聊天`,
      detail: `${preview} (${elapsedMs}ms)`,
      threadId,
      harness: cfg.activeHarness,
      meta: { actions: actions.length, elapsedMs, dryRun: effectiveDryRun },
    });

    return { ok: true, preview };
  }
}
