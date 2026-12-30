import { createHash } from "node:crypto";
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import type { ActivityEvent, AgentConfig, StickerEntry } from "../../shared/types.js";
import type { IProviderManager } from "../harness/interface.js";
import type { IHubManager, IWeChatClient } from "../wechat/interface.js";
import {
  createActivityEvent,
  execFileAsync,
  extFromContentType,
  idempotencyKeyFor,
  ISOLATED_WX_ENV,
  loadJsonFile,
  safeId,
  saveJsonAtomic,
} from "./memory-manager.js";

export interface StickerManagerOptions {
  storeDir: string;
  workspaceDir: string;
  hubManager: IHubManager;
  providerManager: IProviderManager;
  getConfig: () => AgentConfig;
  onActivity?: (event: ActivityEvent) => void;
  onCatalogChanged?: (stickers: StickerEntry[]) => void;
}

export interface StealStickerResult {
  ok: boolean;
  stickerId?: string | null;
  previewPng?: string;
  meaning?: string;
  tags?: string[];
  errorReason?: string;
}

interface PreviewCacheEntry {
  mtimeMs: number;
  dataUrl: string;
}

function mimeTypeFromPath(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === ".png") return "image/png";
  if (ext === ".jpg" || ext === ".jpeg") return "image/jpeg";
  if (ext === ".webp") return "image/webp";
  if (ext === ".gif") return "image/gif";
  if (ext === ".bmp") return "image/bmp";
  return "image/png";
}

function computeFileHashes(filePath: string): { md5: string; sha256: string } | null {
  try {
    if (!filePath || !fs.existsSync(filePath)) return null;
    const buf = fs.readFileSync(filePath);
    if (buf.length === 0) return null;
    return {
      md5: createHash("md5").update(buf).digest("hex"),
      sha256: createHash("sha256").update(buf).digest("hex"),
    };
  } catch {
    return null;
  }
}

export class StickerManager {
  private readonly stickersStateFile: string;
  private readonly stickersMediaDir: string;
  private readonly inboxDir: string;
  private readonly workspaceDir: string;
  private readonly hubManager: IHubManager;
  private readonly providerManager: IProviderManager;
  private readonly getConfig: () => AgentConfig;
  private readonly onActivity?: (event: ActivityEvent) => void;
  private readonly onCatalogChanged?: (stickers: StickerEntry[]) => void;

  private catalog: Record<string, StickerEntry>;
  private readonly previewCache = new Map<string, PreviewCacheEntry>();
  private opLock: Promise<unknown> = Promise.resolve();
  private syncRunning = false;

  constructor(opts: StickerManagerOptions) {
    this.workspaceDir = opts.workspaceDir;
    this.stickersStateFile = path.join(opts.storeDir, "state", "stickers.json");
    this.stickersMediaDir = path.join(opts.workspaceDir, "stickers");
    this.inboxDir = path.join(opts.workspaceDir, "inbox");
    this.hubManager = opts.hubManager;
    this.providerManager = opts.providerManager;
    this.getConfig = opts.getConfig;
    this.onActivity = opts.onActivity;
    this.onCatalogChanged = opts.onCatalogChanged;
    this.catalog = this.loadCatalogFromDisk();
  }

  private emitActivity(partial: Omit<ActivityEvent, "id" | "ts">): void {
    this.onActivity?.(createActivityEvent(partial));
  }

  private enqueueOp<T>(fn: () => Promise<T>): Promise<T> {
    const next = this.opLock.then(fn, fn);
    this.opLock = next.catch(() => undefined);
    return next;
  }

  private collectHashes(paths: Array<string | null | undefined>, extra: string[] = []): string[] {
    const out = new Set<string>(extra.map((x) => x.trim().toLowerCase()).filter(Boolean));
    for (const p of paths) {
      if (!p) continue;
      const h = computeFileHashes(p);
      if (h) {
        out.add(h.md5);
        out.add(h.sha256);
      }
    }
    return Array.from(out);
  }

