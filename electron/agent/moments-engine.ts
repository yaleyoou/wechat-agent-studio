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

interface MomentsPersistedState {
  seenPostIds: string[];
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
      dailyLikes: loaded.dailyLikes && typeof loaded.dailyLikes === "object" ? loaded.dailyLikes : {},
      dailyComments: loaded.dailyComments && typeof loaded.dailyComments === "object" ? loaded.dailyComments : {},
    };
    this.seenSet = new Set(this.state.seenPostIds);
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

  private async downloadMomentPhotos(
    client: IWeChatClient,
    accountId: string,
    post: WeChatMoment,
    maxPhotos = 2
  ): Promise<string[]> {
    const mediaList = Array.isArray(post.media) ? post.media : [];
    if (!mediaList.length) return [];
    await fsp.mkdir(this.momentsMediaDir, { recursive: true, mode: 0o700 });

    const downloaded: string[] = [];
    const limit = Math.min(maxPhotos, mediaList.length);
    for (let i = 0; i < limit; i++) {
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
          downloaded.push(resolved);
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
    return downloaded;
  }

  private async decideMomentInteraction(
    cfg: AgentConfig,
    post: WeChatMoment,
    imagePaths: string[]
  ): Promise<MomentDecision | null> {
    await fsp.mkdir(this.workspaceDir, { recursive: true, mode: 0o700 });
    const memoryText = this.memoryManager.readMemory().trim();

    const existingComments = (post.comments || [])
      .slice(-5)
      .map((c) => `${c.authorName || c.author || "好友"}: ${c.text || ""}`)
      .join("\n");

    const prompt = [
      "你就是全局记忆里的本人，正在刷微信朋友圈。请根据全局记忆中的人物设定和下面的好友动态（以及附带的配图，如有），决定是否点赞、是否留一句自然简短的朋友圈评论。",
      "要求：",
      "1. 像真人刷朋友圈一样自然，不要客服腔、不说教、不强行押韵写诗、不泄露全局记忆里的私密资料（绝不原样复述对方偏好）。",
      '2. 评论要非常简短口语（一般 5～25 字），觉得只点赞就够了就把 comment 留空字符串 ""。',
      '3. 严格只输出一行合法 JSON，不要任何 Markdown 代码块或多余文字：{"like": true, "comment": "..."}',
      "",
      memoryText ? `=== 全局记忆 ===\n${memoryText}\n=== 全局记忆结束 ===` : "",
      "",
      `[当前时间: ${formatBeijingNow()}]`,
      `[发动态的好友]: ${post.authorName || post.author} (${post.author})`,
      `[动态文案]: ${post.text || "（无文字，纯图片/分享）"}`,
      post.location
        ? `[定位]: ${typeof post.location === "string" ? post.location : JSON.stringify(post.location)}`
        : "",
      post.share?.title ? `[分享卡片]: ${post.share.title}` : "",
      existingComments ? `[已有评论]:\n${existingComments}` : "",
    ]
      .filter(Boolean)
      .join("\n");

    const validImages = imagePaths.filter((p) => typeof p === "string" && fs.existsSync(p));
    const res = await this.providerManager.runWithHarness(cfg.activeHarness, cfg.activeProviderIds, {
      workspaceDir: this.workspaceDir,
      prompt,
      imagePaths: validImages,
      sandboxMode: "read-only",
      networkAccess: false,
      timeoutMs: Math.min(cfg.turnTimeoutMs || 90000, 90000),
      ephemeral: true,
      extraEnv: { ...ISOLATED_WX_ENV },
    });

    const raw = (res.reply || "").trim();
    const jsonMatch = raw.match(/\{[\s\S]*\}/);
    if (!jsonMatch) return null;
    const parsed = JSON.parse(jsonMatch[0]) as { like?: unknown; comment?: unknown };
    return {
      like: Boolean(parsed.like),
      comment: typeof parsed.comment === "string" ? parsed.comment.trim() : "",
    };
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
      const posts = await client.listMoments(accountId, 15);
      const nowSec = Math.floor(Date.now() / 1000);
      const maxAgeSec = Math.max(1, Number(mCfg.maxPostAgeHours) || 24) * 3600;
      const todayKey = getBeijingParts().dateKey;
      const maxLikes = Math.max(0, Number(mCfg.maxLikesPerDay) || 10);
      const maxComments = Math.max(0, Number(mCfg.maxCommentsPerDay) || 5);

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

      if (!candidates.length) {
        if (force) {
          this.emitActivity({
            level: "info",
            category: "moments",
            title: "朋友圈巡检完成",
            detail: "暂无白名单好友的近期新动态",
          });
        }
        return { ok: true, summary: "暂无符合条件的近期白名单动态", evaluated: 0, liked: 0, commented: 0 };
      }

      for (const post of candidates) {
        if (opts.signal?.aborted) break;

        let likesToday = Number(this.state.dailyLikes?.[todayKey] || 0);
        let commentsToday = Number(this.state.dailyComments?.[todayKey] || 0);
        const authorLabel = post.authorName || post.author;

        const downloadedPhotos = await this.downloadMomentPhotos(client, accountId, post, 2);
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
          decision = await this.decideMomentInteraction(cfg, post, downloadedPhotos);
          evaluated += 1;
        } catch (err) {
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
          mCfg.allowLike && decision.like && !post.likedByMe && likesToday < maxLikes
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

          if (wantLike) {
            try {
              await client.likeMoment(accountId, post.id);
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
              await sleep(randomInRange([2000, 5000], 2000, 5000), opts.signal);
              if (opts.signal?.aborted) break;
            }
            try {
              const res = await client.commentMoment(
                accountId,
                post.id,
                decision.comment,
                idempotencyKeyFor(post.id, 0, "codex-mom")
              );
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
              this.emitActivity({
                level: "error",
                category: "moments",
                title: `评论 ${authorLabel} 的朋友圈失败`,
                detail: err instanceof Error ? err.message : String(err),
                meta: { postId: post.id },
              });
            }
          }
        }

        await this.markSeen(post.id);
      }

      const summary = `已评估 ${evaluated} 条动态${effectiveDryRun ? "（模拟）" : ""}：点赞 ${liked}，评论 ${commented}`;
      return { ok: true, summary, evaluated, liked, commented };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.emitActivity({
        level: "error",
        category: "moments",
        title: "朋友圈巡检出错",
        detail: msg,
      });
      return { ok: false, summary: `巡检失败：${msg}`, evaluated, liked, commented };
    } finally {
      this.running = false;
    }
  }
}
