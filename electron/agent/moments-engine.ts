import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import type { ActivityEvent, AgentConfig, WeChatMoment } from "../../shared/types.js";
import type { IProviderManager } from "../harness/interface.js";
import type { IHubManager, IWeChatClient } from "../wechat/interface.js";
import {
  createActivityEvent,
  formatBeijingNow,
  getBeijingParts,
  idempotencyKeyFor,
  ISOLATED_WX_ENV,
  isWithinActiveHours,
  loadJsonFile,
  MemoryManager,
  randomInRange,
  safeId,
  saveJsonAtomic,
  sleep,
} from "./memory-manager.js";

import {
  detectPersonaLeak,
  humanizeWeChatBubble,
  sanitizeSearchCitationsAndUrls,
} from "./persona-guard.js";

interface MomentsPersistedState {
  seenPostIds: string[];
  likedPostIds?: string[];
  seenReplyKeys: string[];
  dailyLikes: Record<string, number>;
  dailyComments: Record<string, number>;
}

export interface MomentsEngineOptions {
  storeDir: string;
  workspaceDir: string;
  hubManager: IHubManager;
  providerManager: IProviderManager;
  memoryManager: MemoryManager;
  getConfig: () => AgentConfig;
  onActivity?: (event: ActivityEvent) => void;
}

export interface MomentsCheckOptions {
  force?: boolean;
  dryRun?: boolean;
  signal?: AbortSignal;
}

export interface MomentsCheckResult {
  ok: boolean;
  summary: string;
  evaluated: number;
  liked: number;
  commented: number;
}

interface MomentDecision {
  like: boolean;
  comment: string;
}

export class MomentsEngine {
  private readonly stateFile: string;
  private readonly momentsMediaDir: string;
  private readonly workspaceDir: string;
  private readonly hubManager: IHubManager;
  private readonly providerManager: IProviderManager;
  private readonly memoryManager: MemoryManager;
  private readonly getConfig: () => AgentConfig;
  private readonly onActivity?: (event: ActivityEvent) => void;

  private state: MomentsPersistedState;
  private seenSet: Set<string>;
  private likedSet: Set<string>;
  private seenReplySet: Set<string>;
  private readonly commentAttempts = new Map<string, number>();
  private running = false;

  constructor(opts: MomentsEngineOptions) {
    this.workspaceDir = opts.workspaceDir;
    this.stateFile = path.join(opts.storeDir, "state", "moments.json");
    this.momentsMediaDir = path.join(opts.workspaceDir, "moments");
    this.hubManager = opts.hubManager;
    this.providerManager = opts.providerManager;
    this.memoryManager = opts.memoryManager;
    this.getConfig = opts.getConfig;
    this.onActivity = opts.onActivity;

    const loaded = loadJsonFile<Partial<MomentsPersistedState>>(this.stateFile, {});
    this.state = {
      seenPostIds: Array.isArray(loaded.seenPostIds) ? loaded.seenPostIds.filter(Boolean) : [],
      likedPostIds: Array.isArray(loaded.likedPostIds) ? loaded.likedPostIds.filter(Boolean) : [],
      seenReplyKeys: Array.isArray(loaded.seenReplyKeys) ? loaded.seenReplyKeys.filter(Boolean) : [],
      dailyLikes: loaded.dailyLikes && typeof loaded.dailyLikes === "object" ? loaded.dailyLikes : {},
      dailyComments: loaded.dailyComments && typeof loaded.dailyComments === "object" ? loaded.dailyComments : {},
    };
    this.seenSet = new Set(this.state.seenPostIds);
    this.likedSet = new Set(this.state.likedPostIds);
    this.seenReplySet = new Set(this.state.seenReplyKeys);
  }

  private emitActivity(partial: Omit<ActivityEvent, "id" | "ts">): void {
    this.onActivity?.(createActivityEvent(partial));
  }