  private findExistingByHashes(hashes: string[]): StickerEntry | null {
    if (!hashes.length) return null;
    const target = new Set(hashes.map((h) => h.toLowerCase()));
    for (const entry of Object.values(this.catalog)) {
      if (!entry?.id) continue;
      if (target.has(entry.id.toLowerCase())) return entry;
      if (Array.isArray(entry.contentHashes)) {
        for (const h of entry.contentHashes) {
          if (target.has(h.toLowerCase())) return entry;
        }
      }
    }
    return null;
  }

  private loadCatalogFromDisk(): Record<string, StickerEntry> {
    const raw = loadJsonFile<Record<string, Partial<StickerEntry>>>(this.stickersStateFile, {});
    const out: Record<string, StickerEntry> = {};
    if (raw && typeof raw === "object") {
      for (const [key, item] of Object.entries(raw)) {
        const id = typeof item?.id === "string" && item.id ? item.id : key;
        if (!id) continue;
        const previewPath = typeof item?.previewPath === "string" ? item.previewPath : "";
        const storedHashes = Array.isArray(item?.contentHashes)
          ? item.contentHashes.map((h) => String(h).trim().toLowerCase()).filter(Boolean)
          : [];
        const hydratedHashes = storedHashes.length
          ? storedHashes
          : this.collectHashes([previewPath], [id]);
        out[id] = {
          id,
          meaning: typeof item?.meaning === "string" ? item.meaning : "自定义表情包",
          tags: Array.isArray(item?.tags) ? item.tags.map((t) => String(t).trim()).filter(Boolean) : [],
          from: typeof item?.from === "string" ? item.from : "saved",
          previewPath,
          ...(hydratedHashes.length ? { contentHashes: hydratedHashes } : {}),
          addedAt: typeof item?.addedAt === "number" ? item.addedAt : 0,
        };
      }
    }
    return out;
  }

  reloadCatalog(): void {
    this.catalog = this.loadCatalogFromDisk();
    this.previewCache.clear();
  }

  private async persistCatalog(): Promise<void> {
    const stripped: Record<string, Omit<StickerEntry, "previewDataUrl">> = {};
    for (const [id, entry] of Object.entries(this.catalog)) {
      stripped[id] = {
        id: entry.id,
        meaning: entry.meaning,
        tags: entry.tags,
        from: entry.from,
        previewPath: entry.previewPath,
        ...(entry.contentHashes?.length ? { contentHashes: entry.contentHashes } : {}),
        addedAt: entry.addedAt,
      };
    }
    try {
      await saveJsonAtomic(this.stickersStateFile, stripped);
    } catch (err) {
      this.emitActivity({
        level: "warn",
        category: "sticker",
        title: "保存表情包索引失败",
        detail: err instanceof Error ? err.message : String(err),
      });
    }
  }

  private readPreviewDataUrl(previewPath: string): string | null {
    if (!previewPath) return null;
    try {
      const st = fs.statSync(previewPath);
      if (!st.isFile() || st.size === 0 || st.size > 5 * 1024 * 1024) return null;
      const cached = this.previewCache.get(previewPath);
      if (cached && cached.mtimeMs === st.mtimeMs) {
        return cached.dataUrl;
      }
      const buf = fs.readFileSync(previewPath);
      const mime = mimeTypeFromPath(previewPath);
      const dataUrl = `data:${mime};base64,${buf.toString("base64")}`;
      this.previewCache.set(previewPath, { mtimeMs: st.mtimeMs, dataUrl });
      return dataUrl;
    } catch {
      return null;
    }
  }

  hasSticker(stickerId: string): boolean {
    return Boolean(this.catalog[stickerId]);
  }

  getCount(): number {
    return Object.keys(this.catalog).length;
  }

  listStickers(): StickerEntry[] {
    return Object.values(this.catalog)
      .filter((s) => Boolean(s?.id))
      .sort((a, b) => (b.addedAt || 0) - (a.addedAt || 0))
      .map((entry) => ({
        ...entry,
        previewDataUrl: this.readPreviewDataUrl(entry.previewPath),
      }));
  }

