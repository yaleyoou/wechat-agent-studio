import type {
  HubConfig,
  HubStatus,
  QrLoginOperation,
  SendQuoteTarget,
  WeChatAccount,
  WeChatChat,
  WeChatContact,
  WeChatMessage,
  WeChatMoment,
} from "../../shared/types.js";

export interface WeChatSseEvent {
  accountId?: string;
  cursor?: string;
  createdAt?: string;
  kind: string;
  data?: Record<string, unknown>;
}

export interface MediaDownloadResult {
  filePath: string;
  assetId: string | null;
  filename?: string | null;
  contentType: string | null;
  byteLength: number | null;
  errorReason?: string | null;
}

export interface MediaInspectResult {
  ok: boolean;
  assetId: string | null;
  filename: string | null;
  kind: string | null;
  contentType: string | null;
  byteLength: number | null;
  state: string | null;
  errorReason?: string | null;
}

export interface SavedStickerItem {
  id: string;
  caption?: string | null;
}

export interface TypingIndicatorResult {
  threadId: string;
  active: boolean;
  mode: "typing" | "recording";
  delivered: boolean;
  status: string;
}

export interface IWeChatClient {
  checkHealth(): Promise<boolean>;
  getStatus(): Promise<{ version?: string; pid?: number; state?: string }>;
  listAccounts(): Promise<WeChatAccount[]>;
  createAccount(alias?: string): Promise<WeChatAccount>;
  renameAccount(accountId: string, alias: string): Promise<void>;
  connectAccount(accountId: string, waitSeconds?: number): Promise<boolean>;
  startLogin(accountId: string, forceQr?: boolean): Promise<QrLoginOperation>;
  pollLogin(accountId: string, operationId: string): Promise<QrLoginOperation>;
  cancelLogin(accountId: string, operationId: string): Promise<void>;
  logoutLocal(accountId: string): Promise<void>;
  listChats(accountId: string, limit?: number): Promise<WeChatChat[]>;
  listContacts(accountId: string, search?: string): Promise<WeChatContact[]>;
  downloadContactAvatar(
    accountId: string,
    contactId: string,
    outputPath: string,
    refresh?: boolean
  ): Promise<{ ok: boolean; filePath?: string; errorReason?: string }>;
  setWeChatRemark(accountId: string, threadId: string, remark: string): Promise<void>;
  getChat(accountId: string, threadId: string): Promise<WeChatChat>;
  listMessages(accountId: string, threadId: string, limit?: number): Promise<WeChatMessage[]>;
  listMessagesPage(
    accountId: string,
    threadId: string,
    opts?: { limit?: number; cursor?: string | null; search?: string }
  ): Promise<{ items: WeChatMessage[]; nextCursor: string | null }>;
  getMessage(accountId: string, messageId: string): Promise<WeChatMessage>;
  sendText(
    accountId: string,
    threadId: string,
    text: string,
    idempotencyKey: string,
    quote?: SendQuoteTarget
  ): Promise<{ id?: string; state?: string }>;
  sendImage(
    accountId: string,
    threadId: string,
    filePath: string,
    idempotencyKey: string,
    quote?: SendQuoteTarget
  ): Promise<{ id?: string; state?: string }>;
  sendFile(accountId: string, threadId: string, filePath: string, idempotencyKey: string): Promise<{ id?: string; state?: string }>;
  markChatRead(accountId: string, threadId: string): Promise<void>;
  setTyping?(
    accountId: string,
    threadId: string,
    active: boolean,
    mode?: "typing" | "recording"
  ): Promise<TypingIndicatorResult>;
  pinChat(accountId: string, threadId: string, pinned: boolean): Promise<void>;
  muteChat(accountId: string, threadId: string, muted: boolean): Promise<void>;
  downloadMessageMedia(
    accountId: string,
    threadId: string,
    messageId: string,
    outputPath: string,
    quality?: string,
    itemId?: string
  ): Promise<MediaDownloadResult>;
  inspectMessageMedia(
    accountId: string,
    threadId: string,
    messageId: string
  ): Promise<MediaInspectResult>;
  transcribeVoice(accountId: string, messageId: string): Promise<string | null>;
  listMoments(accountId: string, limit?: number, author?: string): Promise<WeChatMoment[]>;
  downloadMomentMedia(accountId: string, postId: string, index: number, outputPath: string, thumb?: boolean): Promise<string | null>;
  likeMoment(accountId: string, postId: string): Promise<void>;
  commentMoment(
    accountId: string,
    postId: string,
    text: string,
    idempotencyKey: string,
    replyToCommentId?: string
  ): Promise<{ id?: string }>;
  listSavedStickers(accountId: string): Promise<SavedStickerItem[]>;
  addStickerFromMessage(accountId: string, messageId: string, assetId: string, idempotencyKey: string): Promise<string | null>;
  addStickerFromFile(accountId: string, filePath: string, idempotencyKey: string): Promise<string | null>;
  previewSavedSticker(accountId: string, stickerId: string, outputPng: string): Promise<boolean>;
  removeSavedSticker(accountId: string, stickerId: string, idempotencyKey: string): Promise<void>;
  sendSticker(accountId: string, threadId: string, stickerId: string, idempotencyKey: string): Promise<{ id?: string; state?: string }>;
  subscribeEvents(
    accountId: string,
    opts: { afterCursor?: string | null; newest?: boolean; signal?: AbortSignal },
    onEvent: (evt: WeChatSseEvent) => void
  ): Promise<void>;
}

export interface IHubManager {
  getConfig(): HubConfig;
  getStatus(): HubStatus;
  getClient(): IWeChatClient | null;
  getActiveAccountId(): string | null;
  setActiveAccountId(accountId: string | null): void;
  updateConfig(patch: Partial<HubConfig>): Promise<HubStatus>;
  start(): Promise<HubStatus>;
  stop(): Promise<void>;
  resolveBinary(name: "wx" | "ffmpeg" | "ffprobe"): string;
}
