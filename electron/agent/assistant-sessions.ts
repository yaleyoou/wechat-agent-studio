import { randomUUID } from "node:crypto";
import fsp from "node:fs/promises";
import path from "node:path";
import {
  ASSISTANT_THREAD_ID,
  type AssistantMessage,
  type AssistantTopicSession,
} from "../../shared/types.js";
import { loadJsonFile, safeId, saveJsonAtomic } from "./memory-manager.js";

export const HOME_ASSISTANT_SESSION_ID = "home";
const MAX_MESSAGES_PER_SESSION = 200;
const MAX_TOPIC_SESSIONS = 40;

interface StoredTopicMeta {
  id: string;
  title: string;
  pinned?: boolean;
  createdAt: number;
  updatedAt: number;
}

export function isAssistantThreadId(threadId: string): boolean {
  return threadId === ASSISTANT_THREAD_ID || threadId.startsWith(`${ASSISTANT_THREAD_ID}:`);
}

export function threadIdForAssistantSession(sessionId?: string): string {
  const clean = (sessionId || "").trim();
  if (!clean || clean === HOME_ASSISTANT_SESSION_ID || clean === ASSISTANT_THREAD_ID) {
    return ASSISTANT_THREAD_ID;
  }
  if (clean.startsWith(`${ASSISTANT_THREAD_ID}:`)) {
    return clean;
  }
  return `${ASSISTANT_THREAD_ID}:${safeId(clean)}`;
}

export function sessionIdFromAssistantThreadId(threadId: string): string {
  if (threadId === ASSISTANT_THREAD_ID) return HOME_ASSISTANT_SESSION_ID;
  if (threadId.startsWith(`${ASSISTANT_THREAD_ID}:`)) {
    return threadId.slice(ASSISTANT_THREAD_ID.length + 1) || HOME_ASSISTANT_SESSION_ID;
  }
  return HOME_ASSISTANT_SESSION_ID;
}

export class AssistantSessionStore {
  private readonly homeHistoryFile: string;
  private readonly sessionsMetaFile: string;
  private readonly topicsDir: string;
  private topics: StoredTopicMeta[] = [];
  private readonly messageCache = new Map<string, AssistantMessage[]>();
  private readonly onChanged?: (payload: {
    sessions: AssistantTopicSession[];
    homeMessages: AssistantMessage[];
  }) => void;

  constructor(opts: {
    stateDir: string;
    onChanged?: (payload: {
      sessions: AssistantTopicSession[];
      homeMessages: AssistantMessage[];
    }) => void;
  }) {
    this.homeHistoryFile = path.join(opts.stateDir, "assistant-history.json");
    this.sessionsMetaFile = path.join(opts.stateDir, "assistant-sessions.json");
    this.topicsDir = path.join(opts.stateDir, "assistant-topics");
    this.onChanged = opts.onChanged;
    this.reload();
  }

  private normalizeMessages(raw: unknown): AssistantMessage[] {
    if (!Array.isArray(raw)) return [];
    return raw
      .filter((m): m is AssistantMessage =>
        Boolean(m && typeof m === "object" && typeof (m as AssistantMessage).id === "string")
      )
      .slice(-MAX_MESSAGES_PER_SESSION);
  }

  reload(): void {
    const homeRaw = loadJsonFile<unknown>(this.homeHistoryFile, []);
    this.messageCache.set(HOME_ASSISTANT_SESSION_ID, this.normalizeMessages(homeRaw));

    const metaRaw = loadJsonFile<unknown>(this.sessionsMetaFile, []);
    this.topics = Array.isArray(metaRaw)
      ? metaRaw
          .filter(
            (t): t is StoredTopicMeta =>
              Boolean(
                t &&
                  typeof t === "object" &&
                  typeof (t as StoredTopicMeta).id === "string" &&
                  (t as StoredTopicMeta).id !== HOME_ASSISTANT_SESSION_ID
              )
          )
          .slice(0, MAX_TOPIC_SESSIONS)
      : [];
  }

