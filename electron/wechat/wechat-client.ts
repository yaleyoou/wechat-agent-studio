import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type {
  QrLoginOperation,
  SendQuoteTarget,
  WeChatAccount,
  WeChatChat,
  WeChatChatHistory,
  WeChatChatHistoryItem,
  WeChatContact,
  WeChatMessage,
  WeChatMoment,
} from "../../shared/types.js";
import type {
  IWeChatClient,
  MediaDownloadResult,
  MediaInspectResult,
  SavedStickerItem,
  TypingIndicatorResult,
  WeChatSseEvent,
} from "./interface.js";

export interface WeChatClientOptions {
  baseUrl: string;
  token: string;
  wxBin?: string;
  cwd?: string;
  defaultTimeoutMs?: number;
}

interface HttpErrorPayload {
  error?: {
    code?: string;
    message?: string;
  };
  message?: string;
  code?: string;
}

function enc(segment: string): string {
  return encodeURIComponent(segment);
}

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, Math.floor(value)));
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function parseJsonLoose(raw: string): Record<string, unknown> {
  const trimmed = raw.trim();
  if (!trimmed) return {};
  try {
    const parsed = JSON.parse(trimmed) as unknown;
    return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : { value: parsed };
  } catch {
    // Handle NDJSON / multi-line progress output from wx --json by reading the last JSON line.
    const lines = trimmed
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
    for (let i = lines.length - 1; i >= 0; i--) {
      try {
        const parsed = JSON.parse(lines[i]) as unknown;
        if (parsed && typeof parsed === "object") {
          return parsed as Record<string, unknown>;
        }
      } catch {
        // Keep scanning backwards.
      }
    }
    throw new Error(`Unexpected non-JSON response: ${trimmed.slice(0, 240)}`);
  }
}

function formatErrorBody(status: number, bodyText: string): string {
  const trimmed = bodyText.trim();
  if (!trimmed) return `HTTP ${status}`;
  try {
    const parsed = JSON.parse(trimmed) as HttpErrorPayload;
    const code = parsed.error?.code || parsed.code;
    const msg = parsed.error?.message || parsed.message;
    if (code && msg) return `HTTP ${status} (${code}): ${msg}`;
    if (msg) return `HTTP ${status}: ${msg}`;
    if (code) return `HTTP ${status} (${code})`;
  } catch {
    // Plain text fallback.
  }
  return `HTTP ${status}: ${trimmed.slice(0, 300)}`;
}

function extractStickerId(res: Record<string, unknown>): string | null {
  const sticker = res.sticker as Record<string, unknown> | undefined;
  const result = res.result as Record<string, unknown> | undefined;
  const resultSticker = result?.sticker as Record<string, unknown> | undefined;
  const isUuidLike = (s: string) =>
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);

  const candidates = [
    sticker?.id,
    sticker?.md5,
    result?.stickerId,
    result?.savedStickerId,
    result?.md5,
    resultSticker?.id,
    resultSticker?.md5,
    res.stickerId,
    res.savedStickerId,
    res.md5,
    typeof result?.id === "string" && !result.id.startsWith("job_") && !isUuidLike(result.id)
      ? result.id
      : null,
    typeof res.id === "string" && !res.id.startsWith("job_") && !isUuidLike(res.id) ? res.id : null,
  ];
  for (const candidate of candidates) {
    if (typeof candidate === "string" && candidate.trim()) {
      return candidate.trim();
    }
  }
  return null;
}

function mapAccount(raw: Record<string, unknown>): WeChatAccount {
  return {
    id: String(raw.id ?? ""),
    alias: typeof raw.alias === "string" ? raw.alias : null,
    ownUsername: typeof raw.ownUsername === "string" ? raw.ownUsername : null,
    authenticated: Boolean(raw.authenticated),
    connection: typeof raw.connection === "string" ? raw.connection : "unknown",
    incomingTransport: typeof raw.incomingTransport === "string" ? raw.incomingTransport : "unknown",
    contactSyncReady: Boolean(raw.contactSyncReady),
    ...(typeof raw.storageMode === "string" ? { storageMode: raw.storageMode } : {}),
  };
}

function mapChat(raw: Record<string, unknown>): WeChatChat {
  const lm = raw.lastMessage && typeof raw.lastMessage === "object"
    ? (raw.lastMessage as Record<string, unknown>)
    : null;
  return {
    id: String(raw.id ?? ""),
    kind: typeof raw.kind === "string" ? raw.kind : "direct",
    displayName: typeof raw.displayName === "string" && raw.displayName ? raw.displayName : String(raw.id ?? ""),
    ...(typeof raw.peerId === "string" ? { peerId: raw.peerId } : {}),
    unreadCount: Number(raw.unreadCount ?? raw.badgeCount ?? 0) || 0,
    muted: Boolean(raw.muted),
    pinned: Boolean(raw.pinned),
    lastMessage: lm
      ? {
          id: String(lm.id ?? ""),
          direction: typeof lm.direction === "string" ? lm.direction : "incoming",
          type: Number(lm.type ?? 1) || 1,
          text: typeof lm.text === "string" ? lm.text : null,
          createdAt: typeof lm.createdAt === "string" ? lm.createdAt : null,
          senderId: typeof lm.senderId === "string" ? lm.senderId : null,
          senderName: typeof lm.senderName === "string" ? lm.senderName : null,
        }
      : null,
  };
}

function mapChatHistoryItem(raw: Record<string, unknown>): WeChatChatHistoryItem {
  const nestedRaw =
    raw.chatHistory && typeof raw.chatHistory === "object" && Array.isArray((raw.chatHistory as Record<string, unknown>).items)
      ? ((raw.chatHistory as Record<string, unknown>).items as unknown[])
      : Array.isArray(raw.items)
        ? raw.items
        : null;

  const nestedItems = nestedRaw
    ? nestedRaw
        .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === "object"))
        .map(mapChatHistoryItem)
    : undefined;

  return {
    id: String(raw.id ?? ""),
    dataType: typeof raw.dataType === "number" ? raw.dataType : null,
    kind: typeof raw.kind === "string" && raw.kind ? raw.kind : "unknown",
    senderName: typeof raw.senderName === "string" ? raw.senderName : null,
    sentAt: typeof raw.sentAt === "string" ? raw.sentAt : null,
    sentAtText: typeof raw.sentAtText === "string" ? raw.sentAtText : null,
    text: typeof raw.text === "string" ? raw.text : typeof raw.body === "string" ? raw.body : null,
    title: typeof raw.title === "string" ? raw.title : null,
    filename: typeof raw.filename === "string" ? raw.filename : null,
    fileExtension: typeof raw.fileExtension === "string" ? raw.fileExtension : null,
    advertisedByteLength:
      typeof raw.advertisedByteLength === "number" && Number.isFinite(raw.advertisedByteLength)
        ? raw.advertisedByteLength
        : null,
    ...(nestedItems && nestedItems.length > 0 ? { items: nestedItems } : {}),
  };
}

