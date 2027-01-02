import { contextBridge, ipcRenderer, webUtils } from "electron";
import type {
  ActivityEvent,
  AgentConfig,
  AppSnapshot,
  DistillStyleRequest,
  FetchModelsRequest,
  HarnessId,
  HubConfig,
  IncomingNotificationPayload,
  OwnWindowCaptureResult,
  DesktopPetActionId,
  PetBoardTab,
  ProviderProfile,
  ScrapeDesktopWeChatRequest,
  SendAssistantMessageRequest,
  StudioApi,
  ThreadMemoryEpisode,
  UpsertMemoInput,
  UpsertScheduledTaskInput,
} from "../shared/types.js";

function subscribe<T>(channel: string, cb: (payload: T) => void): () => void {
  const listener = (_event: Electron.IpcRendererEvent, payload: T) => cb(payload);
  ipcRenderer.on(channel, listener);
  return () => {
    ipcRenderer.removeListener(channel, listener);
  };
}

const api: StudioApi = {
  // Bootstrap & state
  getSnapshot: () => ipcRenderer.invoke("studio:getSnapshot"),
  importLegacyBot: () => ipcRenderer.invoke("studio:importLegacyBot"),

  // WeChat Hub & QR Auth
  updateHubConfig: (cfg: Partial<HubConfig>) => ipcRenderer.invoke("studio:updateHubConfig", cfg),
  startHub: () => ipcRenderer.invoke("studio:startHub"),
  stopHub: () => ipcRenderer.invoke("studio:stopHub"),
  refreshAccounts: () => ipcRenderer.invoke("studio:refreshAccounts"),
  createAccount: (alias?: string) => ipcRenderer.invoke("studio:createAccount", alias),
  renameAccount: (accountId: string, alias: string) =>
    ipcRenderer.invoke("studio:renameAccount", accountId, alias),
  selectAccount: (accountId: string) => ipcRenderer.invoke("studio:selectAccount", accountId),
  startQrLogin: (accountId: string, forceQr?: boolean) =>
    ipcRenderer.invoke("studio:startQrLogin", accountId, forceQr),
  pollQrLogin: (accountId: string, operationId: string) =>
    ipcRenderer.invoke("studio:pollQrLogin", accountId, operationId),
  cancelQrLogin: (accountId: string, operationId: string) =>
    ipcRenderer.invoke("studio:cancelQrLogin", accountId, operationId),
  logoutAccount: (accountId: string) => ipcRenderer.invoke("studio:logoutAccount", accountId),

  // Chats & Messages
  listChats: (limit?: number) => ipcRenderer.invoke("studio:listChats", limit),
  listContacts: (search?: string) => ipcRenderer.invoke("studio:listContacts", search),
  getContactAvatar: (contactId: string, opts?: { refresh?: boolean }) =>
    ipcRenderer.invoke("studio:getContactAvatar", contactId, opts),
  renameChat: (threadId: string, name: string, syncToWeChat?: boolean) =>
    ipcRenderer.invoke("studio:renameChat", threadId, name, syncToWeChat),
  markChatRead: (threadId: string) => ipcRenderer.invoke("studio:markChatRead", threadId),
  pinChat: (threadId: string, pinned: boolean) =>
    ipcRenderer.invoke("studio:pinChat", threadId, pinned),
  muteChat: (threadId: string, muted: boolean) =>
    ipcRenderer.invoke("studio:muteChat", threadId, muted),
  listMessages: (threadId: string, limit?: number) => ipcRenderer.invoke("studio:listMessages", threadId, limit),
  listMessagesPage: (
    threadId: string,
    opts?: { limit?: number; cursor?: string | null; search?: string }
  ) => ipcRenderer.invoke("studio:listMessagesPage", threadId, opts),
  getMessage: (messageId: string) => ipcRenderer.invoke("studio:getMessage", messageId),
  getMessageMediaPreview: (
    threadId: string,
    messageId: string,
    kindHint?: "image" | "sticker",
    itemId?: string
  ) => ipcRenderer.invoke("studio:getMessageMediaPreview", threadId, messageId, kindHint, itemId),
  getMessageFileInfo: (threadId: string, messageId: string) =>
    ipcRenderer.invoke("studio:getMessageFileInfo", threadId, messageId),
  openMessageFile: (
    threadId: string,
    messageId: string,
    mode?: "open" | "reveal" | "saveAs" | "copyImage" | "copyFile"
  ) => ipcRenderer.invoke("studio:openMessageFile", threadId, messageId, mode),
  openExternalUrl: (url: string) => ipcRenderer.invoke("studio:openExternalUrl", url),
  transcribeMessageVoice: (messageId: string) =>
    ipcRenderer.invoke("studio:transcribeMessageVoice", messageId),
  sendText: (
    threadId: string,
    text: string,
    quote?: { messageId?: string; serverId?: string; quoteText?: string }
  ) => ipcRenderer.invoke("studio:sendText", threadId, text, quote),
  sendImageFile: (
    threadId: string,
    filePath?: string,
    quote?: { messageId?: string; serverId?: string; quoteText?: string }
  ) => ipcRenderer.invoke("studio:sendImageFile", threadId, filePath, quote),
  sendAttachmentFile: (threadId: string, filePath?: string) =>
    ipcRenderer.invoke("studio:sendAttachmentFile", threadId, filePath),
  getPathForFile: (file: File) => {
    try {
      return webUtils.getPathForFile(file) || "";
    } catch {
      return "";
    }
  },
  sendClipboardImage: (
    threadId: string,
    dataUrl: string,
    filename?: string,
    quote?: { messageId?: string; serverId?: string; quoteText?: string }
  ) => ipcRenderer.invoke("studio:sendClipboardImage", threadId, dataUrl, filename, quote),
  sendSticker: (threadId: string, stickerId: string) =>
    ipcRenderer.invoke("studio:sendSticker", threadId, stickerId),
  generateReplyOnce: (threadId: string, promptOverride?: string) =>
    ipcRenderer.invoke("studio:generateReplyOnce", threadId, promptOverride),
  pauseThreadAi: (threadId: string, minutes: number | "forever") =>
    ipcRenderer.invoke("studio:pauseThreadAi", threadId, minutes),
  abortThreadTurn: (threadId: string) => ipcRenderer.invoke("studio:abortThreadTurn", threadId),
  abortSubagent: (subagentId: string) => ipcRenderer.invoke("studio:abortSubagent", subagentId),

  // Harnesses & Providers
  detectHarnesses: () => ipcRenderer.invoke("studio:detectHarnesses"),
  listProviders: () => ipcRenderer.invoke("studio:listProviders"),
  upsertProvider: (profile: Omit<ProviderProfile, "createdAt" | "updatedAt"> & { createdAt?: number }) =>
    ipcRenderer.invoke("studio:upsertProvider", profile),
  deleteProvider: (providerId: string) => ipcRenderer.invoke("studio:deleteProvider", providerId),
  selectHarnessProvider: (harness: HarnessId, providerId: string) =>
    ipcRenderer.invoke("studio:selectHarnessProvider", harness, providerId),
  importLocalProviders: () => ipcRenderer.invoke("studio:importLocalProviders"),
  fetchProviderModels: (req: FetchModelsRequest) =>
    ipcRenderer.invoke("studio:fetchProviderModels", req),
  testProvider: (providerId: string) => ipcRenderer.invoke("studio:testProvider", providerId),
  testImageGen: (override?: Partial<AgentConfig["imageGen"]>) =>
    ipcRenderer.invoke("studio:testImageGen", override),

  // Agent config, Memory, Automation
  updateAgentConfig: (patch: Partial<AgentConfig>) => ipcRenderer.invoke("studio:updateAgentConfig", patch),
  toggleAgentRunning: (running: boolean) => ipcRenderer.invoke("studio:toggleAgentRunning", running),
  getMemory: () => ipcRenderer.invoke("studio:getMemory"),
  saveMemory: (content: string) => ipcRenderer.invoke("studio:saveMemory", content),
  getPetMemory: () => ipcRenderer.invoke("studio:getPetMemory"),
  savePetMemory: (content: string) => ipcRenderer.invoke("studio:savePetMemory", content),
  pickChatExportFile: () => ipcRenderer.invoke("studio:pickChatExportFile"),
  scrapeDesktopWeChat: (req: ScrapeDesktopWeChatRequest) =>
    ipcRenderer.invoke("studio:scrapeDesktopWeChat", req),
  distillSpeakingStyle: (req: DistillStyleRequest) =>
    ipcRenderer.invoke("studio:distillSpeakingStyle", req),
  listThreadMemories: () => ipcRenderer.invoke("studio:listThreadMemories"),
  getThreadMemory: (threadId: string) => ipcRenderer.invoke("studio:getThreadMemory", threadId),
  saveThreadMemory: (
    threadId: string,
    patch: {
      manualNotes?: string;
      autoFacts?: string[];
      pinnedFacts?: string[];
      episodes?: ThreadMemoryEpisode[];
    }
  ) => ipcRenderer.invoke("studio:saveThreadMemory", threadId, patch),
  consolidateThreadMemory: (threadId: string, opts?: { rotateSession?: boolean }) =>
    ipcRenderer.invoke("studio:consolidateThreadMemory", threadId, opts),
  compactThreadMemory: (threadId: string) =>
    ipcRenderer.invoke("studio:compactThreadMemory", threadId),
  listContextTelemetry: () => ipcRenderer.invoke("studio:listContextTelemetry"),
  getContextTelemetry: (threadId: string) =>
    ipcRenderer.invoke("studio:getContextTelemetry", threadId),
  deleteThreadMemory: (threadId: string) => ipcRenderer.invoke("studio:deleteThreadMemory", threadId),
  listMemoryHistory: (scope: string) => ipcRenderer.invoke("studio:listMemoryHistory", scope),
  undoMemoryHistory: (scope: string, rowId: string) =>
    ipcRenderer.invoke("studio:undoMemoryHistory", scope, rowId),
  resetSession: (threadId?: string) => ipcRenderer.invoke("studio:resetSession", threadId),
  listScheduledTasks: () => ipcRenderer.invoke("studio:listScheduledTasks"),
  upsertScheduledTask: (input: UpsertScheduledTaskInput) =>
    ipcRenderer.invoke("studio:upsertScheduledTask", input),
  toggleScheduledTask: (taskId: string, enabled: boolean) =>
    ipcRenderer.invoke("studio:toggleScheduledTask", taskId, enabled),
  deleteScheduledTask: (taskId: string) =>
    ipcRenderer.invoke("studio:deleteScheduledTask", taskId),
  runScheduledTaskNow: (taskId: string) =>
    ipcRenderer.invoke("studio:runScheduledTaskNow", taskId),
  triggerProactiveNow: (threadId: string, dryRun?: boolean) =>
    ipcRenderer.invoke("studio:triggerProactiveNow", threadId, dryRun),
  checkMomentsNow: (dryRun?: boolean) => ipcRenderer.invoke("studio:checkMomentsNow", dryRun),
  listMoments: (limit?: number) => ipcRenderer.invoke("studio:listMoments", limit),
  getMomentMediaPreview: (postId: string, index: number) =>
    ipcRenderer.invoke("studio:getMomentMediaPreview", postId, index),
  likeMoment: (postId: string) => ipcRenderer.invoke("studio:likeMoment", postId),
  commentMoment: (postId: string, text: string, replyToCommentId?: string) =>
    ipcRenderer.invoke("studio:commentMoment", postId, text, replyToCommentId),
  syncStickers: () => ipcRenderer.invoke("studio:syncStickers"),
  updateStickerMeta: (stickerId: string, patch: { meaning?: string; tags?: string[] }) =>
    ipcRenderer.invoke("studio:updateStickerMeta", stickerId, patch),
  importLocalSticker: (filePath?: string) =>
    ipcRenderer.invoke("studio:importLocalSticker", filePath),
  removeSticker: (stickerId: string) => ipcRenderer.invoke("studio:removeSticker", stickerId),
  setOpenAtLogin: (enabled: boolean) => ipcRenderer.invoke("studio:setOpenAtLogin", enabled),
  checkMacPermissions: () => ipcRenderer.invoke("studio:checkMacPermissions"),
  requestMacPermission: (kind: "screen" | "accessibility" | "fullDisk" | "automation") =>
    ipcRenderer.invoke("studio:requestMacPermission", kind),
  testNotification: () => ipcRenderer.invoke("studio:testNotification"),
  testDesktopPetEffect: (effect?: "reminder" | "message" | "happy" | "working" | DesktopPetActionId) =>
    ipcRenderer.invoke("studio:testDesktopPetEffect", effect),
  startDesktopPetTimer: (minutes: number, label?: string) =>
    ipcRenderer.invoke("studio:startDesktopPetTimer", minutes, label),
  pauseDesktopPetTimer: () => ipcRenderer.invoke("studio:pauseDesktopPetTimer"),
  extendDesktopPetTimer: (deltaMinutes: number) =>
    ipcRenderer.invoke("studio:extendDesktopPetTimer", deltaMinutes),
  getPetFocusTimer: () => ipcRenderer.invoke("studio:getPetFocusTimer"),
  captureOwnWindow: (target?: "main" | "desktopPet" | "petBoard") =>
    ipcRenderer.invoke("studio:captureOwnWindow", target) as Promise<OwnWindowCaptureResult>,
  openPetBoard: (opts?: { tab?: PetBoardTab; pinned?: boolean; toggle?: boolean }) =>
    ipcRenderer.invoke("studio:openPetBoard", opts),
  setPetBoardOptions: (patch) => ipcRenderer.invoke("studio:setPetBoardOptions", patch),
  resetDesktopPetPosition: () => ipcRenderer.invoke("studio:resetDesktopPetPosition"),
  getCliMonitorStatus: () => ipcRenderer.invoke("studio:getCliMonitorStatus"),
  installCliMonitorHooks: () => ipcRenderer.invoke("studio:installCliMonitorHooks"),
  uninstallCliMonitorHooks: () => ipcRenderer.invoke("studio:uninstallCliMonitorHooks"),
  testCliMonitorStars: () => ipcRenderer.invoke("studio:testCliMonitorStars"),
  previewCliMonitorSound: (preset?: string, state?: "ready" | "waiting") =>
    ipcRenderer.invoke("studio:previewCliMonitorSound", preset, state),
  dismissCliMonitorSession: (id: string) =>
    ipcRenderer.invoke("studio:dismissCliMonitorSession", id),

  // Local Full-Access Personal Assistant
  listAssistantSessions: () => ipcRenderer.invoke("studio:listAssistantSessions"),
  createAssistantSession: (title?: string) =>
    ipcRenderer.invoke("studio:createAssistantSession", title),
  renameAssistantSession: (sessionId: string, title: string) =>
    ipcRenderer.invoke("studio:renameAssistantSession", sessionId, title),
  deleteAssistantSession: (sessionId: string) =>
    ipcRenderer.invoke("studio:deleteAssistantSession", sessionId),
  forkAssistantSession: (fromSessionId: string, upToMessageId: string, title?: string) =>
    ipcRenderer.invoke("studio:forkAssistantSession", fromSessionId, upToMessageId, title),
  rewindAssistantMessage: (sessionId: string, messageId: string) =>
    ipcRenderer.invoke("studio:rewindAssistantMessage", sessionId, messageId),
  listAssistantMessages: (sessionId?: string) =>
    ipcRenderer.invoke("studio:listAssistantMessages", sessionId),
  sendAssistantMessage: (req: SendAssistantMessageRequest) =>
    ipcRenderer.invoke("studio:sendAssistantMessage", req),
  clearAssistantHistory: (sessionId?: string) =>
    ipcRenderer.invoke("studio:clearAssistantHistory", sessionId),
  abortAssistantTurn: (sessionId?: string) =>
    ipcRenderer.invoke("studio:abortAssistantTurn", sessionId),
  pickAssistantAttachments: () => ipcRenderer.invoke("studio:pickAssistantAttachments"),
  saveAssistantClipboardImage: (dataUrl: string, filename?: string) =>
    ipcRenderer.invoke("studio:saveAssistantClipboardImage", dataUrl, filename),
  openLocalFile: (filePath: string, reveal?: boolean) =>
    ipcRenderer.invoke("studio:openLocalFile", filePath, reveal),
  copyImage: (input: { filePath?: string | null; dataUrl?: string | null }) =>
    ipcRenderer.invoke("studio:copyImage", input),
  copyLocalFile: (filePath: string) =>
    ipcRenderer.invoke("studio:copyLocalFile", filePath),
  saveLocalFileAs: (input: {
    filePath?: string | null;
    dataUrl?: string | null;
    defaultName?: string | null;
  }) => ipcRenderer.invoke("studio:saveLocalFileAs", input),

  // macOS-style Memos & Reminders
  listMemos: () => ipcRenderer.invoke("studio:listMemos"),
  upsertMemo: (input: UpsertMemoInput) => ipcRenderer.invoke("studio:upsertMemo", input),
  toggleMemoDone: (id: string, done?: boolean) =>
    ipcRenderer.invoke("studio:toggleMemoDone", id, done),
  snoozeMemo: (id: string, minutes: number) =>
    ipcRenderer.invoke("studio:snoozeMemo", id, minutes),
  deleteMemo: (id: string) => ipcRenderer.invoke("studio:deleteMemo", id),
  reorderMemos: (orderedIds: string[]) => ipcRenderer.invoke("studio:reorderMemos", orderedIds),
  dispatchMemoAsTask: (memoId: string, opts?: { repoPath?: string; useWorktree?: boolean }) =>
    ipcRenderer.invoke("studio:dispatchMemoAsTask", memoId, opts),
  answerNeedsYou: (memoId: string, answer: string) =>
    ipcRenderer.invoke("studio:answerNeedsYou", memoId, answer),
  followUpSubagent: (subId: string, prompt: string) =>
    ipcRenderer.invoke("studio:followUpSubagent", subId, prompt),
  getHarnessUsage: (forceRefresh?: boolean) =>
    ipcRenderer.invoke("studio:getHarnessUsage", forceRefresh),
  runLookAround: () => ipcRenderer.invoke("studio:runLookAround"),
  dismissLookAroundSuggestion: (id: string) =>
    ipcRenderer.invoke("studio:dismissLookAroundSuggestion", id),
  pickWallpaperImage: (filePath?: string) =>
    ipcRenderer.invoke("studio:pickWallpaperImage", filePath),
  clearWallpaperImage: () => ipcRenderer.invoke("studio:clearWallpaperImage"),
  getCustomAssetDataUrl: (filename: string) =>
    ipcRenderer.invoke("studio:getCustomAssetDataUrl", filename),
  pickCustomPetImage: (filePath?: string) =>
    ipcRenderer.invoke("studio:pickCustomPetImage", filePath),
  generateCustomPetImage: (prompt: string) =>
    ipcRenderer.invoke("studio:generateCustomPetImage", prompt),
  saveCustomDesktopPet: (input: {
    id?: string;
    name: string;
    description?: string;
    idleImageFile: string;
    happyImageFile?: string | null;
    sleepImageFile?: string | null;
    patLines?: string[];
    selectAfterSave?: boolean;
  }) => ipcRenderer.invoke("studio:saveCustomDesktopPet", input),
  deleteCustomDesktopPet: (petId: string) =>
    ipcRenderer.invoke("studio:deleteCustomDesktopPet", petId),
  checkStickerDns: () => ipcRenderer.invoke("studio:checkStickerDns"),
  openDataDir: () => ipcRenderer.invoke("studio:openDataDir"),
  reportActiveView: (state: { tab: string; threadId: string | null }) =>
    ipcRenderer.send("studio:reportActiveView", state),
  setDockBadge: (count: number) => ipcRenderer.send("studio:setDockBadge", count),
  openLogsDir: () => ipcRenderer.invoke("studio:openLogsDir"),
  clearRecentLogs: () => ipcRenderer.invoke("studio:clearRecentLogs"),
  exportDiagnostics: () => ipcRenderer.invoke("studio:exportDiagnostics"),

  // Push subscriptions
  onActivity: (cb: (event: ActivityEvent) => void) => subscribe<ActivityEvent>("studio:activity", cb),
  onStateChanged: (cb: (patch: Partial<AppSnapshot>) => void) =>
    subscribe<Partial<AppSnapshot>>("studio:stateChanged", cb),
  onMessageCommitted: (cb: (payload: { threadId: string; messageId: string }) => void) =>
    subscribe<{ threadId: string; messageId: string }>("studio:messageCommitted", cb),
  onNavigateToThread: (cb: (threadId: string) => void) =>
    subscribe<string>("studio:navigateToThread", cb),
  onNavigateToAssistant: (cb: () => void) =>
    subscribe<void>("studio:navigateToAssistant", () => cb()),
  onOpenPetPersona: (cb: () => void) =>
    subscribe<void>("studio:openPetPersona", () => cb()),
  onOpenSettings: (cb: (section: string) => void) =>
    subscribe<string>("studio:openSettings", cb),
  onOpenSubagentDrawer: (cb: () => void) => subscribe<void>("studio:openSubagentDrawer", () => cb()),
  onIncomingNotification: (cb: (payload: IncomingNotificationPayload) => void) =>
    subscribe<IncomingNotificationPayload>("studio:incomingNotification", cb),
};

contextBridge.exposeInMainWorld("studio", api);