  private fileForSession(sessionId: string): string {
    if (sessionId === HOME_ASSISTANT_SESSION_ID) return this.homeHistoryFile;
    return path.join(this.topicsDir, `${safeId(sessionId)}.json`);
  }

  private loadMessagesInternal(sessionId: string): AssistantMessage[] {
    const cached = this.messageCache.get(sessionId);
    if (cached) return cached;
    const raw = loadJsonFile<unknown>(this.fileForSession(sessionId), []);
    const list = this.normalizeMessages(raw);
    this.messageCache.set(sessionId, list);
    return list;
  }

  resolveSession(sessionId?: string): {
    id: string;
    threadId: string;
    isHome: boolean;
    title: string;
  } {
    const raw = (sessionId || "").trim();
    if (!raw || raw === HOME_ASSISTANT_SESSION_ID || raw === ASSISTANT_THREAD_ID) {
      return {
        id: HOME_ASSISTANT_SESSION_ID,
        threadId: ASSISTANT_THREAD_ID,
        isHome: true,
        title: "总台对话",
      };
    }
    const normalizedId = raw.startsWith(`${ASSISTANT_THREAD_ID}:`)
      ? raw.slice(ASSISTANT_THREAD_ID.length + 1)
      : raw;
    const found = this.topics.find((t) => t.id === normalizedId);
    if (!found) {
      return {
        id: HOME_ASSISTANT_SESSION_ID,
        threadId: ASSISTANT_THREAD_ID,
        isHome: true,
        title: "总台对话",
      };
    }
    return {
      id: found.id,
      threadId: threadIdForAssistantSession(found.id),
      isHome: false,
      title: found.title,
    };
  }

  listSessions(): AssistantTopicSession[] {
    const homeMsgs = this.loadMessagesInternal(HOME_ASSISTANT_SESSION_ID);
    const homeLast = homeMsgs[homeMsgs.length - 1];
    const homeItem: AssistantTopicSession = {
      id: HOME_ASSISTANT_SESSION_ID,
      threadId: ASSISTANT_THREAD_ID,
      title: "总台对话",
      isHome: true,
      pinned: true,
      messageCount: homeMsgs.length,
      ...(homeLast?.text ? { lastPreview: homeLast.text.replace(/\s+/g, " ").slice(0, 60) } : {}),
      createdAt: homeMsgs[0]?.ts ?? 0,
      updatedAt: homeLast?.ts ?? 0,
    };

    const extras: AssistantTopicSession[] = this.topics
      .map((meta) => {
        const msgs = this.loadMessagesInternal(meta.id);
        const last = msgs[msgs.length - 1];
        return {
          id: meta.id,
          threadId: threadIdForAssistantSession(meta.id),
          title: meta.title,
          isHome: false,
          pinned: Boolean(meta.pinned),
          messageCount: msgs.length,
          ...(last?.text ? { lastPreview: last.text.replace(/\s+/g, " ").slice(0, 60) } : {}),
          createdAt: meta.createdAt,
          updatedAt: Math.max(meta.updatedAt, last?.ts ?? 0),
        };
      })
      .sort((a, b) => {
        if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
        return b.updatedAt - a.updatedAt;
      });

    return [homeItem, ...extras];
  }

  listMessages(sessionId?: string): AssistantMessage[] {
    const resolved = this.resolveSession(sessionId);
    return [...this.loadMessagesInternal(resolved.id)];
  }

  private notify(): void {
    this.onChanged?.({
      sessions: this.listSessions(),
      homeMessages: [...this.loadMessagesInternal(HOME_ASSISTANT_SESSION_ID)],
    });
  }

  private persistMeta(): void {
    saveJsonAtomic(this.sessionsMetaFile, this.topics).catch(() => {});
  }