  private async persistState(): Promise<void> {
    if (!Array.isArray(this.state.seenPostIds)) this.state.seenPostIds = [];
    while (this.state.seenPostIds.length > 500) {
      const oldest = this.state.seenPostIds.shift();
      if (oldest) this.seenSet.delete(oldest);
    }
    if (!Array.isArray(this.state.seenReplyKeys)) this.state.seenReplyKeys = [];
    while (this.state.seenReplyKeys.length > 600) {
      const oldest = this.state.seenReplyKeys.shift();
      if (oldest) this.seenReplySet.delete(oldest);
    }
    try {
      await saveJsonAtomic(this.stateFile, this.state);
    } catch (err) {
      this.emitActivity({
        level: "warn",
        category: "moments",
        title: "保存朋友圈状态失败",
        detail: err instanceof Error ? err.message : String(err),
      });
    }
  }

  private async markSeen(postId: string): Promise<void> {
    if (this.seenSet.has(postId)) return;
    this.seenSet.add(postId);
    this.state.seenPostIds.push(postId);
    await this.persistState();
  }

  private async markReplySeen(replyKey: string): Promise<void> {
    if (this.seenReplySet.has(replyKey)) return;
    this.seenReplySet.add(replyKey);
    this.state.seenReplyKeys.push(replyKey);
    await this.persistState();
  }

  private async downloadMomentPhotos(
    client: IWeChatClient,
    accountId: string,
    post: WeChatMoment,
    maxPhotos = 9,
    signal?: AbortSignal
  ): Promise<string[]> {
    const mediaList = Array.isArray(post.media) ? post.media : [];
    if (!mediaList.length) return [];
    await fsp.mkdir(this.momentsMediaDir, { recursive: true, mode: 0o700 });

    const limit = Math.min(Math.max(1, Math.min(9, Math.floor(maxPhotos || 9))), mediaList.length);
    const results: Array<string | null> = new Array(limit).fill(null);
    let cursor = 0;
    const concurrency = Math.min(3, limit);

    const worker = async () => {
      while (cursor < limit) {
        if (signal?.aborted) return;
        const i = cursor++;
        const item = mediaList[i];
        const isVideo =
          item?.kind === "video" || String(item?.type || "").toLowerCase().includes("video");
        const outPath = path.join(
          this.momentsMediaDir,
          `m-${safeId(post.id)}-${i}-${Date.now()}.jpg`
        );
        try {
          const resultPath = await client.downloadMomentMedia(
            accountId,
            post.id,
            i,
            outPath,
            isVideo
          );
          const resolved = resultPath || outPath;
          if (resolved && fs.existsSync(resolved) && fs.statSync(resolved).size > 0) {
            results[i] = resolved;
          } else {
            await fsp.unlink(outPath).catch(() => {});
          }
        } catch (err) {
          await fsp.unlink(outPath).catch(() => {});
          this.emitActivity({
            level: "warn",
            category: "moments",
            title: "下载朋友圈配图失败",
            detail: err instanceof Error ? err.message : String(err),
            meta: { postId: post.id, index: i },
          });
        }
      }
    };

    await Promise.all(Array.from({ length: concurrency }, () => worker()));
    return results.filter((p): p is string => Boolean(p));
  }

  private resolveMomentsExecution(cfg: AgentConfig) {
    const friendOv = cfg.threadOverrides?.["role:friend"];
    const harness = friendOv?.harness || cfg.activeHarness;
    const providerIdOverride = friendOv?.providerId;
    const modelOverride = friendOv?.model;
    const reasoningEffortOverride = friendOv?.reasoningEffort as
      | "low"
      | "medium"
      | "high"
      | "xhigh"
      | undefined;
    const claudeSystemPromptOverride =
      harness === "claude"
        ? "你就是全局记忆里的真人本人，正在手机上刷微信朋友圈。只按要求输出一行合法 JSON，语言松弛口语像真人好友，绝不自称 AI、模型、机器人或小助手，不使用 Markdown 或句末死板句号。"
        : undefined;
    return {
      harness,
      providerIdOverride,
      modelOverride,
      reasoningEffortOverride,
      claudeSystemPromptOverride,
    };
  }