function mapChatHistory(raw: unknown): WeChatChatHistory | null {
  if (!raw || typeof raw !== "object") return null;
  const rec = raw as Record<string, unknown>;
  const itemsRaw = Array.isArray(rec.items) ? rec.items : [];
  if (itemsRaw.length === 0 && typeof rec.title !== "string") return null;
  return {
    title: typeof rec.title === "string" ? rec.title : null,
    truncated: Boolean(rec.truncated),
    items: itemsRaw
      .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === "object"))
      .map(mapChatHistoryItem),
  };
}

export function mapMessage(raw: Record<string, unknown>): WeChatMessage {
  const mentions = raw.mentions && typeof raw.mentions === "object"
    ? (raw.mentions as Record<string, unknown>)
    : null;
  const quote = raw.quote && typeof raw.quote === "object"
    ? (raw.quote as Record<string, unknown>)
    : null;
  const link = raw.link && typeof raw.link === "object"
    ? (raw.link as Record<string, unknown>)
    : null;
  const mediaList = Array.isArray(raw.media) ? raw.media : undefined;

  const quoteEmbeddedText =
    quote && typeof quote.embeddedText === "string" ? quote.embeddedText : null;
  const quoteBody =
    quote && typeof quote.body === "string" && quote.body.trim()
      ? quote.body
      : quote && typeof quote.text === "string" && quote.text.trim()
        ? quote.text
        : quoteEmbeddedText && quoteEmbeddedText.trim()
          ? quoteEmbeddedText
          : null;

  return {
    id: String(raw.id ?? ""),
    threadId: String(raw.threadId ?? ""),
    direction: typeof raw.direction === "string" ? raw.direction : "incoming",
    type: Number(raw.type ?? 1) || 1,
    appMessageType: typeof raw.appMessageType === "number" ? raw.appMessageType : null,
    body: typeof raw.body === "string" ? raw.body : null,
    createdAt: typeof raw.createdAt === "string" ? raw.createdAt : null,
    senderId: typeof raw.senderId === "string" ? raw.senderId : null,
    senderName: typeof raw.senderName === "string" ? raw.senderName : null,
    serverId: typeof raw.serverId === "string" ? raw.serverId : null,
    mentions: mentions
      ? {
          all: Boolean(mentions.all),
          self: Boolean(mentions.self),
          userIds: Array.isArray(mentions.userIds)
            ? mentions.userIds.map((u) => String(u)).filter(Boolean)
            : [],
        }
      : null,
    quote: quote
      ? {
          body: quoteBody,
          text: quoteBody,
          embeddedText: quoteEmbeddedText,
          embeddedImage: Boolean(quote.embeddedImage),
          senderId: typeof quote.senderId === "string" ? quote.senderId : null,
          senderName: typeof quote.senderName === "string" ? quote.senderName : null,
          direction: typeof quote.direction === "string" ? quote.direction : null,
          serverId:
            typeof quote.serverId === "string" || typeof quote.serverId === "number"
              ? String(quote.serverId)
              : null,
          messageId:
            typeof quote.messageId === "string"
              ? quote.messageId
              : typeof quote.id === "string"
                ? quote.id
                : null,
          type: typeof quote.type === "number" ? quote.type : null,
          appMessageType: typeof quote.appMessageType === "number" ? quote.appMessageType : null,
          state: typeof quote.state === "string" ? quote.state : null,
        }
      : null,
    link: link
      ? {
          title: typeof link.title === "string" ? link.title : null,
          url: typeof link.url === "string" ? link.url : null,
          description: typeof link.description === "string" ? link.description : null,
        }
      : null,
    media: mediaList
      ? mediaList
          .filter((m): m is Record<string, unknown> => Boolean(m && typeof m === "object"))
          .map((m) => ({
            ...(typeof m.id === "string" ? { id: m.id } : {}),
            ...(typeof m.kind === "string" ? { kind: m.kind } : {}),
            filename: typeof m.filename === "string" ? m.filename : null,
            contentType: typeof m.contentType === "string" ? m.contentType : null,
          }))
      : undefined,
    chatHistory: mapChatHistory(raw.chatHistory),
  };
}

function mapMoment(raw: Record<string, unknown>): WeChatMoment {
  const likesRaw = Array.isArray(raw.likes) ? raw.likes : [];
  const commentsRaw = Array.isArray(raw.comments) ? raw.comments : [];
  const mediaRaw = Array.isArray(raw.media) ? raw.media : [];
  const shareRaw = raw.share && typeof raw.share === "object"
    ? (raw.share as Record<string, unknown>)
    : null;

  return {
    id: String(raw.id ?? ""),
    author: String(raw.author ?? ""),
    authorName: typeof raw.authorName === "string" ? raw.authorName : null,
    text: typeof raw.text === "string" ? raw.text : null,
    createdAt: typeof raw.createdAt === "number" ? raw.createdAt : null,
    likedByMe: Boolean(raw.likedByMe),
    likes: likesRaw
      .filter((l): l is Record<string, unknown> => Boolean(l && typeof l === "object"))
      .map((l) => ({
        author: typeof l.author === "string" ? l.author : typeof l.user === "string" ? l.user : undefined,
        authorName:
          typeof l.authorName === "string" ? l.authorName : typeof l.name === "string" ? l.name : undefined,
      })),
    comments: commentsRaw
      .filter((c): c is Record<string, unknown> => Boolean(c && typeof c === "object"))
      .map((c) => {
        const rawReplyTo =
          c.replyTo && typeof c.replyTo === "object"
            ? (c.replyTo as Record<string, unknown>)
            : null;
        return {
          id: typeof c.id === "string" || typeof c.id === "number" ? String(c.id) : undefined,
          author:
            typeof c.author === "string"
              ? c.author
              : typeof c.user === "string"
                ? c.user
                : undefined,
          authorName:
            typeof c.authorName === "string"
              ? c.authorName
              : typeof c.name === "string"
                ? c.name
                : undefined,
          text: typeof c.text === "string" ? c.text : undefined,
          at: typeof c.at === "number" ? c.at : typeof c.createdAt === "number" ? c.createdAt : null,
          replyTo: rawReplyTo
            ? {
                id:
                  typeof rawReplyTo.id === "string" || typeof rawReplyTo.id === "number"
                    ? String(rawReplyTo.id)
                    : undefined,
                user:
                  typeof rawReplyTo.user === "string"
                    ? rawReplyTo.user
                    : typeof rawReplyTo.author === "string"
                      ? rawReplyTo.author
                      : undefined,
                name: typeof rawReplyTo.name === "string" ? rawReplyTo.name : undefined,
              }
            : null,
        };
      }),
    media: mediaRaw
      .filter((m): m is Record<string, unknown> => Boolean(m && typeof m === "object"))
      .map((m) => ({
        kind: typeof m.kind === "string" ? m.kind : undefined,
        type: typeof m.type === "string" ? m.type : undefined,
      })),
    location: raw.location ?? undefined,
    share: shareRaw
      ? {
          title: typeof shareRaw.title === "string" ? shareRaw.title : null,
          url: typeof shareRaw.url === "string" ? shareRaw.url : null,
        }
      : null,
    deleted: Boolean(raw.deleted),
  };
}

function parseMessageTimestampMs(ts?: string | null): number {
  if (!ts) return 0;
  const parsed = Date.parse(ts);
  if (Number.isFinite(parsed)) return parsed;
  const num = Number(ts);
  if (Number.isFinite(num) && num > 0) {
    return num < 1e12 ? num * 1000 : num;
  }
  return 0;
}