  appendMessage(
    sessionId: string | undefined,
    partial: Omit<AssistantMessage, "id" | "ts"> & { id?: string; ts?: number }
  ): { sessionId: string; threadId: string; message: AssistantMessage } {
    const resolved = this.resolveSession(sessionId);
    const list = this.loadMessagesInternal(resolved.id);
    const msg: AssistantMessage = {
      id: partial.id || `asst-${Date.now()}-${randomUUID().slice(0, 6)}`,
      role: partial.role,
      text: partial.text,
      ts: partial.ts ?? Date.now(),
      ...(partial.harness ? { harness: partial.harness } : {}),
      ...(partial.model ? { model: partial.model } : {}),
      ...(partial.attachments?.length ? { attachments: partial.attachments } : {}),
      ...(partial.actions?.length ? { actions: partial.actions } : {}),
      ...(partial.thinkingTrace ? { thinkingTrace: partial.thinkingTrace } : {}),
      ...(partial.source ? { source: partial.source } : {}),
    };
    const next = [...list, msg].slice(-MAX_MESSAGES_PER_SESSION);
    this.messageCache.set(resolved.id, next);

    if (!resolved.isHome) {
      const meta = this.topics.find((t) => t.id === resolved.id);
      if (meta) {
        meta.updatedAt = msg.ts;
        // Auto-title untitled topic from the first user prompt
        if (
          partial.role === "user" &&
          /^新专题(?:\s*\d+)?$/.test(meta.title) &&
          partial.text.trim()
        ) {
          meta.title = partial.text.trim().replace(/\s+/g, " ").slice(0, 24);
        }
        this.persistMeta();
      }
    }

    saveJsonAtomic(this.fileForSession(resolved.id), next).catch(() => {});
    this.notify();
    return { sessionId: resolved.id, threadId: resolved.threadId, message: msg };
  }

  createSession(title?: string): AssistantTopicSession {
    const now = Date.now();
    const id = `topic-${randomUUID().slice(0, 8)}`;
    const cleanTitle =
      (title || "").trim().slice(0, 40) || `新专题 ${this.topics.length + 1}`;
    const meta: StoredTopicMeta = {
      id,
      title: cleanTitle,
      createdAt: now,
      updatedAt: now,
    };
    this.topics.unshift(meta);
    if (this.topics.length > MAX_TOPIC_SESSIONS) {
      const dropped = this.topics.splice(MAX_TOPIC_SESSIONS);
      for (const d of dropped) {
        this.messageCache.delete(d.id);
        fsp.unlink(this.fileForSession(d.id)).catch(() => {});
      }
    }
    this.messageCache.set(id, []);
    this.persistMeta();
    saveJsonAtomic(this.fileForSession(id), []).catch(() => {});
    this.notify();
    return {
      id,
      threadId: threadIdForAssistantSession(id),
      title: cleanTitle,
      isHome: false,
      pinned: false,
      messageCount: 0,
      createdAt: now,
      updatedAt: now,
    };
  }

  renameSession(sessionId: string, title: string): AssistantTopicSession | null {
    const cleanTitle = (title || "").trim().slice(0, 40);
    if (!cleanTitle) return null;
    const meta = this.topics.find((t) => t.id === sessionId);
    if (!meta) return null;
    meta.title = cleanTitle;
    meta.updatedAt = Date.now();
    this.persistMeta();
    this.notify();
    return this.listSessions().find((s) => s.id === sessionId) || null;
  }

  async deleteSession(sessionId: string): Promise<{ ok: boolean; threadId?: string }> {
    if (!sessionId || sessionId === HOME_ASSISTANT_SESSION_ID) {
      return { ok: false };
    }
    const idx = this.topics.findIndex((t) => t.id === sessionId);
    if (idx < 0) return { ok: false };
    this.topics.splice(idx, 1);
    this.messageCache.delete(sessionId);
    this.persistMeta();
    await fsp.unlink(this.fileForSession(sessionId)).catch(() => {});
    this.notify();
    return { ok: true, threadId: threadIdForAssistantSession(sessionId) };
  }