  private async decideMomentInteraction(
    cfg: AgentConfig,
    post: WeChatMoment,
    imagePaths: string[],
    signal?: AbortSignal
  ): Promise<MomentDecision | null> {
    await fsp.mkdir(this.workspaceDir, { recursive: true, mode: 0o700 });
    const memoryText = this.memoryManager.readMemoryForRole("friend").trim();
    const authorLabel = cfg.threadAliases?.[post.author] || post.authorName || post.author;
    const authorThreadMemory =
      cfg.memoryAutomation?.enabled !== false && post.author
        ? this.memoryManager.formatThreadMemoryForPrompt(post.author, authorLabel)
        : "";

    const existingComments = (post.comments || [])
      .slice(-5)
      .map((c) => `${c.authorName || c.author || "好友"}: ${c.text || ""}`)
      .join("\n");

    const validImages = imagePaths.filter((p) => typeof p === "string" && fs.existsSync(p));
    const totalMediaCount = Array.isArray(post.media) ? post.media.length : validImages.length;

    const prompt = [
      "你就是全局记忆里的真人本人，正在刷微信朋友圈。请根据全局记忆中的人物设定和下面的好友动态（以及附带的所有配图，如有），决定是否点赞、是否留一句自然简短的朋友圈评论。",
      "要求：",
      "1. 像真人刷朋友圈一样自然，不要客服腔、不说教、不强行押韵写诗、绝不自称 AI 或模型、不泄露全局记忆里的私密资料（绝不原样复述对方偏好）。",
      "2. 如果有多张配图（九宫格等），请结合全部附带图片一起看，抓住最有梗或最值得聊的细节（比如其中某张图里的食物、风景、小动物、书名、梗图等），不要逐张报菜名。",
      '3. 评论要非常简短口语（一般 2～25 字，短句末尾不打死板句号），也可以顺手带上或只发一个微信原生表情（如 [旺柴]、[捂脸]、[破涕为笑]、[呲牙]、[让我看看]、[吃瓜]、[偷笑]）；觉得只点赞就够了就把 comment 留空字符串 ""。',
      '4. 严格只输出一行合法 JSON，不要任何 Markdown 代码块或多余文字：{"like": true, "comment": "..."}',
      "",
      memoryText ? `=== 全局记忆 ===\n${memoryText}\n=== 全局记忆结束 ===` : "",
      authorThreadMemory,
      "",
      `[当前时间: ${formatBeijingNow()}]`,
      `[发动态的好友]: ${post.authorName || post.author} (${post.author})`,
      `[动态文案]: ${post.text || "（无文字，纯图片/分享）"}`,
      validImages.length
        ? `[附带配图]: 共 ${validImages.length} 张${totalMediaCount > validImages.length ? `（原动态共 ${totalMediaCount} 项媒体）` : ""}，已按发布顺序附在本次输入中`
        : "",
      post.location
        ? `[定位]: ${typeof post.location === "string" ? post.location : JSON.stringify(post.location)}`
        : "",
      post.share?.title ? `[分享卡片]: ${post.share.title}` : "",
      existingComments ? `[已有评论]:\n${existingComments}` : "",
    ]
      .filter(Boolean)
      .join("\n");

    const exec = this.resolveMomentsExecution(cfg);
    const maxDecisionTimeout = validImages.length > 2 ? 150000 : 90000;
    const res = await this.providerManager.runWithHarness(exec.harness, cfg.activeProviderIds, {
      workspaceDir: this.workspaceDir,
      prompt,
      imagePaths: validImages,
      sandboxMode: "read-only",
      networkAccess: false,
      timeoutMs: Math.min(cfg.turnTimeoutMs || maxDecisionTimeout, maxDecisionTimeout),
      ephemeral: true,
      isolateCodingInstructions: true,
      ...(exec.claudeSystemPromptOverride
        ? { systemPromptOverride: exec.claudeSystemPromptOverride }
        : {}),
      ...(exec.providerIdOverride ? { providerIdOverride: exec.providerIdOverride } : {}),
      ...(exec.modelOverride ? { modelOverride: exec.modelOverride } : {}),
      ...(exec.reasoningEffortOverride
        ? { reasoningEffortOverride: exec.reasoningEffortOverride }
        : {}),
      extraEnv: { ...ISOLATED_WX_ENV },
      ...(signal ? { signal } : {}),
    });

    const raw = (res.reply || "").trim();
    const jsonMatch = raw.match(/\{[\s\S]*\}/);
    if (!jsonMatch) return null;
    const parsed = JSON.parse(jsonMatch[0]) as { like?: unknown; comment?: unknown };
    let comment = typeof parsed.comment === "string" ? parsed.comment.trim() : "";
    if (comment) {
      if (detectPersonaLeak(comment)) {
        comment = "";
      } else {
        comment = humanizeWeChatBubble(
          sanitizeSearchCitationsAndUrls(comment, { role: "friend", messageBlock: "" }),
          "friend"
        ).slice(0, 80);
      }
    }
    return {
      like: Boolean(parsed.like),
      comment,
    };
  }