  async updateStickerMeta(
    stickerId: string,
    patch: { meaning?: string; tags?: string[] }
  ): Promise<StickerEntry[]> {
    return this.enqueueOp(async () => {
      const id = stickerId.trim();
      const cur = this.catalog[id];
      if (!cur) {
        throw new Error(`未找到表情包: ${id}`);
      }
      const nextMeaning =
        typeof patch.meaning === "string" && patch.meaning.trim()
          ? patch.meaning.trim()
          : cur.meaning;
      const nextTags = Array.isArray(patch.tags)
        ? patch.tags.map((t) => String(t).trim()).filter(Boolean).slice(0, 12)
        : cur.tags;

      this.catalog[id] = {
        ...cur,
        meaning: nextMeaning,
        tags: nextTags,
      };
      await this.persistCatalog();
      const nextList = this.listStickers();
      this.onCatalogChanged?.(nextList);
      this.emitActivity({
        level: "success",
        category: "sticker",
        title: "已更新表情包标注",
        detail: `${nextMeaning}${nextTags.length ? ` [${nextTags.join(", ")}]` : ""}`,
        meta: { stickerId: id },
      });
      return nextList;
    });
  }

  async addLocalImageSticker(filePath: string): Promise<StickerEntry> {
    return this.enqueueOp(async () => {
      const client = this.hubManager.getClient();
      const accountId = this.hubManager.getActiveAccountId();
      if (!client || !accountId) {
        throw new Error("微信尚未连接，无法添加到微信收藏表情");
      }
      const resolved = path.resolve(filePath);
      if (!fs.existsSync(resolved)) {
        throw new Error(`文件不存在: ${resolved}`);
      }

      // Deduplicate before uploading or vision-tagging
      const localHashes = this.collectHashes([resolved]);
      const dup = this.findExistingByHashes(localHashes);
      if (dup) {
        this.emitActivity({
          level: "info",
          category: "sticker",
          title: "该表情包已在图库中，已跳过重复收藏与识图",
          detail: dup.meaning,
          meta: { stickerId: dup.id },
        });
        return {
          ...dup,
          previewDataUrl: this.readPreviewDataUrl(dup.previewPath),
        };
      }

      await fsp.mkdir(this.stickersMediaDir, { recursive: true, mode: 0o700 });
      const beforeSaved = await client.listSavedStickers(accountId).catch(() => []);
      const beforeIds = new Set(beforeSaved.map((it) => it?.id).filter(Boolean));

      const idempotencyKey = idempotencyKeyFor(`local-sticker-${resolved}-${Date.now()}`, 0, "sticker-local");
      let stickerId = await client.addStickerFromFile(accountId, resolved, idempotencyKey);
      if (!stickerId) {
        const afterSaved = await client.listSavedStickers(accountId).catch(() => []);
        const added = afterSaved.find((it) => it?.id && !beforeIds.has(it.id));
        if (added) stickerId = added.id;
      }
      if (!stickerId) {
        throw new Error("添加到微信收藏表情失败（未返回 stickerId）");
      }

      if (this.catalog[stickerId]) {
        const existing = this.catalog[stickerId];
        existing.contentHashes = Array.from(new Set([...(existing.contentHashes || []), ...localHashes]));
        await this.persistCatalog();
        return {
          ...existing,
          previewDataUrl: this.readPreviewDataUrl(existing.previewPath),
        };
      }

      const previewPath = path.join(this.stickersMediaDir, `local-${safeId(stickerId)}-${Date.now()}.png`);
      let hasPreview = false;
      try {
        const ok = await client.previewSavedSticker(accountId, stickerId, previewPath);
        if (ok && fs.existsSync(previewPath)) hasPreview = true;
      } catch {
        // Fallback to copying/converting local file below
      }
      if (!hasPreview) {
        try {
          const rendered = await this.renderStickerPreviewPng(resolved, previewPath);
          if (rendered !== previewPath) {
            fs.copyFileSync(rendered, previewPath);
          }
          hasPreview = fs.existsSync(previewPath);
        } catch {
          // ignore
        }
      }

      const baseLabel = path.basename(resolved, path.extname(resolved)).slice(0, 40) || "自定义表情包";
      let meaning = baseLabel;
      let tags: string[] = ["自定义"];
      if (hasPreview) {
        try {
          const desc = await this.tagStickerWithHarness(previewPath);
          if (desc?.meaning) meaning = desc.meaning;
          if (desc?.tags?.length) tags = desc.tags;
        } catch {
          // Keep filename fallback if vision description fails
        }
      }

      const allHashes = this.collectHashes([resolved, hasPreview ? previewPath : null], [stickerId]);
      const entry: StickerEntry = {
        id: stickerId,
        meaning,
        tags,
        from: "local-import",
        previewPath: hasPreview ? previewPath : "",
        contentHashes: allHashes,
        addedAt: Date.now(),
      };
      this.catalog[stickerId] = entry;
      await this.persistCatalog();
      this.onCatalogChanged?.(this.listStickers());
      this.emitActivity({
        level: "success",
        category: "sticker",
        title: "已导入本地图片到微信表情库",
        detail: meaning,
        meta: { stickerId },
      });
      return {
        ...entry,
        previewDataUrl: this.readPreviewDataUrl(entry.previewPath),
      };
    });
  }