  async clearSession(sessionId?: string): Promise<string> {
    const resolved = this.resolveSession(sessionId);
    this.messageCache.set(resolved.id, []);
    await saveJsonAtomic(this.fileForSession(resolved.id), []).catch(() => {});
    this.notify();
    return resolved.threadId;
  }

  forkSession(
    fromSessionId: string,
    upToMessageId: string,
    title?: string
  ): {
    ok: boolean;
    session?: AssistantTopicSession;
    messages?: AssistantMessage[];
    error?: string;
  } {
    const source = this.resolveSession(fromSessionId);
    const sourceMsgs = this.loadMessagesInternal(source.id);
    const cutIdx = sourceMsgs.findIndex((m) => m.id === upToMessageId);
    if (cutIdx < 0) {
      return { ok: false, error: "未找到要分叉的目标消息" };
    }

    const copied = sourceMsgs.slice(0, cutIdx + 1).map((m, idx) => ({
      ...m,
      id: `asst-fork-${Date.now().toString(36)}-${idx}-${randomUUID().slice(0, 4)}`,
      ...(m.attachments ? { attachments: m.attachments.map((a) => ({ ...a })) } : {}),
      ...(m.actions ? { actions: m.actions.map((a) => ({ ...a })) } : {}),
    }));

    const anchorText =
      sourceMsgs[cutIdx]?.text?.replace(/\s+/g, " ").trim().slice(0, 18) || source.title;
    const forkTitle =
      (title || "").trim().slice(0, 40) || `分支 · ${anchorText}`;

    const created = this.createSession(forkTitle);
    this.messageCache.set(created.id, copied);
    const meta = this.topics.find((t) => t.id === created.id);
    if (meta) {
      meta.updatedAt = Date.now();
      this.persistMeta();
    }
    saveJsonAtomic(this.fileForSession(created.id), copied).catch(() => {});
    this.notify();
    const updatedSession = this.listSessions().find((s) => s.id === created.id) || created;
    return { ok: true, session: updatedSession, messages: [...copied] };
  }

  async rewindMessage(
    sessionId: string,
    messageId: string
  ): Promise<{
    ok: boolean;
    rewoundText?: string;
    messages?: AssistantMessage[];
    threadId?: string;
    error?: string;
  }> {
    const resolved = this.resolveSession(sessionId);
    const msgs = this.loadMessagesInternal(resolved.id);
    const idx = msgs.findIndex((m) => m.id === messageId);
    if (idx < 0) {
      return { ok: false, error: "未找到要回退的消息" };
    }
    const target = msgs[idx];
    if (target.role !== "user") {
      return { ok: false, error: "仅支持回退到用户提问消息" };
    }
    const remaining = msgs.slice(0, idx);
    this.messageCache.set(resolved.id, remaining);
    await saveJsonAtomic(this.fileForSession(resolved.id), remaining).catch(() => {});
    this.notify();
    return {
      ok: true,
      rewoundText: target.text,
      messages: [...remaining],
      threadId: resolved.threadId,
    };
  }

  /**
   * Formats recent prior messages for a fresh CLI session (e.g. immediately after `/fork`,
   * `rewind`, or a session reset) so the assistant seamlessly inherits the branch context.
   */
  buildCarryOverContext(sessionId: string, excludeMessageId?: string, maxMessages = 14): string {
    const resolved = this.resolveSession(sessionId);
    const msgs = this.loadMessagesInternal(resolved.id).filter(
      (m) => m.id !== excludeMessageId && m.role !== "system"
    );
    if (!msgs.length) return "";
    const recent = msgs.slice(-maxMessages);
    const lines = recent.map((m) => {
      const who = m.role === "user" ? "主人" : "助手";
      const snippet = m.text.trim().slice(0, 600);
      return `[${who}] ${snippet}`;
    });
    return [
      "## 本专题前情对话（延续上下文参考）",
      lines.join("\n\n"),
    ].join("\n");
  }
}