  private async decideCommentReply(
    cfg: AgentConfig,
    post: WeChatMoment,
    targetComment: NonNullable<WeChatMoment["comments"]>[number],
    myWxid: string,
    signal?: AbortSignal
  ): Promise<string> {
    await fsp.mkdir(this.workspaceDir, { recursive: true, mode: 0o700 });
    const memoryText = this.memoryManager.readMemoryForRole("friend").trim();

    const nameMap = new Map<string, string>();
    if (post.author) {
      nameMap.set(
        post.author,
        post.author === myWxid
          ? "我"
          : cfg.threadAliases?.[post.author] || post.authorName || post.author
      );
    }
    for (const c of post.comments || []) {
      if (c.author) {
        nameMap.set(
          c.author,
          c.author === myWxid ? "我" : cfg.threadAliases?.[c.author] || c.authorName || c.author
        );
      }
    }

    const threadLines = (post.comments || [])
      .slice(-12)
      .map((c) => {
        const who = c.author ? nameMap.get(c.author) || c.authorName || c.author : c.authorName || "好友";
        const replyTarget = c.replyTo?.user
          ? ` 回复 ${nameMap.get(c.replyTo.user) || c.replyTo.name || c.replyTo.user}`
          : "";
        return `- ${who}${replyTarget}: ${c.text || ""}`;
      })
      .join("\n");

    const replierLabel = targetComment.author
      ? nameMap.get(targetComment.author) || targetComment.authorName || targetComment.author
      : targetComment.authorName || "好友";
    const postAuthorLabel =
      post.author === myWxid
        ? "我自己"
        : cfg.threadAliases?.[post.author] || post.authorName || post.author;

    const personMemoryId =
      targetComment.author && targetComment.author !== myWxid
        ? targetComment.author
        : post.author && post.author !== myWxid
          ? post.author
          : "";
    const personThreadMemory =
      cfg.memoryAutomation?.enabled !== false && personMemoryId
        ? this.memoryManager.formatThreadMemoryForPrompt(personMemoryId, replierLabel)
        : "";

    const prompt = [
      "你就是全局记忆里的真人本人，正在看微信朋友圈评论区。有好友在朋友圈回复了你的评论（或在你的动态下留言），请像真人一样酌情决定要不要再回复这一条。",
      "要求：",
      '1. **完全可以不回**：如果对方只是随口笑一声、收尾句或已经聊完，没必要硬接尬聊，直接返回 {"reply": ""} 自然结束。',
      '2. **可以发个表情敷衍/接梗**：真人刷朋友圈常常用 1 个微信原生方括号表情随手接梗或收尾，例如 "[旺柴]"、"[捂脸]"、"[破涕为笑]"、"[让我看看]"、"[吃瓜]"、"[呲牙]"、"[偷笑]"、"[抱拳]"、"[合十]"、"哈哈哈[捂脸]" 等（朋友圈会自动渲染成微信小表情）。',
      "3. **也可以正常短句回复**：4～22 字以内，轻松口语、短句末尾不打死板句号、有活人感或俏皮反调戏；严禁客服腔、严禁自称 AI 或模型。",
      '4. 严格只输出一行合法 JSON，不要任何 Markdown 代码块或多余文字：{"reply": "..."}（决定不回则输出 {"reply": ""}）',
      "",
      memoryText ? `=== 全局记忆 ===\n${memoryText}\n=== 全局记忆结束 ===` : "",
      personThreadMemory,
      "",
      `[当前时间: ${formatBeijingNow()}]`,
      `[动态作者]: ${postAuthorLabel}`,
      `[动态文案]: ${post.text || "（图片/分享动态）"}`,
      threadLines ? `[完整评论区]:\n${threadLines}` : "",
      `[待决定是否回复的这条评论]: ${replierLabel}: ${targetComment.text || ""}`,
    ]
      .filter(Boolean)
      .join("\n");

    const exec = this.resolveMomentsExecution(cfg);
    const res = await this.providerManager.runWithHarness(exec.harness, cfg.activeProviderIds, {
      workspaceDir: this.workspaceDir,
      prompt,
      imagePaths: [],
      sandboxMode: "read-only",
      networkAccess: false,
      timeoutMs: Math.min(cfg.turnTimeoutMs || 90000, 75000),
      ephemeral: true,
      isolateCodingInstructions: true,
      ...(exec.claudeSystemPromptOverride
        ? { systemPromptOverride: exec.claudeSystemPromptOverride }
        : {}),
      ...(exec.providerIdOverride ? { providerIdOverride: exec.providerIdOverride } : {}),
      ...(exec.modelOverride ? { modelOverride: exec.modelOverride } : {}),
      ...(exec.reasoningEffortOverride
        ? { reasoningEffortOverride: exec.reasoningEffortOverride }
        : {}),
      extraEnv: { ...ISOLATED_WX_ENV },
      ...(signal ? { signal } : {}),
    });

    const raw = (res.reply || "").trim();
    const jsonMatch = raw.match(/\{[\s\S]*\}/);
    if (!jsonMatch) return "";
    const parsed = JSON.parse(jsonMatch[0]) as { reply?: unknown };
    let reply = typeof parsed.reply === "string" ? parsed.reply.trim() : "";
    if (!reply) return "";
    // Check leak BEFORE length clamp so long AI refusals can never bypass the guard
    if (detectPersonaLeak(reply)) return "";
    reply = humanizeWeChatBubble(
      sanitizeSearchCitationsAndUrls(reply, { role: "friend", messageBlock: "" }),
      "friend"
    );
    if (!reply || detectPersonaLeak(reply)) return "";
    return reply.slice(0, 80);
  }