  async removeSticker(stickerId: string): Promise<StickerEntry[]> {
    return this.enqueueOp(async () => {
      const id = stickerId.trim();
      if (!id) return this.listStickers();
      const client = this.hubManager.getClient();
      const accountId = this.hubManager.getActiveAccountId();
      if (client && accountId) {
        try {
          await client.removeSavedSticker(
            accountId,
            id,
            idempotencyKeyFor(`rm-sticker-${id}-${Date.now()}`, 0, "sticker-rm")
          );
        } catch (err) {
          this.emitActivity({
            level: "warn",
            category: "sticker",
            title: "从微信移出收藏表情失败（将同步移除本地索引）",
            detail: err instanceof Error ? err.message : String(err),
            meta: { stickerId: id },
          });
        }
      }

      const existing = this.catalog[id];
      if (existing) {
        delete this.catalog[id];
        if (existing.previewPath) {
          this.previewCache.delete(existing.previewPath);
          const stillReferenced = Object.values(this.catalog).some(
            (e) => e.previewPath === existing.previewPath
          );
          if (!stillReferenced) {
            await fsp.unlink(existing.previewPath).catch(() => {});
          }
        }
        await this.persistCatalog();
      }
      const next = this.listStickers();
      this.onCatalogChanged?.(next);
      this.emitActivity({
        level: "info",
        category: "sticker",
        title: "已删除表情包",
        detail: existing?.meaning || id,
        meta: { stickerId: id },
      });
      return next;
    });
  }

  formatCatalogForPrompt(maxItems?: number): string {
    const cfg = this.getConfig();
    const limit = Math.max(0, Number(maxItems ?? cfg.stickers?.maxCatalogInPrompt ?? 35));
    if (!limit) return "";
    // Stable ordering (oldest first, tie-break by id) preserves prompt prefix cache when new stickers are stolen
    const allEntries = Object.values(this.catalog).filter((s) => Boolean(s?.id));
    const latestSlice = allEntries
      .slice()
      .sort((a, b) => (b.addedAt || 0) - (a.addedAt || 0) || a.id.localeCompare(b.id))
      .slice(0, limit);
    const entries = latestSlice.sort(
      (a, b) => (a.addedAt || 0) - (b.addedAt || 0) || a.id.localeCompare(b.id)
    );
    if (!entries.length) return "";
    return entries
      .map((s) => {
        const tags = Array.isArray(s.tags) && s.tags.length ? ` [${s.tags.join("/")}]` : "";
        return `- ${s.id}: ${s.meaning || "自定义表情包"}${tags}`;
      })
      .join("\n");
  }