function extractMessageLocalId(id?: string | null): number | null {
  if (!id || !id.startsWith("msg_")) return null;
  try {
    const raw = Buffer.from(id.slice(4), "base64").toString("utf8");
    const parsed = JSON.parse(raw) as { localId?: string | number };
    const n = Number(parsed?.localId);
    return Number.isFinite(n) ? n : null;
  } catch {
    return null;
  }
}

export class WeChatClient implements IWeChatClient {
  private readonly baseUrl: string;
  private readonly token: string;
  private readonly wxBin: string;
  private readonly cwd: string;
  private readonly defaultTimeoutMs: number;

  constructor(opts: WeChatClientOptions) {
    this.baseUrl = opts.baseUrl.replace(/\/+$/, "");
    this.token = opts.token.trim();
    this.wxBin = opts.wxBin || "wx";
    this.cwd = opts.cwd || os.homedir();
    this.defaultTimeoutMs = opts.defaultTimeoutMs ?? 30_000;
  }

  private authHeaders(extra?: Record<string, string>): Record<string, string> {
    return {
      Authorization: `Bearer ${this.token}`,
      ...(extra || {}),
    };
  }

  private async requestJson<T = Record<string, unknown>>(
    method: string,
    route: string,
    options?: {
      body?: unknown;
      headers?: Record<string, string>;
      timeoutMs?: number;
      requireAuth?: boolean;
      allowNotFound?: boolean;
    }
  ): Promise<T> {
    const controller = new AbortController();
    const timeoutMs = options?.timeoutMs ?? this.defaultTimeoutMs;
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const headers: Record<string, string> =
        options?.requireAuth === false ? { ...(options?.headers || {}) } : this.authHeaders(options?.headers);

      let bodyStr: string | undefined;
      if (options?.body !== undefined) {
        headers["Content-Type"] = "application/json";
        bodyStr = JSON.stringify(options.body);
      }

      const res = await fetch(`${this.baseUrl}${route}`, {
        method,
        headers,
        body: bodyStr,
        signal: controller.signal,
      });

      if (res.status === 204) {
        return {} as T;
      }

      const text = await res.text();
      if (!res.ok) {
        if (options?.allowNotFound && res.status === 404) {
          return {} as T;
        }
        throw new Error(formatErrorBody(res.status, text));
      }

      if (!text.trim()) return {} as T;
      return JSON.parse(text) as T;
    } finally {
      clearTimeout(timer);
    }
  }

  private async fetchQrDataUrl(accountId: string, operationId: string): Promise<string | null> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10_000);
    try {
      const res = await fetch(
        `${this.baseUrl}/v1/accounts/${enc(accountId)}/account-operations/${enc(operationId)}/qr`,
        {
          method: "GET",
          headers: this.authHeaders({ Accept: "image/png" }),
          signal: controller.signal,
        }
      );
      if (!res.ok) return null;
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length === 0) return null;
      const contentType = (res.headers.get("content-type") || "image/png").split(";")[0].trim();
      const mime = contentType.startsWith("image/") ? contentType : "image/png";
      return `data:${mime};base64,${buf.toString("base64")}`;
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  private async hydrateLoginOperation(
    accountId: string,
    op: Record<string, unknown>
  ): Promise<QrLoginOperation> {
    const operationId = String(op.id ?? op.operationId ?? "");
    const state = String(op.state ?? "pending");
    const result = op.result && typeof op.result === "object"
      ? (op.result as Record<string, unknown>)
      : {};

    const errorObj = op.error && typeof op.error === "object"
      ? (op.error as Record<string, unknown>)
      : null;

    const rawError =
      (typeof result.message === "string" && result.message) ||
      (typeof result.error === "string" && result.error) ||
      (typeof result.errorCode === "string" && result.errorCode) ||
      (typeof result.code === "string" && result.code) ||
      (typeof errorObj?.message === "string" && errorObj.message) ||
      (typeof op.error === "string" && op.error) ||
      null;

    const serviceCode =
      typeof result.serviceCode === "number"
        ? result.serviceCode
        : typeof op.serviceCode === "number"
          ? op.serviceCode
          : null;

    const terminalOrPostScan = new Set([
      "succeeded",
      "completed",
      "failed",
      "expired",
      "cancelled",
      "canceled",
      "awaiting_approval",
      "authenticating",
      "scanned",
      "confirming",
    ]);

    let qrDataUrl: string | null = null;
    if (operationId && !terminalOrPostScan.has(state)) {
      qrDataUrl = await this.fetchQrDataUrl(accountId, operationId);
    }

    return {
      operationId,
      accountId: typeof op.accountId === "string" ? op.accountId : accountId,
      state,
      qrAvailable: Boolean(qrDataUrl || result.qrAvailable),
      qrDataUrl,
      error: rawError,
      serviceCode,
    };
  }

  private runWxJson(
    accountId: string,
    subArgs: string[],
    timeoutMs = 60_000
  ): Promise<Record<string, unknown>> {
    const args = [
      "--server",
      this.baseUrl,
      "--token-stdin",
      "--account",
      accountId,
      "--json",
      ...subArgs,
    ];

    return new Promise((resolve, reject) => {
      const childEnv = this.cwd
        ? {
            ...process.env,
            XDG_CONFIG_HOME: path.join(this.cwd, ".wx-cli-config"),
          }
        : process.env;
      const child = spawn(this.wxBin, args, {
        cwd: this.cwd,
        stdio: ["pipe", "pipe", "pipe"],
        env: childEnv,
      });

      let stdout = "";
      let stderr = "";
      let timedOut = false;
      let killTimer: NodeJS.Timeout | null = null;

      const clearTimers = () => {
        clearTimeout(timer);
        if (killTimer) {
          clearTimeout(killTimer);
          killTimer = null;
        }
      };

      const timer = setTimeout(() => {
        timedOut = true;
        try {
          child.kill("SIGTERM");
        } catch {
          // ignore
        }
        killTimer = setTimeout(() => {
          try {
            child.kill("SIGKILL");
          } catch {
            // ignore
          }
        }, 3000);
      }, timeoutMs);

      child.stdout.on("data", (chunk: Buffer) => {
        stdout += chunk.toString("utf8");
      });
      child.stderr.on("data", (chunk: Buffer) => {
        stderr += chunk.toString("utf8");
      });

      child.on("error", (err) => {
        clearTimers();
        reject(new Error(`Failed to run wx CLI: ${err.message}`));
      });

      child.on("close", (code, signal) => {
        clearTimers();
        if (timedOut) {
          reject(new Error(`wx ${subArgs.slice(0, 2).join(" ")} timed out after ${timeoutMs}ms`));
          return;
        }
        if (code !== 0) {
          const detail = (stderr || stdout).trim().slice(0, 400);
          reject(new Error(`wx exited with code=${code} signal=${signal}: ${detail}`));
          return;
        }
        try {
          resolve(parseJsonLoose(stdout));
        } catch (err) {
          reject(err);
        }
      });

      // Pass token strictly via stdin pipe so it never appears in process arguments.
      child.stdin.on("error", () => {});
      child.stdin.write(`${this.token}\n`);
      child.stdin.end();
    });
  }

  // --- Health & Status ---

  async checkHealth(): Promise<boolean> {
    try {
      const res = await this.requestJson<Record<string, unknown>>("GET", "/health", {
        requireAuth: false,
        timeoutMs: 5_000,
      });
      return res.status === undefined || res.status === "ok";
    } catch {
      return false;
    }
  }

  async getStatus(): Promise<{ version?: string; pid?: number; state?: string }> {
    const res = await this.requestJson<Record<string, unknown>>("GET", "/v1/status", {
      timeoutMs: 10_000,
    });
    const versionObj = res.version && typeof res.version === "object"
      ? (res.version as Record<string, unknown>)
      : null;
    const version =
      typeof res.version === "string"
        ? res.version
        : typeof versionObj?.version === "string"
          ? versionObj.version
          : undefined;
    const pid = typeof res.pid === "number" ? res.pid : undefined;
    const state = typeof res.state === "string" ? res.state : undefined;
    return { version, pid, state };
  }

  // --- Accounts & QR Login ---

  async listAccounts(): Promise<WeChatAccount[]> {
    const res = await this.requestJson<Record<string, unknown> | unknown[]>("GET", "/v1/accounts");
    const items = Array.isArray(res) ? res : Array.isArray(res.items) ? res.items : [];
    return items
      .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object"))
      .map(mapAccount);
  }

  async createAccount(alias?: string): Promise<WeChatAccount> {
    const body: Record<string, unknown> = {};
    if (alias && alias.trim()) {
      body.alias = alias.trim();
    }
    const res = await this.requestJson<Record<string, unknown>>("POST", "/v1/accounts", { body });
    const raw = res.account && typeof res.account === "object"
      ? (res.account as Record<string, unknown>)
      : res;
    return mapAccount(raw);
  }

  async renameAccount(accountId: string, alias: string): Promise<void> {
    const clean = alias.trim();
    if (!clean) return;
    await this.runWxJson(accountId, ["accounts", "alias", accountId, clean], 15_000);
  }

  async connectAccount(accountId: string, waitSeconds = 15): Promise<boolean> {
    try {
      const res = await this.runWxJson(
        accountId,
        ["accounts", "connect", "--wait", String(clamp(waitSeconds, 3, 45))],
        Math.max(10_000, (waitSeconds + 6) * 1000)
      );
      if (res && typeof res === "object") {
        const obj = res as Record<string, unknown>;
        if (obj.state === "succeeded" || obj.authenticated === true) return true;
      }
      const accounts = await this.listAccounts();
      return Boolean(accounts.find((a) => a.id === accountId)?.authenticated);
    } catch {
      try {
        const accounts = await this.listAccounts();
        return Boolean(accounts.find((a) => a.id === accountId)?.authenticated);
      } catch {
        return false;
      }
    }
  }

  private async findActiveLoginOperationId(accountId: string): Promise<string | null> {
    try {
      const res = await this.requestJson<Record<string, unknown>>(
        "GET",
        `/v1/accounts/${enc(accountId)}/events?newest=true&limit=25`,
        { timeoutMs: 8_000 }
      );
      const items = Array.isArray(res.items) ? res.items : [];
      const latestStateByOp = new Map<string, string>();
      const order: string[] = [];
      for (const item of items) {
        if (!item || typeof item !== "object") continue;
        const rec = item as Record<string, unknown>;
        if (rec.kind !== "operation.updated") continue;
        const data = rec.data && typeof rec.data === "object" ? (rec.data as Record<string, unknown>) : null;
        if (!data || data.kind !== "login" || typeof data.id !== "string") continue;
        latestStateByOp.set(data.id, String(data.state ?? ""));
        order.push(data.id);
      }
      const terminal = new Set(["succeeded", "completed", "failed", "expired", "cancelled", "canceled"]);
      for (let i = order.length - 1; i >= 0; i--) {
        const id = order[i];
        const st = latestStateByOp.get(id) || "";
        if (st && !terminal.has(st)) {
          return id;
        }
      }
    } catch {
      // Best-effort lookup only
    }
    return null;
  }

  async startLogin(accountId: string, forceQr = false): Promise<QrLoginOperation> {
    const body = {
      forceQr: Boolean(forceQr),
      allowQr: true,
      strategy: forceQr ? "qr" : "auto",
    };

    let op: Record<string, unknown> | null = null;
    let lastErr: unknown = null;

    for (let retry = 0; retry < 3; retry++) {
      try {
        op = await this.requestJson<Record<string, unknown>>(
          "POST",
          `/v1/accounts/${enc(accountId)}/auth/login`,
          { body }
        );
        break;
      } catch (err) {
        lastErr = err;
        const msg = err instanceof Error ? err.message : String(err);
        const isConflict = msg.includes("409") || msg.includes("operation_in_progress");
        if (!isConflict || retry >= 2) {
          throw err;
        }
        // Cancel any in-flight login / background auto-reconnect attempt occupying the slot
        const activeOpId = await this.findActiveLoginOperationId(accountId);
        if (activeOpId) {
          await this.cancelLogin(accountId, activeOpId).catch(() => {});
        }
        if (forceQr) {
          await this.requestJson(
            "POST",
            `/v1/accounts/${enc(accountId)}/auth/disconnect`,
            { allowNotFound: true, timeoutMs: 8_000 }
          ).catch(() => {});
        }
        await sleep(450 * (retry + 1));
      }
    }

    if (!op) {
      throw lastErr instanceof Error ? lastErr : new Error("发起微信登录失败");
    }

    const opId = String(op.id ?? op.operationId ?? "");
    // Give the daemon up to ~1s to transition from "starting" -> "awaiting_scan" so QR is often ready immediately.
    if (opId && (op.state === "starting" || op.state === "queued" || op.state === "pending")) {
      for (let attempt = 0; attempt < 4; attempt++) {
        await sleep(250);
        try {
          op = await this.requestJson<Record<string, unknown>>(
            "GET",
            `/v1/accounts/${enc(accountId)}/account-operations/${enc(opId)}`
          );
          if (op.state !== "starting" && op.state !== "queued" && op.state !== "pending") {
            break;
          }
        } catch {
          break;
        }
      }
    }

    return this.hydrateLoginOperation(accountId, op);
  }

  async pollLogin(accountId: string, operationId: string): Promise<QrLoginOperation> {
    const op = await this.requestJson<Record<string, unknown>>(
      "GET",
      `/v1/accounts/${enc(accountId)}/account-operations/${enc(operationId)}`
    );
    return this.hydrateLoginOperation(accountId, op);
  }

  async cancelLogin(accountId: string, operationId: string): Promise<void> {
    await this.requestJson(
      "DELETE",
      `/v1/accounts/${enc(accountId)}/account-operations/${enc(operationId)}`,
      { allowNotFound: true }
    );
  }

  async logoutLocal(accountId: string): Promise<void> {
    await this.requestJson("POST", `/v1/accounts/${enc(accountId)}/auth/logout-local`);
  }

  // --- Chats & Messages ---

  async listChats(accountId: string, limit = 50): Promise<WeChatChat[]> {
    const lim = clamp(limit, 1, 200);
    const res = await this.requestJson<Record<string, unknown>>(
      "GET",
      `/v1/accounts/${enc(accountId)}/threads?limit=${lim}`
    );
    const items = Array.isArray(res.items) ? res.items : [];
    return items
      .filter(
        (item): item is Record<string, unknown> =>
          Boolean(
            item &&
              typeof item === "object" &&
              typeof (item as Record<string, unknown>).id === "string" &&
              (item as Record<string, unknown>).tombstone !== true &&
              (item as Record<string, unknown>).deleted !== true &&
              "displayName" in item
          )
      )
      .map(mapChat);
  }

  async listContacts(accountId: string, search?: string): Promise<WeChatContact[]> {
    const q = (search || "").trim().toLowerCase();
    const out: WeChatContact[] = [];
    const seen = new Set<string>();

    const parseItems = (raw: Record<string, unknown> | null, kind: "direct" | "group") => {
      const items = raw && Array.isArray(raw.items) ? raw.items : [];
      for (const entry of items) {
        if (!entry || typeof entry !== "object") continue;
        const rec = entry as Record<string, unknown>;
        const id =
          typeof rec.id === "string"
            ? rec.id.trim()
            : typeof rec.username === "string"
              ? rec.username.trim()
              : "";
        if (!id || seen.has(id)) continue;
        const remark = typeof rec.remark === "string" && rec.remark.trim() ? rec.remark.trim() : null;
        const nickname = typeof rec.nickname === "string" && rec.nickname.trim() ? rec.nickname.trim() : null;
        const alias = typeof rec.alias === "string" && rec.alias.trim() ? rec.alias.trim() : null;
        const displayName =
          (typeof rec.displayName === "string" && rec.displayName.trim()) ||
          remark ||
          nickname ||
          alias ||
          id;

        if (q) {
          const hay = `${displayName} ${nickname || ""} ${remark || ""} ${alias || ""} ${id}`.toLowerCase();
          if (!hay.includes(q)) continue;
        }
        seen.add(id);
        out.push({
          id,
          kind: id.endsWith("@chatroom") ? "group" : kind,
          displayName,
          nickname,
          remark,
          alias,
        });
      }
    };

    const [contactsRes, groupsRes] = await Promise.all([
      this.runWxJson(accountId, ["contacts", "list"], 20_000).catch(() => null),
      this.runWxJson(accountId, ["groups", "list"], 20_000).catch(() => null),
    ]);

    parseItems(contactsRes, "direct");
    parseItems(groupsRes, "group");
    return out;
  }

  async downloadContactAvatar(
    accountId: string,
    contactId: string,
    outputPath: string,
    refresh = false
  ): Promise<{ ok: boolean; filePath?: string; errorReason?: string }> {
    const cleanId = contactId.trim();
    if (!cleanId) {
      return { ok: false, errorReason: "empty_contact_id" };
    }
    const resolvedOut = path.resolve(outputPath);
    fs.mkdirSync(path.dirname(resolvedOut), { recursive: true, mode: 0o700 });
    const tmpPath = `${resolvedOut}.${process.pid}.${Date.now()}.tmp`;

    const cleanupTmp = () => {
      try {
        if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
      } catch {
        // ignore
      }
    };

    const readCachedFromHub = async (): Promise<{ ok: boolean; notCached?: boolean; error?: string }> => {
      cleanupTmp();
      try {
        await this.runWxJson(accountId, ["contacts", "avatar", cleanId, "--output", tmpPath], 15_000);
        if (fs.existsSync(tmpPath) && fs.statSync(tmpPath).size > 0) {
          fs.renameSync(tmpPath, resolvedOut);
          return { ok: true };
        }
        cleanupTmp();
        return { ok: false, error: "empty_avatar_file" };
      } catch (err) {
        cleanupTmp();
        const msg = err instanceof Error ? err.message : String(err);
        const notCached =
          msg.includes("media_not_cached") ||
          msg.includes("404") ||
          msg.toLowerCase().includes("not found");
        return { ok: false, notCached, error: msg };
      }
    };

    if (!refresh) {
      const fast = await readCachedFromHub();
      if (fast.ok) {
        return { ok: true, filePath: resolvedOut };
      }
      if (!fast.notCached) {
        return { ok: false, errorReason: fast.error || "avatar_read_failed" };
      }
    }

    try {
      const refreshRes = await this.runWxJson(
        accountId,
        ["contacts", "avatar", cleanId, "--refresh", "--wait", "20"],
        26_000
      );
      if (refreshRes && typeof refreshRes === "object") {
        const state = String((refreshRes as Record<string, unknown>).state ?? "");
        if (state === "failed" || state === "cancelled" || state === "canceled") {
          return { ok: false, errorReason: `avatar_refresh_${state}` };
        }
      }
    } catch (err) {
      return {
        ok: false,
        errorReason: err instanceof Error ? err.message : String(err),
      };
    }

    const afterRefresh = await readCachedFromHub();
    if (afterRefresh.ok) {
      return { ok: true, filePath: resolvedOut };
    }
    return { ok: false, errorReason: afterRefresh.error || "avatar_unavailable" };
  }

  async setWeChatRemark(accountId: string, threadId: string, remark: string): Promise<void> {
    const id = threadId.trim();
    const clean = remark.trim();
    if (!id || id === "filehelper") return;
    if (id.endsWith("@chatroom")) {
      const args = clean ? ["groups", "remark", id, clean] : ["groups", "remark", "--clear", id];
      await this.runWxJson(accountId, args, 20_000);
      return;
    }
    const args = clean
      ? ["contacts", "set", "--remark", clean, id]
      : ["contacts", "set", "--clear-remark", id];
    await this.runWxJson(accountId, args, 20_000);
  }

  async getChat(accountId: string, threadId: string): Promise<WeChatChat> {
    const res = await this.requestJson<Record<string, unknown>>(
      "GET",
      `/v1/accounts/${enc(accountId)}/threads/${enc(threadId)}`
    );
    return mapChat(res);
  }

  async listMessages(accountId: string, threadId: string, limit = 50): Promise<WeChatMessage[]> {
    const page = await this.listMessagesPage(accountId, threadId, { limit });
    return page.items;
  }

  async listMessagesPage(
    accountId: string,
    threadId: string,
    opts?: { limit?: number; cursor?: string | null; search?: string }
  ): Promise<{ items: WeChatMessage[]; nextCursor: string | null }> {
    const lim = clamp(opts?.limit ?? 50, 1, 200);
    const params = new URLSearchParams();
    params.set("limit", String(lim));
    if (opts?.cursor && opts.cursor.trim()) {
      params.set("cursor", opts.cursor.trim());
    }
    if (opts?.search && opts.search.trim()) {
      params.set("search", opts.search.trim());
    }
    const res = await this.requestJson<Record<string, unknown>>(
      "GET",
      `/v1/accounts/${enc(accountId)}/threads/${enc(threadId)}/messages?${params.toString()}`
    );
    const items = Array.isArray(res.items) ? res.items : [];
    const nextCursor =
      typeof res.nextCursor === "string" && res.nextCursor.trim()
        ? res.nextCursor.trim()
        : typeof res.cursor === "string" && res.cursor.trim()
          ? res.cursor.trim()
          : null;
    // Hub returns newest-first (DESC); reverse first to preserve same-second localId order,
    // then stably sort ascending so callers always receive chronological oldest -> newest order.
    const mapped = items
      .filter(
        (item): item is Record<string, unknown> =>
          Boolean(
            item &&
              typeof item === "object" &&
              typeof (item as Record<string, unknown>).id === "string" &&
              (item as Record<string, unknown>).tombstone !== true &&
              (item as Record<string, unknown>).deleted !== true &&
              "type" in item
          )
      )
      .map(mapMessage)
      .reverse();

    mapped.sort((a, b) => {
      const ta = parseMessageTimestampMs(a.createdAt);
      const tb = parseMessageTimestampMs(b.createdAt);
      if (ta !== tb) return ta - tb;
      const la = extractMessageLocalId(a.id);
      const lb = extractMessageLocalId(b.id);
      if (la !== null && lb !== null && la !== lb) return la - lb;
      return 0;
    });

    return { items: mapped, nextCursor };
  }

  async getMessage(accountId: string, messageId: string): Promise<WeChatMessage> {
    const res = await this.requestJson<Record<string, unknown>>(
      "GET",
      `/v1/accounts/${enc(accountId)}/messages/${enc(messageId)}`
    );
    return mapMessage(res);
  }

  async sendText(
    accountId: string,
    threadId: string,
    text: string,
    idempotencyKey: string,
    quote?: SendQuoteTarget
  ): Promise<{ id?: string; state?: string }> {
    const quoteMsgId = quote?.messageId?.trim();
    const quoteSrvId = quote?.serverId?.trim();
    const quoteSubstr = quote?.quoteText?.trim();
    if (quoteMsgId || quoteSrvId) {
      const args = ["messages", "send", threadId, "--text", text];
      if (quoteMsgId) args.push("--quote-message-id", quoteMsgId);
      if (quoteSrvId) args.push("--quote-server-id", quoteSrvId);
      if (quoteSubstr) args.push("--quote-text", quoteSubstr);
      args.push("--wait", "30", "--idempotency-key", idempotencyKey);
      const res = await this.runWxJson(accountId, args, 45_000);
      return {
        ...(typeof res.id === "string" ? { id: res.id } : {}),
        ...(typeof res.state === "string" ? { state: res.state } : {}),
      };
    }

    const res = await this.requestJson<Record<string, unknown>>(
      "POST",
      `/v1/accounts/${enc(accountId)}/sends`,
      {
        headers: { "Idempotency-Key": idempotencyKey },
        body: { threadId, text },
      }
    );
    return {
      ...(typeof res.id === "string" ? { id: res.id } : {}),
      ...(typeof res.state === "string" ? { state: res.state } : {}),
    };
  }

  async sendImage(
    accountId: string,
    threadId: string,
    filePath: string,
    idempotencyKey: string,
    quote?: SendQuoteTarget
  ): Promise<{ id?: string; state?: string }> {
    const args = ["messages", "send", threadId, "--image", filePath];
    const quoteMsgId = quote?.messageId?.trim();
    const quoteSrvId = quote?.serverId?.trim();
    const quoteSubstr = quote?.quoteText?.trim();
    if (quoteMsgId) args.push("--quote-message-id", quoteMsgId);
    if (quoteSrvId) args.push("--quote-server-id", quoteSrvId);
    if (quoteSubstr) args.push("--quote-text", quoteSubstr);
    args.push("--wait", "120", "--idempotency-key", idempotencyKey);
    const res = await this.runWxJson(accountId, args, 130_000);
    return {
      ...(typeof res.id === "string" ? { id: res.id } : {}),
      ...(typeof res.state === "string" ? { state: res.state } : {}),
    };
  }

  async sendFile(
    accountId: string,
    threadId: string,
    filePath: string,
    idempotencyKey: string
  ): Promise<{ id?: string; state?: string }> {
    const res = await this.runWxJson(
      accountId,
      ["messages", "send", threadId, "--file", filePath, "--wait", "120", "--idempotency-key", idempotencyKey],
      130_000
    );
    return {
      ...(typeof res.id === "string" ? { id: res.id } : {}),
      ...(typeof res.state === "string" ? { state: res.state } : {}),
    };
  }

  async markChatRead(accountId: string, threadId: string): Promise<void> {
    const thread = await this.requestJson<Record<string, unknown>>(
      "GET",
      `/v1/accounts/${enc(accountId)}/threads/${enc(threadId)}`
    );
    const expectedVersion = typeof thread.readStateVersion === "string" ? thread.readStateVersion : null;
    if (!expectedVersion) return;

    await this.requestJson(
      "POST",
      `/v1/accounts/${enc(accountId)}/threads/${enc(threadId)}/read-state`,
      { body: { expectedVersion } }
    );
  }

  async setTyping(
    accountId: string,
    threadId: string,
    active: boolean,
    mode: "typing" | "recording" = "typing"
  ): Promise<TypingIndicatorResult> {
    const cleanId = threadId.trim();
    if (!cleanId || cleanId.endsWith("@chatroom") || cleanId === "filehelper") {
      return {
        threadId: cleanId || threadId,
        active: Boolean(active),
        mode,
        delivered: false,
        status: "unsupported_thread",
      };
    }

    const res = await this.requestJson<Record<string, unknown>>(
      "PUT",
      `/v1/accounts/${enc(accountId)}/threads/${enc(cleanId)}/typing`,
      {
        body: { active: Boolean(active), mode },
        timeoutMs: 8_000,
      }
    );
    return {
      threadId: typeof res.threadId === "string" ? res.threadId : cleanId,
      active: Boolean(res.active ?? active),
      mode: res.mode === "recording" ? "recording" : "typing",
      delivered: Boolean(res.delivered),
      status: typeof res.status === "string" ? res.status : res.delivered ? "sent" : "unknown",
    };
  }

  async pinChat(accountId: string, threadId: string, pinned: boolean): Promise<void> {
    await this.runWxJson(accountId, ["chats", pinned ? "pin" : "unpin", threadId], 20_000);
  }

  async muteChat(accountId: string, threadId: string, muted: boolean): Promise<void> {
    await this.runWxJson(accountId, ["chats", muted ? "mute" : "unmute", threadId], 20_000);
  }

  // --- Media & Voice ---

  async downloadMessageMedia(
    accountId: string,
    threadId: string,
    messageId: string,
    outputPath: string,
    quality = "best",
    itemId?: string
  ): Promise<MediaDownloadResult> {
    const resolvedOut = path.resolve(outputPath);
    fs.mkdirSync(path.dirname(resolvedOut), { recursive: true, mode: 0o700 });
    if (fs.existsSync(resolvedOut)) {
      fs.unlinkSync(resolvedOut);
    }

    try {
      const cleanItemId = typeof itemId === "string" ? itemId.trim() : "";
      const args = [
        "messages",
        "media",
        threadId,
        messageId,
        ...(cleanItemId ? ["--item", cleanItemId] : []),
        "--quality",
        quality,
        "--wait",
        "60",
        "--output",
        resolvedOut,
      ];
      const res = await this.runWxJson(accountId, args, 90_000);

      const filename =
        typeof res.filename === "string" && res.filename.trim() ? res.filename.trim() : null;

      if (!fs.existsSync(resolvedOut)) {
        return {
          filePath: "",
          assetId: typeof res.id === "string" ? res.id : typeof res.assetId === "string" ? res.assetId : null,
          filename,
          contentType: typeof res.contentType === "string" ? res.contentType : null,
          byteLength: null,
          errorReason: typeof res.state === "string" ? `download_state_${res.state}` : "output_missing",
        };
      }

      const stat = fs.statSync(resolvedOut);
      return {
        filePath: resolvedOut,
        assetId: typeof res.id === "string" ? res.id : typeof res.assetId === "string" ? res.assetId : null,
        filename,
        contentType: typeof res.contentType === "string" ? res.contentType : null,
        byteLength: typeof res.byteLength === "number" ? res.byteLength : stat.size,
        errorReason: null,
      };
    } catch (err) {
      try {
        if (fs.existsSync(resolvedOut)) fs.unlinkSync(resolvedOut);
      } catch {
        // Ignore cleanup failure.
      }
      const msg = err instanceof Error ? err.message : String(err);
      const reason = msg.includes("sticker_source_dns_not_public")
        ? "sticker_source_dns_not_public"
        : msg.slice(0, 200);
      return {
        filePath: "",
        assetId: null,
        filename: null,
        contentType: null,
        byteLength: null,
        errorReason: reason,
      };
    }
  }

  async inspectMessageMedia(
    accountId: string,
    threadId: string,
    messageId: string
  ): Promise<MediaInspectResult> {
    try {
      const res = await this.runWxJson(
        accountId,
        ["messages", "media", threadId, messageId, "--quality", "best", "--wait", "5"],
        15_000
      );
      const filename =
        typeof res.filename === "string" && res.filename.trim() ? res.filename.trim() : null;
      const byteLength =
        typeof res.byteLength === "number"
          ? res.byteLength
          : typeof res.advertisedByteLength === "number"
            ? res.advertisedByteLength
            : null;
      return {
        ok: true,
        assetId: typeof res.id === "string" ? res.id : typeof res.assetId === "string" ? res.assetId : null,
        filename,
        kind: typeof res.kind === "string" ? res.kind : null,
        contentType: typeof res.contentType === "string" ? res.contentType : null,
        byteLength,
        state: typeof res.state === "string" ? res.state : null,
        errorReason: null,
      };
    } catch (err) {
      return {
        ok: false,
        assetId: null,
        filename: null,
        kind: null,
        contentType: null,
        byteLength: null,
        state: null,
        errorReason: (err instanceof Error ? err.message : String(err)).slice(0, 200),
      };
    }
  }

  async transcribeVoice(accountId: string, messageId: string): Promise<string | null> {
    try {
      const res = await this.requestJson<Record<string, unknown>>(
        "POST",
        `/v1/accounts/${enc(accountId)}/messages/${enc(messageId)}/transcript`,
        { timeoutMs: 25_000 }
      );
      if (res.status === "failed") return null;
      const text =
        (typeof res.text === "string" ? res.text : "") ||
        (typeof res.transcript === "string" ? res.transcript : "");
      return text.trim() || null;
    } catch {
      return null;
    }
  }

  // --- Moments ---

  async listMoments(accountId: string, limit = 20, author?: string): Promise<WeChatMoment[]> {
    const params = new URLSearchParams();
    params.set("limit", String(clamp(limit, 1, 100)));
    if (author && author.trim()) {
      params.set("author", author.trim());
    }
    const pathUrl = `/v1/accounts/${enc(accountId)}/moments?${params.toString()}`;
    let lastErr: unknown = null;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const res = await this.requestJson<Record<string, unknown>>("GET", pathUrl);
        const items = Array.isArray(res.items) ? res.items : [];
        return items
          .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object"))
          .map(mapMoment);
      } catch (err) {
        lastErr = err;
        const msg = err instanceof Error ? err.message : String(err);
        const isTransient = /(HTTP\s*50[234]|moments_request_failed|ECONNRESET|ETIMEDOUT)/i.test(msg);
        if (!isTransient || attempt === 2) {
          throw err;
        }
        await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
      }
    }
    throw lastErr;
  }

  async downloadMomentMedia(
    accountId: string,
    postId: string,
    index: number,
    outputPath: string,
    thumb = false
  ): Promise<string | null> {
    const resolvedOut = path.resolve(outputPath);
    fs.mkdirSync(path.dirname(resolvedOut), { recursive: true, mode: 0o700 });
    if (fs.existsSync(resolvedOut)) {
      fs.unlinkSync(resolvedOut);
    }

    const args = ["moments", "media", postId, String(index), "--output", resolvedOut];
    if (thumb) args.push("--thumb");

    try {
      await this.runWxJson(accountId, args, 60_000);
      if (fs.existsSync(resolvedOut) && fs.statSync(resolvedOut).size > 0) {
        return resolvedOut;
      }
      return null;
    } catch {
      try {
        if (fs.existsSync(resolvedOut)) fs.unlinkSync(resolvedOut);
      } catch {
        // Ignore cleanup failure.
      }
      return null;
    }
  }

  async likeMoment(accountId: string, postId: string): Promise<void> {
    await this.requestJson(
      "PUT",
      `/v1/accounts/${enc(accountId)}/moments/${enc(postId)}/like`
    );
  }

  async commentMoment(
    accountId: string,
    postId: string,
    text: string,
    idempotencyKey: string,
    replyToCommentId?: string
  ): Promise<{ id?: string }> {
    const args = ["moments", "comment", postId, text];
    if (replyToCommentId && replyToCommentId.trim()) {
      args.push("--reply-to", replyToCommentId.trim());
    }
    args.push("--idempotency-key", idempotencyKey);
    const res = await this.runWxJson(accountId, args, 45_000);
    const result = res.result && typeof res.result === "object"
      ? (res.result as Record<string, unknown>)
      : null;
    const id =
      (typeof res.id === "string" && res.id) ||
      (typeof res.commentId === "string" && res.commentId) ||
      (typeof result?.commentId === "string" && result.commentId) ||
      undefined;
    return id ? { id } : {};
  }

  // --- Stickers ---

  async listSavedStickers(accountId: string): Promise<SavedStickerItem[]> {
    const res = await this.requestJson<Record<string, unknown>>(
      "GET",
      `/v1/accounts/${enc(accountId)}/custom-stickers`
    );
    const items = Array.isArray(res.items) ? res.items : [];
    return items
      .filter(
        (item): item is Record<string, unknown> =>
          Boolean(item && typeof item === "object" && typeof (item as Record<string, unknown>).id === "string")
      )
      .map((item) => ({
        id: String(item.id),
        caption: typeof item.caption === "string" ? item.caption : null,
      }));
  }

  async addStickerFromMessage(
    accountId: string,
    messageId: string,
    assetId: string,
    idempotencyKey: string
  ): Promise<string | null> {
    const res = await this.runWxJson(
      accountId,
      ["stickers", "add", "--message", messageId, "--asset", assetId, "--idempotency-key", idempotencyKey],
      60_000
    );
    return extractStickerId(res);
  }

  async addStickerFromFile(
    accountId: string,
    filePath: string,
    idempotencyKey: string
  ): Promise<string | null> {
    const prep = await this.runWxJson(accountId, ["stickers", "prepare", filePath, "--fit"], 60_000);
    const prepId =
      (typeof prep.id === "string" && prep.id) ||
      (typeof prep.preparationId === "string" && prep.preparationId) ||
      null;
    if (!prepId) return null;

    const addRes = await this.runWxJson(
      accountId,
      ["stickers", "add", "--prepared", prepId, "--idempotency-key", idempotencyKey],
      60_000
    );
    return extractStickerId(addRes);
  }

  async previewSavedSticker(
    accountId: string,
    stickerId: string,
    outputPng: string
  ): Promise<boolean> {
    const resolvedOut = path.resolve(outputPng);
    fs.mkdirSync(path.dirname(resolvedOut), { recursive: true, mode: 0o700 });
    if (fs.existsSync(resolvedOut)) {
      fs.unlinkSync(resolvedOut);
    }

    try {
      await this.runWxJson(accountId, ["stickers", "preview", stickerId, "--output", resolvedOut], 45_000);
      return fs.existsSync(resolvedOut) && fs.statSync(resolvedOut).size > 0;
    } catch {
      try {
        if (fs.existsSync(resolvedOut)) fs.unlinkSync(resolvedOut);
      } catch {
        // Ignore cleanup failure.
      }
      return false;
    }
  }

  async removeSavedSticker(
    accountId: string,
    stickerId: string,
    idempotencyKey: string
  ): Promise<void> {
    await this.runWxJson(
      accountId,
      ["stickers", "remove", stickerId, "--wait", "30", "--idempotency-key", idempotencyKey],
      45_000
    );
  }

  async sendSticker(
    accountId: string,
    threadId: string,
    stickerId: string,
    idempotencyKey: string
  ): Promise<{ id?: string; state?: string }> {
    const res = await this.runWxJson(
      accountId,
      ["stickers", "send", stickerId, "--to", threadId, "--wait", "60", "--idempotency-key", idempotencyKey],
      70_000
    );
    return {
      ...(typeof res.id === "string" ? { id: res.id } : {}),
      ...(typeof res.state === "string" ? { state: res.state } : {}),
    };
  }

  // --- Real-time SSE Event Stream ---

  async subscribeEvents(
    accountId: string,
    opts: { afterCursor?: string | null; newest?: boolean; signal?: AbortSignal },
    onEvent: (evt: WeChatSseEvent) => void
  ): Promise<void> {
    const params = new URLSearchParams();
    if (opts.afterCursor && opts.afterCursor.trim()) {
      params.set("after", opts.afterCursor.trim());
    } else if (opts.newest !== false) {
      params.set("newest", "true");
    }

    const query = params.toString();
    const url = `${this.baseUrl}/v1/accounts/${enc(accountId)}/events/stream${query ? `?${query}` : ""}`;

    const streamController = new AbortController();
    const onParentAbort = () => streamController.abort();
    if (opts.signal) {
      if (opts.signal.aborted) {
        streamController.abort();
      } else {
        opts.signal.addEventListener("abort", onParentAbort, { once: true });
      }
    }

    let res: Response;
    try {
      res = await fetch(url, {
        method: "GET",
        headers: this.authHeaders({
          Accept: "text/event-stream",
          "Cache-Control": "no-cache",
        }),
        signal: streamController.signal,
      });
    } catch (err) {
      if (opts.signal) {
        opts.signal.removeEventListener("abort", onParentAbort);
      }
      if (opts.signal?.aborted) return;
      throw err;
    }

    if (!res.ok) {
      if (opts.signal) {
        opts.signal.removeEventListener("abort", onParentAbort);
      }
      const errText = await res.text().catch(() => "");
      throw new Error(formatErrorBody(res.status, errText));
    }

    if (!res.body) {
      if (opts.signal) {
        opts.signal.removeEventListener("abort", onParentAbort);
      }
      throw new Error("SSE stream response did not contain a readable body");
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder("utf-8");

    let buffer = "";
    let eventId = "";
    let eventName = "";
    let dataLines: string[] = [];

    const flushEvent = () => {
      if (dataLines.length === 0) {
        eventId = "";
        eventName = "";
        return;
      }
      const payload = dataLines.join("\n").trim();
      const capturedId = eventId;
      const capturedName = eventName;
      eventId = "";
      eventName = "";
      dataLines = [];

      if (!payload) return;
      try {
        const parsed = JSON.parse(payload) as Record<string, unknown>;
        const evt: WeChatSseEvent = {
          accountId,
          cursor: typeof parsed.cursor === "string" ? parsed.cursor : capturedId || undefined,
          createdAt: typeof parsed.createdAt === "string" ? parsed.createdAt : undefined,
          kind: typeof parsed.kind === "string" ? parsed.kind : capturedName || "unknown",
          data:
            parsed.data && typeof parsed.data === "object"
              ? (parsed.data as Record<string, unknown>)
              : undefined,
        };
        onEvent(evt);
      } catch {
        // Ignore malformed SSE JSON frames.
      }
    };

    const SSE_READ_IDLE_TIMEOUT_MS = 5 * 60_000;
    const readWithIdleWatchdog = async () => {
      let idleTimer: NodeJS.Timeout | null = null;
      try {
        return await Promise.race([
          reader.read(),
          new Promise<never>((_, reject) => {
            idleTimer = setTimeout(() => {
              streamController.abort();
              reject(new Error("SSE stream idle timeout (half-open connection watchdog)"));
            }, SSE_READ_IDLE_TIMEOUT_MS);
            idleTimer.unref?.();
          }),
        ]);
      } finally {
        if (idleTimer) clearTimeout(idleTimer);
      }
    };

    try {
      while (true) {
        const { value, done } = await readWithIdleWatchdog();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        let newlineIdx = buffer.indexOf("\n");
        while (newlineIdx !== -1) {
          let line = buffer.slice(0, newlineIdx);
          buffer = buffer.slice(newlineIdx + 1);
          if (line.endsWith("\r")) {
            line = line.slice(0, -1);
          }

          if (line === "") {
            flushEvent();
          } else if (line.startsWith(":")) {
            // SSE comment / keepalive frame.
          } else {
            const colonIdx = line.indexOf(":");
            const field = colonIdx === -1 ? line : line.slice(0, colonIdx);
            let fieldVal = colonIdx === -1 ? "" : line.slice(colonIdx + 1);
            if (fieldVal.startsWith(" ")) {
              fieldVal = fieldVal.slice(1);
            }

            if (field === "data") {
              dataLines.push(fieldVal);
            } else if (field === "id") {
              eventId = fieldVal;
            } else if (field === "event") {
              eventName = fieldVal;
            }
          }

          newlineIdx = buffer.indexOf("\n");
        }
      }

      // Flush any trailing decoded text before EOF.
      const tail = decoder.decode();
      if (tail) buffer += tail;
      if (buffer.trim()) {
        const line = buffer.replace(/\r$/, "");
        if (line.startsWith("data:")) {
          const val = line.slice(5);
          dataLines.push(val.startsWith(" ") ? val.slice(1) : val);
        }
      }
      flushEvent();
    } catch (err) {
      if (opts.signal?.aborted) return;
      throw err;
    } finally {
      if (opts.signal) {
        opts.signal.removeEventListener("abort", onParentAbort);
      }
      streamController.abort();
      try {
        reader.releaseLock();
      } catch {
        // ignore
      }
    }
  }
}