  async checkAndInteract(opts: MomentsCheckOptions = {}): Promise<MomentsCheckResult> {
    if (this.running) {
      return { ok: false, summary: "朋友圈巡检正在进行中", evaluated: 0, liked: 0, commented: 0 };
    }

    const client = this.hubManager.getClient();
    const accountId = this.hubManager.getActiveAccountId();
    if (!client || !accountId) {
      return { ok: false, summary: "微信 Hub 未连接或未选择账号", evaluated: 0, liked: 0, commented: 0 };
    }

    const cfg = this.getConfig();
    const mCfg = cfg.moments;
    const force = Boolean(opts.force);
    const effectiveDryRun = opts.dryRun ?? cfg.dryRun;

    if (!force && !mCfg?.enabled) {
      return { ok: true, summary: "朋友圈自动互动未启用", evaluated: 0, liked: 0, commented: 0 };
    }
    if (!force && !isWithinActiveHours(mCfg?.activeHoursBeijing)) {
      return { ok: true, summary: "当前不在朋友圈活跃时段", evaluated: 0, liked: 0, commented: 0 };
    }

    const allowAuthors = new Set(mCfg?.allowAuthors || []);
    if (!allowAuthors.size) {
      if (force) {
        this.emitActivity({
          level: "info",
          category: "moments",
          title: "朋友圈巡检已跳过",
          detail: "未配置允许互动的朋友圈好友白名单",
        });
      }
      return { ok: true, summary: "未配置允许互动的朋友圈好友白名单", evaluated: 0, liked: 0, commented: 0 };
    }

    this.running = true;
    let evaluated = 0;
    let liked = 0;
    let commented = 0;

    try {
      const [posts, accounts] = await Promise.all([
        client.listMoments(accountId, 20),
        client.listAccounts().catch(() => []),
      ]);
      const myWxid =
        accounts.find((a) => a.id === accountId)?.ownUsername ||
        accounts.find((a) => a.authenticated)?.ownUsername ||
        "";
      const nowSec = Math.floor(Date.now() / 1000);
      const maxAgeSec = Math.max(1, Number(mCfg.maxPostAgeHours) || 24) * 3600;
      const replyMaxAgeSec = Math.max(maxAgeSec, 48 * 3600);
      const todayKey = getBeijingParts().dateKey;
      const rawMaxLikes = Number(mCfg.maxLikesPerDay);
      const maxLikes = Number.isFinite(rawMaxLikes) ? Math.max(0, rawMaxLikes) : 10;
      const rawMaxComments = Number(mCfg.maxCommentsPerDay);
      const maxComments = Number.isFinite(rawMaxComments) ? Math.max(0, rawMaxComments) : 5;
      const allowReplyComments = mCfg.allowComment && mCfg.allowReplyComments !== false;
      const maxRepliesPerPost = Math.max(1, Number(mCfg.maxRepliesPerPost ?? 2) || 2);
      const maxPhotosPerPost = Math.max(
        1,
        Math.min(9, Math.floor(Number(mCfg.maxPhotosPerPost ?? 9) || 9))
      );
      const allowedRepliers = new Set<string>([
        ...allowAuthors,
        ...(cfg.allowDirectThreads || []),
      ]);

      const candidates = posts.filter((p) => {
        if (!p || !p.id || p.deleted) return false;
        if (!allowAuthors.has(p.author)) return false;
        if (!force && this.seenSet.has(p.id)) return false;
        if (p.createdAt) {
          const rawTs = Number(p.createdAt);
          const createdSec = rawTs > 1e12 ? Math.floor(rawTs / 1000) : rawTs;
          if (Number.isFinite(createdSec) && nowSec - createdSec > maxAgeSec) {
            return false;
          }
        }
        return true;
      });

      // Collect pending comment replies directed at us on recent posts
      interface PendingCommentReply {
        post: WeChatMoment;
        comment: NonNullable<WeChatMoment["comments"]>[number];
        replyKey: string;
      }
      const replyCandidates: PendingCommentReply[] = [];
      if (allowReplyComments && myWxid) {
        for (const p of posts) {
          if (!p || !p.id || p.deleted || !Array.isArray(p.comments) || !p.comments.length) {
            continue;
          }
          if (p.createdAt) {
            const rawTs = Number(p.createdAt);
            const createdSec = rawTs > 1e12 ? Math.floor(rawTs / 1000) : rawTs;
            if (Number.isFinite(createdSec) && nowSec - createdSec > replyMaxAgeSec) {
              continue;
            }
          }

          for (const c of p.comments) {
            if (!c.id || !c.author || c.author === myWxid) continue;
            if (!allowedRepliers.has(c.author)) continue;
            const isReplyToMe = c.replyTo?.user === myWxid;
            const isDirectOnMyPost = p.author === myWxid && !c.replyTo?.user;
            if (!isReplyToMe && !isDirectOnMyPost) continue;

            const replyKey = `${p.id}:${c.id}`;
            if (!(force && effectiveDryRun) && this.seenReplySet.has(replyKey)) continue;

            // Already replied directly to this comment ID
            const alreadyReplied = p.comments.some(
              (other) => other.author === myWxid && other.replyTo?.id === c.id
            );
            if (alreadyReplied) {
              if (!effectiveDryRun) await this.markReplySeen(replyKey);
              continue;
            }

            // Anti-ping-pong cap per (post, person)
            const myRepliesToPerson = p.comments.filter(
              (other) => other.author === myWxid && other.replyTo?.user === c.author
            ).length;
            if (myRepliesToPerson >= maxRepliesPerPost) {
              if (!effectiveDryRun) await this.markReplySeen(replyKey);
              continue;
            }

            replyCandidates.push({ post: p, comment: c, replyKey });
          }
        }
      }

      if (!candidates.length && !replyCandidates.length) {
        if (force) {
          this.emitActivity({
            level: "info",
            category: "moments",
            title: "朋友圈巡检完成",
            detail: "暂无白名单好友的新动态或待回复评论",
          });
        }
        return { ok: true, summary: "暂无符合条件的近期白名单动态或待回复评论", evaluated: 0, liked: 0, commented: 0 };
      }

      for (const post of candidates) {
        if (opts.signal?.aborted) break;

        let likesToday = Number(this.state.dailyLikes?.[todayKey] || 0);
        let commentsToday = Number(this.state.dailyComments?.[todayKey] || 0);
        const authorLabel = post.authorName || post.author;

        const downloadedPhotos = await this.downloadMomentPhotos(
          client,
          accountId,
          post,
          maxPhotosPerPost,
          opts.signal
        );
        this.emitActivity({
          level: "info",
          category: "moments",
          title: `正在评估 ${authorLabel} 的朋友圈`,
          detail: `${String(post.text || "（无文案）").slice(0, 60)}${downloadedPhotos.length ? ` [附图 ${downloadedPhotos.length} 张]` : ""}${effectiveDryRun ? " [模拟]" : ""}`,
          harness: cfg.activeHarness,
          meta: { postId: post.id, photos: downloadedPhotos.length, dryRun: effectiveDryRun },
        });

        let decision: MomentDecision | null = null;
        try {
          if (opts.signal?.aborted) break;
          decision = await this.decideMomentInteraction(cfg, post, downloadedPhotos, opts.signal);
          evaluated += 1;
        } catch (err) {
          if (opts.signal?.aborted) break;
          this.emitActivity({
            level: "error",
            category: "moments",
            title: `评估 ${authorLabel} 的朋友圈失败`,
            detail: err instanceof Error ? err.message : String(err),
            harness: cfg.activeHarness,
            meta: { postId: post.id },
          });
          continue;
        } finally {
          for (const f of downloadedPhotos) {
            await fsp.unlink(f).catch(() => {});
          }
        }

        if (!decision) {
          if (!effectiveDryRun) await this.markSeen(post.id);
          continue;
        }

        const wantLike = Boolean(
          mCfg.allowLike &&
            decision.like &&
            !post.likedByMe &&
            !this.likedSet.has(post.id) &&
            likesToday < maxLikes
        );
        const wantComment = Boolean(
          mCfg.allowComment && decision.comment && commentsToday < maxComments
        );

        this.emitActivity({
          level: "info",
          category: "moments",
          title: `${effectiveDryRun ? "[模拟] " : ""}朋友圈决策：${authorLabel}`,
          detail: `点赞=${wantLike ? "是" : "否"}，评论=${wantComment ? `「${decision.comment}」` : "无"}`,
          harness: cfg.activeHarness,
          meta: { postId: post.id, like: wantLike, comment: wantComment ? decision.comment : "" },
        });

        if (effectiveDryRun) {
          if (wantLike) liked += 1;
          if (wantComment) commented += 1;
          continue;
        }

        if (wantLike || wantComment) {
          if (!force) {
            const delaySec = randomInRange(mCfg.delaySeconds, 25, 120);
            await sleep(delaySec * 1000, opts.signal);
            if (opts.signal?.aborted) break;
          }

          let interactionFailed = false;
          if (wantLike) {
            try {
              await client.likeMoment(accountId, post.id);
              this.likedSet.add(post.id);
              this.state.likedPostIds = Array.from(this.likedSet).slice(-500);
              likesToday += 1;
              liked += 1;
              this.state.dailyLikes = { [todayKey]: likesToday };
              await this.persistState();
              this.emitActivity({
                level: "success",
                category: "moments",
                title: `已点赞 ${authorLabel} 的朋友圈`,
                detail: String(post.text || "（图片动态）").slice(0, 60),
                meta: { postId: post.id },
              });
            } catch (err) {
              interactionFailed = true;
              this.emitActivity({
                level: "error",
                category: "moments",
                title: `点赞 ${authorLabel} 的朋友圈失败`,
                detail: err instanceof Error ? err.message : String(err),
                meta: { postId: post.id },
              });
            }
          }

          if (wantComment) {
            if (wantLike) {
              const typingGapMs = Math.min(
                12000,
                randomInRange([2500, 5000], 2500, 5000) +
                  decision.comment.length * randomInRange([80, 140], 80, 140)
              );
              await sleep(typingGapMs, opts.signal);
              if (opts.signal?.aborted) break;
            }
            try {
              const attempt = (this.commentAttempts.get(post.id) || 0) + 1;
              this.commentAttempts.set(post.id, attempt);
              const res = await client.commentMoment(
                accountId,
                post.id,
                decision.comment,
                idempotencyKeyFor(`${post.id}:${decision.comment}:${attempt}`, 0, "codex-mom")
              );
              this.commentAttempts.delete(post.id);
              commentsToday += 1;
              commented += 1;
              this.state.dailyComments = { [todayKey]: commentsToday };
              await this.persistState();
              this.emitActivity({
                level: "success",
                category: "moments",
                title: `已评论 ${authorLabel} 的朋友圈`,
                detail: decision.comment,
                meta: { postId: post.id, commentId: res?.id ?? null },
              });
            } catch (err) {
              interactionFailed = true;
              this.emitActivity({
                level: "error",
                category: "moments",
                title: `评论 ${authorLabel} 的朋友圈失败`,
                detail: err instanceof Error ? err.message : String(err),
                meta: { postId: post.id },
              });
            }
          }

          if (interactionFailed) {
            continue;
          }
        }

        await this.markSeen(post.id);
      }

      // Step B: Discretionarily reply to others' comments / replies on Moments
      let replied = 0;
      for (const item of replyCandidates) {
        if (opts.signal?.aborted) break;
        let commentsToday = Number(this.state.dailyComments?.[todayKey] || 0);
        if (commentsToday >= maxComments) break;

        const replierLabel = item.comment.author
          ? cfg.threadAliases?.[item.comment.author] || item.comment.authorName || item.comment.author
          : item.comment.authorName || "好友";

        let replyText = "";
        try {
          replyText = await this.decideCommentReply(
            cfg,
            item.post,
            item.comment,
            myWxid,
            opts.signal
          );
          evaluated += 1;
        } catch (err) {
          if (opts.signal?.aborted) break;
          this.emitActivity({
            level: "error",
            category: "moments",
            title: `评估回复 ${replierLabel} 的朋友圈评论失败`,
            detail: err instanceof Error ? err.message : String(err),
            harness: cfg.activeHarness,
            meta: { postId: item.post.id, commentId: item.comment.id },
          });
          continue;
        }

        this.emitActivity({
          level: "info",
          category: "moments",
          title: `${effectiveDryRun ? "[模拟] " : ""}朋友圈回复决策：${replierLabel}`,
          detail: replyText
            ? `对方「${String(item.comment.text || "").slice(0, 30)}」→ 回复「${replyText}」`
            : `对方「${String(item.comment.text || "").slice(0, 30)}」→ 自然略过不回`,
          harness: cfg.activeHarness,
          meta: { postId: item.post.id, commentId: item.comment.id, reply: replyText },
        });

        if (effectiveDryRun) {
          if (replyText) {
            commented += 1;
            replied += 1;
          }
          continue;
        }

        if (replyText && item.comment.id) {
          if (!force) {
            const delaySec = randomInRange(mCfg.delaySeconds, 15, 60);
            await sleep(delaySec * 1000, opts.signal);
            if (opts.signal?.aborted) break;
          }
          try {
            const res = await client.commentMoment(
              accountId,
              item.post.id,
              replyText,
              idempotencyKeyFor(`${item.replyKey}:${replyText}`, 0, "mom-reply"),
              item.comment.id
            );
            commentsToday += 1;
            commented += 1;
            replied += 1;
            this.state.dailyComments = { [todayKey]: commentsToday };
            await this.persistState();
            this.emitActivity({
              level: "success",
              category: "moments",
              title: `已回复 ${replierLabel} 的朋友圈评论`,
              detail: replyText,
              meta: {
                postId: item.post.id,
                replyToCommentId: item.comment.id,
                commentId: res?.id ?? null,
              },
            });
          } catch (err) {
            this.emitActivity({
              level: "error",
              category: "moments",
              title: `回复 ${replierLabel} 的朋友圈评论失败`,
              detail: err instanceof Error ? err.message : String(err),
              meta: { postId: item.post.id, replyToCommentId: item.comment.id },
            });
            continue;
          }
        }

        await this.markReplySeen(item.replyKey);
      }

      const summary = `已评估 ${evaluated} 条互动${effectiveDryRun ? "（模拟）" : ""}：点赞 ${liked}，评论/回复 ${commented}${replied > 0 ? `（含回复评论 ${replied}）` : ""}`;
      return { ok: true, summary, evaluated, liked, commented };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (opts.signal?.aborted || /aborted/i.test(msg)) {
        return { ok: true, summary: "朋友圈巡检已随引擎停止中止", evaluated, liked, commented };
      }
      const isTransientGateway = /(HTTP\s*50[234]|moments_request_failed)/i.test(msg);
      this.emitActivity({
        level: !force && isTransientGateway ? "warn" : "error",
        category: "moments",
        title: !force && isTransientGateway ? "朋友圈上游短暂波动，将在下轮自动重试" : "朋友圈巡检出错",
        detail: msg,
      });
      return { ok: false, summary: `巡检失败：${msg}`, evaluated, liked, commented };
    } finally {
      this.running = false;
    }
  }
}