  private async renderStickerPreviewPng(srcPath: string, outPng: string): Promise<string> {
    const ext = path.extname(srcPath).toLowerCase();
    if (ext === ".png" || ext === ".jpg" || ext === ".jpeg") {
      return srcPath;
    }
    const ffmpegBin = this.hubManager.resolveBinary("ffmpeg");
    try {
      await execFileAsync(ffmpegBin, ["-y", "-i", srcPath, "-frames:v", "1", outPng], {
        cwd: this.workspaceDir,
        timeoutMs: 20000,
      });
      if (fs.existsSync(outPng) && fs.statSync(outPng).size > 0) {
        return outPng;
      }
    } catch (err) {
      this.emitActivity({
        level: "warn",
        category: "sticker",
        title: "ffmpeg 提取表情包预览帧失败",
        detail: err instanceof Error ? err.message : String(err),
        meta: { srcPath, ffmpegBin },
      });
    }
    return srcPath;
  }

  private async tagStickerWithHarness(
    imagePath: string
  ): Promise<{ meaning: string; tags: string[] } | null> {
    if (!imagePath || !fs.existsSync(imagePath)) return null;
    await fsp.mkdir(this.workspaceDir, { recursive: true, mode: 0o700 });
    const cfg = this.getConfig();
    const prompt =
      "请看这张微信表情包，用极简中文总结它的画面、配文、情绪和适用聊天场景。" +
      '严格只输出一行合法 JSON（不要 Markdown 代码块）：{"meaning":"15到35字简述画面+配文+适用场景","tags":["情绪词1","场景词2","角色或主题"]}';

    try {
      const result = await this.providerManager.runWithHarness(cfg.activeHarness, cfg.activeProviderIds, {
        workspaceDir: this.workspaceDir,
        prompt,
        imagePaths: [imagePath],
        sandboxMode: "read-only",
        networkAccess: false,
        timeoutMs: Math.min(cfg.turnTimeoutMs || 90000, 90000),
        ephemeral: true,
        isolateCodingInstructions: true,
        extraEnv: { ...ISOLATED_WX_ENV },
      });
      const raw = (result.reply || "").trim();
      const match = raw.match(/\{[\s\S]*\}/);
      if (!match) return null;
      const parsed = JSON.parse(match[0]) as { meaning?: unknown; tags?: unknown };
      return {
        meaning: typeof parsed.meaning === "string" ? parsed.meaning.trim() : "",
        tags: Array.isArray(parsed.tags)
          ? parsed.tags
              .map((t) => String(t).trim())
              .filter(Boolean)
              .slice(0, 5)
          : [],
      };
    } catch (err) {
      this.emitActivity({
        level: "warn",
        category: "sticker",
        title: "视觉标注表情包失败",
        detail: err instanceof Error ? err.message : String(err),
        harness: cfg.activeHarness,
        meta: { imagePath },
      });
      return null;
    }
  }

  async stealReceivedSticker(
    client: IWeChatClient,
    accountId: string,
    threadId: string,
    messageId: string,
    fromLabel: string,
    autoSteal: boolean,
    dryRun: boolean
  ): Promise<StealStickerResult> {
    return this.enqueueOp(async () => {
      const threadInbox = path.join(this.inboxDir, safeId(threadId));
      await fsp.mkdir(threadInbox, { recursive: true, mode: 0o700 });
      const shortHash = createHash("sha256").update(String(messageId)).digest("hex").slice(0, 12);
      const stamp = Date.now();
      const tmpOut = path.join(threadInbox, `sticker-${stamp}-${shortHash}.tmp`);

      let finalPath: string | null = null;
      let assetId: string | null = null;
      let downloadErrorReason: string | null = null;

      try {
        const dl = await client.downloadMessageMedia(accountId, threadId, messageId, tmpOut, "best");
        assetId = dl.assetId || null;
        if (dl.errorReason) {
          downloadErrorReason = dl.errorReason;
        }
        const candidatePath = dl.filePath || tmpOut;
        if (candidatePath && fs.existsSync(candidatePath) && fs.statSync(candidatePath).size > 0) {
          if (candidatePath === tmpOut) {
            const ext = extFromContentType(dl.contentType, ".bin");
            const renamed = path.join(threadInbox, `sticker-${stamp}-${shortHash}${ext}`);
            await fsp.rename(tmpOut, renamed);
            finalPath = renamed;
          } else {
            finalPath = candidatePath;
          }
        } else {
          await fsp.unlink(tmpOut).catch(() => {});
        }
      } catch (err) {
        await fsp.unlink(tmpOut).catch(() => {});
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.includes("sticker_source_dns_not_public")) {
          downloadErrorReason = "sticker_source_dns_not_public";
        } else {
          downloadErrorReason = "download_failed";
        }
        this.emitActivity({
          level: "warn",
          category: "sticker",
          title:
            downloadErrorReason === "sticker_source_dns_not_public"
              ? "表情包下载受阻：非公网 DNS (Clash Fake-IP)"
              : "下载对方表情包失败",
          detail:
            downloadErrorReason === "sticker_source_dns_not_public"
              ? "检测到 sticker_source_dns_not_public，请将 +.qpic.cn / +.tc.qq.com / +.weixin.qq.com 加入代理 fake-ip-filter 后重试。"
              : msg.slice(0, 260),
          threadId,
          meta: { messageId, errorReason: downloadErrorReason },
        });
        return { ok: false, errorReason: downloadErrorReason };
      }

      if (!finalPath) {
        const reason = downloadErrorReason || "download_failed";
        if (reason === "sticker_source_dns_not_public") {
          this.emitActivity({
            level: "warn",
            category: "sticker",
            title: "表情包下载受阻：非公网 DNS (Clash Fake-IP)",
            detail:
              "检测到 sticker_source_dns_not_public，请将 +.qpic.cn / +.tc.qq.com / +.weixin.qq.com 加入代理 fake-ip-filter 后重试。",
            threadId,
            meta: { messageId, errorReason: reason },
          });
        }
        return { ok: false, errorReason: reason };
      }

      await fsp.mkdir(this.stickersMediaDir, { recursive: true, mode: 0o700 });
      const previewPng = await this.renderStickerPreviewPng(
        finalPath,
        path.join(this.stickersMediaDir, `preview-${shortHash}.png`)
      );

      // 1. Pre-check exact content hashes (raw MD5/SHA-256 + preview hash) to prevent duplicate upload & vision API waste!
      const rawHashes = computeFileHashes(finalPath);
      const allCandidateHashes = this.collectHashes([finalPath, previewPng]);
      const existingByContent = this.findExistingByHashes(allCandidateHashes);
      if (existingByContent) {
        existingByContent.contentHashes = Array.from(
          new Set([...(existingByContent.contentHashes || []), ...allCandidateHashes])
        );
        await this.persistCatalog();
        if (finalPath !== existingByContent.previewPath) {
          await fsp.unlink(finalPath).catch(() => {});
        }
        if (previewPng && existingByContent.previewPath && previewPng !== existingByContent.previewPath) {
          await fsp.unlink(previewPng).catch(() => {});
        }
        this.emitActivity({
          level: "info",
          category: "sticker",
          title: "命中已有表情包缓存，已跳过重复收藏与识图",
          detail: existingByContent.meaning,
          threadId,
          meta: { stickerId: existingByContent.id },
        });
        return {
          ok: true,
          stickerId: existingByContent.id,
          previewPng: existingByContent.previewPath || previewPng,
          meaning: existingByContent.meaning,
          tags: existingByContent.tags,
        };
      }

      let stickerId: string | null = null;
      if (autoSteal && !dryRun) {
        // Snapshot current saved IDs before adding so we can reliably identify the new sticker without double-uploading
        const beforeSaved = await client.listSavedStickers(accountId).catch(() => []);
        const beforeIds = new Set(beforeSaved.map((it) => it?.id).filter(Boolean));

        // If WeChat already has this exact MD5 saved, skip uploading altogether!
        if (rawHashes?.md5 && beforeIds.has(rawHashes.md5)) {
          stickerId = rawHashes.md5;
        } else {
          let addAttemptSucceeded = false;
          if (assetId) {
            try {
              stickerId = await client.addStickerFromMessage(
                accountId,
                messageId,
                assetId,
                idempotencyKeyFor(messageId, 0, "codex-steal")
              );
              addAttemptSucceeded = true;
            } catch (err) {
              this.emitActivity({
                level: "warn",
                category: "sticker",
                title: "直接收藏消息表情包失败，尝试本地文件回退",
                detail: err instanceof Error ? err.message : String(err),
                threadId,
                meta: { messageId },
              });
            }
          }

          // CRITICAL: If addStickerFromMessage succeeded, NEVER fall back to addStickerFromFile
          // (which re-encodes with a different MD5 and creates a duplicate!). Resolve the saved ID via listSavedStickers instead.
          if (addAttemptSucceeded && !stickerId) {
            try {
              const afterSaved = await client.listSavedStickers(accountId);
              const added =
                afterSaved.find((it) => it?.id && !beforeIds.has(it.id)) ||
                (rawHashes?.md5 ? afterSaved.find((it) => it?.id === rawHashes.md5) : undefined);
              if (added) stickerId = added.id;
            } catch {
              // Ignore secondary lookup failure
            }
          }

          if (!addAttemptSucceeded && !stickerId) {
            try {
              stickerId = await client.addStickerFromFile(
                accountId,
                finalPath,
                idempotencyKeyFor(messageId, 1, "codex-steal")
              );
              addAttemptSucceeded = true;
              if (!stickerId) {
                const afterSaved = await client.listSavedStickers(accountId).catch(() => []);
                const added = afterSaved.find((it) => it?.id && !beforeIds.has(it.id));
                if (added) stickerId = added.id;
              }
            } catch (err) {
              this.emitActivity({
                level: "warn",
                category: "sticker",
                title: "本地文件收藏表情包回退失败",
                detail: err instanceof Error ? err.message : String(err),
                threadId,
                meta: { messageId },
              });
            }
          }
        }
      }

      let meaning = "";
      let tags: string[] = [];
      if (stickerId && this.catalog[stickerId]) {
        const cur = this.catalog[stickerId];
        meaning = cur.meaning || "";
        tags = cur.tags || [];
        cur.contentHashes = Array.from(new Set([...(cur.contentHashes || []), ...allCandidateHashes]));
        await this.persistCatalog();
      } else {
        const tagged = await this.tagStickerWithHarness(previewPng);
        if (tagged) {
          meaning = tagged.meaning;
          tags = tagged.tags;
        }
        if (stickerId) {
          const cfg = this.getConfig();
          const stablePreview = path.join(this.stickersMediaDir, `saved-${safeId(stickerId)}-${Date.now()}.png`);
          let finalPreviewPath = previewPng;
          try {
            fs.copyFileSync(previewPng, stablePreview);
            finalPreviewPath = stablePreview;
          } catch {
            // Keep previewPng if copy fails
          }
          const hashes = this.collectHashes([finalPath, previewPng, finalPreviewPath], [stickerId]);
          this.catalog[stickerId] = {
            id: stickerId,
            meaning: meaning || "偷来的微信表情包",
            tags,
            from: fromLabel || threadId,
            previewPath: finalPreviewPath,
            contentHashes: hashes,
            addedAt: Date.now(),
          };
          await this.persistCatalog();
          const updatedList = this.listStickers();
          this.onCatalogChanged?.(updatedList);
          this.emitActivity({
            level: "success",
            category: "sticker",
            title: "已自动偷取并标注新表情包",
            detail: `${this.catalog[stickerId].meaning}${tags.length ? ` [${tags.join("/")}]` : ""}`,
            threadId,
            harness: cfg.activeHarness,
            meta: { stickerId, from: fromLabel || threadId },
          });
        }
      }

      return {
        ok: true,
        stickerId,
        previewPng,
        meaning,
        tags,
      };
    });
  }

  async syncSavedStickers(
    client: IWeChatClient,
    accountId: string,
    opts: { force?: boolean } = {}
  ): Promise<StickerEntry[]> {
    return this.enqueueOp(async () => {
      if (this.syncRunning) return this.listStickers();
      const cfg = this.getConfig();
      if (!opts.force && cfg.stickers?.enabled === false) {
        return this.listStickers();
      }

      this.syncRunning = true;
      try {
        await fsp.mkdir(this.stickersMediaDir, { recursive: true, mode: 0o700 });
        const items = await client.listSavedStickers(accountId);
        const liveIds = new Set(items.map((it) => it?.id).filter(Boolean));

        let changed = false;
        let removedCount = 0;
        let addedCount = 0;

        for (const id of Object.keys(this.catalog)) {
          if (!liveIds.has(id)) {
            const stale = this.catalog[id];
            delete this.catalog[id];
            if (stale?.previewPath) {
              this.previewCache.delete(stale.previewPath);
              const stillRef = Object.values(this.catalog).some(
                (e) => e.previewPath === stale.previewPath
              );
              if (!stillRef) {
                await fsp.unlink(stale.previewPath).catch(() => {});
              }
            }
            changed = true;
            removedCount += 1;
          }
        }

        for (const item of items.slice(0, 30)) {
          const id = item?.id;
          if (!id || this.catalog[id]) continue;
          const outPng = path.join(this.stickersMediaDir, `saved-${safeId(id)}-${Date.now()}.png`);
          try {
            const ok = await client.previewSavedSticker(accountId, id, outPng);
            if (ok && fs.existsSync(outPng) && fs.statSync(outPng).size > 0) {
              const hashes = this.collectHashes([outPng], [id]);
              const dup = this.findExistingByHashes(hashes);
              const tagged = dup
                ? { meaning: dup.meaning, tags: dup.tags }
                : await this.tagStickerWithHarness(outPng);
              this.catalog[id] = {
                id,
                meaning: tagged?.meaning || item.caption || "已收藏的微信表情包",
                tags: tagged?.tags || [],
                from: dup?.from || "saved",
                previewPath: outPng,
                contentHashes: hashes,
                addedAt: Date.now(),
              };
              changed = true;
              addedCount += 1;
              this.emitActivity({
                level: "info",
                category: "sticker",
                title: dup ? "已复用已有语义同步表情包" : "已同步并标注已收藏表情包",
                detail: `${this.catalog[id].meaning}${this.catalog[id].tags.length ? ` [${this.catalog[id].tags.join("/")}]` : ""}`,
                harness: cfg.activeHarness,
                meta: { stickerId: id },
              });
            }
          } catch (err) {
            this.emitActivity({
              level: "warn",
              category: "sticker",
              title: "预览已收藏表情包失败",
              detail: err instanceof Error ? err.message : String(err),
              meta: { stickerId: id },
            });
          }
        }

        if (changed) {
          await this.persistCatalog();
        }
        const stickers = this.listStickers();
        if (changed) {
          this.onCatalogChanged?.(stickers);
        }
        if (changed || opts.force) {
          this.emitActivity({
            level: "success",
            category: "sticker",
            title: "表情包库同步完成",
            detail: `当前共 ${stickers.length} 个表情包（新增 ${addedCount}，移除 ${removedCount}）`,
            meta: { total: stickers.length, addedCount, removedCount },
          });
        }
        return stickers;
      } finally {
        this.syncRunning = false;
      }
    });
  }
}
