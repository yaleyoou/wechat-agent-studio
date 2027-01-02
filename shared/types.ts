// Shared domain types and IPC contract for WeChat Agent Studio.
// Adapted WeChat HTTP/SSE structures from MIT-licensed thisnick/agent-wechat.

export type HarnessId = "codex" | "claude" | "agy";

export type ThreadRole = "owner" | "friend" | "guest";

export type SandboxMode = "danger-full-access" | "workspace-write" | "read-only";

export type UiSkinId = "obsidian" | "mist" | "jade" | "latte" | "nord" | "aurora";

export type BuiltinDesktopPetCharacterId =
  | "wolf-lamb"
  | "cyber-cat"
  | "mochi-spirit"
  | "aurora-fox";

export type DesktopPetCharacterId = BuiltinDesktopPetCharacterId | (string & {});

export type DesktopPetSize = "sm" | "md" | "lg";

export type DesktopPetActionId =
  | "action-tug"
  | "action-hop"
  | "action-starry"
  | "action-howl"
  | "action-grin"
  | "action-pout"
  | "action-yawn"
  | "action-taichi"
  | "action-cake"
  | "action-hammock"
  | "action-nap";

export interface CustomDesktopPetItem {
  id: string;
  name: string;
  description?: string;
  /** Basename inside storeDir/custom-assets/ (PNG/WebP/GIF/SVG) */
  idleImageFile: string;
  /** Optional alternate image for happy / pat / message / reminder */
  happyImageFile?: string | null;
  /** Optional alternate image for nighttime sleeping */
  sleepImageFile?: string | null;
  /** Optional custom speech lines when patted */
  patLines?: string[];
  createdAt: number;
}

export interface CustomAppearanceConfig {
  /** Basename inside storeDir/custom-assets/ */
  wallpaperFile?: string | null;
  /** "chat" applies wallpaper to ChatWorkbench canvas; "window" applies to whole app glass backdrop */
  wallpaperScope?: "chat" | "window";
  /** Backdrop blur radius in px (0..20, default 4) */
  wallpaperBlur?: number;
  /** Theme-matched scrim overlay opacity (0.15..0.92, default 0.62) */
  wallpaperOverlayOpacity?: number;
  /** Optional custom hex accent color override (e.g. "#ec4899") */
  accentColor?: string | null;
}

export interface StickerDnsDiagnosticResult {
  ok: boolean;
  blockedByFakeIp: boolean;
  checkedDomains: Array<{ domain: string; addresses: string[]; isFakeIp: boolean }>;
  recommendedFilterYaml: string;
}

export type CliMonitorTool = "agy" | "codex" | "claude";

export type CliMonitorState = "running" | "ready" | "waiting" | "error";

export type CliMonitorSoundPreset =
  | "hero"
  | "purr"
  | "pop"
  | "tink"
  | "submarine"
  | "funk"
  | "morse"
  | "blow";

export interface CliMonitorSession {
  id: string;
  cli: CliMonitorTool;
  sessionId: string;
  state: CliMonitorState;
  reason?: string | null;
  label: string;
  cwd?: string | null;
  pid?: number | null;
  tty?: string | null;
  termProgram?: string | null;
  appBundleId?: string | null;
  appPath?: string | null;
  cmuxSurfaceId?: string | null;
  cmuxWorkspaceId?: string | null;
  cmuxWindowId?: string | null;
  cmuxSocketPath?: string | null;
  cmuxCliPath?: string | null;
  startedAt: number;
  updatedAt: number;
  readyAt?: number | null;
}

export interface CliHookInstallStatus {
  scriptPath: string;
  scriptInstalled: boolean;
  agy: { installed: boolean; configPath: string; available: boolean };
  codex: { installed: boolean; configPath: string; available: boolean };
  claude: { installed: boolean; configPath: string; available: boolean };
}

export type PetPersonaPresetId =
  | "wolf-lamb"
  | "cyber-cat"
  | "mochi-spirit"
  | "aurora-fox"
  | "focused-partner"
  | "custom";

export interface PetPersonaConfig {
  /** Custom pet / personal assistant display name (empty = follow active pet character name) */
  name?: string;
  /** How the pet addresses the user (default "主人") */
  userTitle?: string;
  /** Active preset template ID */
  preset?: PetPersonaPresetId;
  /** Editable personality & speaking style prompt for the Pet Assistant */
  personaPrompt?: string;
  /** Allow read-only reference to global WeChat memory.md (default true; NEVER writes back) */
  referenceOwnerMemory?: boolean;
  /** Encourage pet to proactively record durable preferences into pet-memory.md via [[REMEMBER]] (default true) */
  autoExtractMemory?: boolean;
}

export interface DesktopPetConfig {
  enabled: boolean;
  character: DesktopPetCharacterId;
  size: DesktopPetSize;
  opacity: number;
  locked: boolean;
  notifyIncoming: boolean;
  notifyReminders: boolean;
  showTaskStatus: boolean;
  monitorCliAgents?: boolean;
  cliMonitorSound?: boolean;
  cliMonitorSoundPreset?: CliMonitorSoundPreset;
  cliMonitorHooksDisabled?: boolean;
  /** Built-in actions excluded from automatic idle playback. */
  disabledActions?: DesktopPetActionId[];
  /** Built-in actions removed from the pet action library. */
  deletedActions?: DesktopPetActionId[];
  customPets?: CustomDesktopPetItem[];
}

export interface MacPermissionsStatus {
  platform: string;
  screenRecording: "granted" | "denied" | "restricted" | "not-determined" | "unknown";
  accessibility: boolean;
  fullDiskAccess: boolean;
  appPath?: string;
}

export interface OwnWindowCaptureResult {
  ok: boolean;
  path?: string;
  method?: "electron.capturePage";
  screenRecordingRequired?: boolean;
  error?: string;
}

export type HubMode = "embedded" | "external";

export interface HubConfig {
  mode: HubMode;
  embeddedPort: number;
  externalUrl: string;
  externalTokenFile: string;
  externalToken?: string;
}

export interface HubStatus {
  mode: HubMode;
  running: boolean;
  healthy: boolean;
  url: string;
  pid: number | null;
  version: string | null;
  error: string | null;
  activeAccountId: string | null;
}

export interface WeChatAccount {
  id: string;
  alias: string | null;
  ownUsername: string | null;
  authenticated: boolean;
  connection: string;
  incomingTransport: string;
  contactSyncReady: boolean;
  storageMode?: string;
}

export interface QrLoginOperation {
  operationId: string;
  accountId: string;
  state: string; // e.g. 'pending' | 'awaiting_qr' | 'qr_ready' | 'awaiting_approval' | 'completed' | 'failed' | 'cancelled'
  qrAvailable: boolean;
  qrDataUrl: string | null; // data:image/png;base64,...
  error: string | null;
  serviceCode?: number | null;
}

export interface WeChatChat {
  id: string;
  kind: "direct" | "group" | "system" | string;
  displayName: string;
  peerId?: string;
  unreadCount: number;
  muted: boolean;
  pinned: boolean;
  lastMessage?: {
    id: string;
    direction: "incoming" | "outgoing" | string;
    type: number;
    text?: string | null;
    createdAt?: string | null;
    senderId?: string | null;
    senderName?: string | null;
  } | null;
}

export interface WeChatContact {
  id: string;
  kind: "direct" | "group";
  displayName: string;
  nickname?: string | null;
  remark?: string | null;
  alias?: string | null;
}

export interface SendQuoteTarget {
  messageId?: string;
  serverId?: string;
  quoteText?: string;
}

export interface WeChatChatHistoryItem {
  id: string;
  dataType?: number | null;
  kind: string;
  senderName?: string | null;
  sentAt?: string | null;
  sentAtText?: string | null;
  text?: string | null;
  title?: string | null;
  filename?: string | null;
  fileExtension?: string | null;
  advertisedByteLength?: number | null;
  items?: WeChatChatHistoryItem[];
}

export interface WeChatChatHistory {
  title?: string | null;
  truncated?: boolean;
  items: WeChatChatHistoryItem[];
}

export interface WeChatMessage {
  id: string;
  threadId: string;
  direction: "incoming" | "outgoing" | string;
  type: number;
  appMessageType?: number | null;
  body?: string | null;
  createdAt?: string | null;
  senderId?: string | null;
  senderName?: string | null;
  serverId?: string | null;
  mentions?: {
    all?: boolean;
    self?: boolean;
    userIds?: string[];
  } | null;
  quote?: {
    body?: string | null;
    text?: string | null;
    embeddedText?: string | null;
    embeddedImage?: boolean;
    senderId?: string | null;
    senderName?: string | null;
    direction?: "incoming" | "outgoing" | string | null;
    serverId?: string | null;
    messageId?: string | null;
    type?: number | null;
    appMessageType?: number | null;
    state?: string | null;
  } | null;
  link?: {
    title?: string | null;
    url?: string | null;
    description?: string | null;
  } | null;
  media?: Array<{
    id?: string;
    kind?: string;
    filename?: string | null;
    contentType?: string | null;
  }>;
  chatHistory?: WeChatChatHistory | null;
}

export interface WeChatMoment {
  id: string;
  author: string;
  authorName?: string | null;
  text?: string | null;
  createdAt?: number | null;
  likedByMe?: boolean;
  likes?: Array<{ author?: string; authorName?: string }>;
  comments?: Array<{
    id?: string;
    author?: string;
    authorName?: string;
    text?: string;
    at?: number | null;
    replyTo?: { id?: string; user?: string; name?: string } | null;
  }>;
  media?: Array<{ kind?: string; type?: string }>;
  location?: unknown;
  share?: { title?: string | null; url?: string | null } | null;
  deleted?: boolean;
}

export interface StickerEntry {
  id: string;
  meaning: string;
  tags: string[];
  from: string;
  previewPath: string;
  previewDataUrl?: string | null;
  contentHashes?: string[];
  addedAt: number;
}

export interface ProviderProfile {
  id: string;
  harness: HarnessId;
  name: string;
  useSystemDefault: boolean;
  baseUrl: string;
  apiKey: string; // Stored 0600 on disk; masked when displayed unless explicitly revealed
  model: string;
  reasoningEffort: "low" | "medium" | "high" | "xhigh" | "";
  extraModels?: {
    haiku?: string;
    sonnet?: string;
    opus?: string;
  };
  wireApi?: "responses" | "chat" | "anthropic" | "agy-oauth";
  agyMode?: "auto" | "accept-edits" | "plan";
  extraSettingsJson?: string;
  availableModels?: string[];
  createdAt: number;
  updatedAt: number;
}

export interface FetchModelsRequest {
  harness: HarnessId;
  baseUrl?: string;
  apiKey?: string;
  useSystemDefault?: boolean;
  providerId?: string;
}

export interface FetchModelsResult {
  ok: boolean;
  models: string[];
  source?: string;
  error?: string;
}

export interface HarnessDetection {
  harness: HarnessId;
  installed: boolean;
  binaryPath: string | null;
  version: string | null;
  authNote: string;
}

export interface ProviderTestResult {
  ok: boolean;
  latencyMs: number;
  replyPreview?: string;
  error?: string;
}

export interface ProactiveConfig {
  enabled: boolean;
  threads: string[];
  activeHoursBeijing: [number, number];
  minSilenceMinutes: number;
  maxSilenceMinutes: number;
  maxPerThreadPerDay: number;
  maxUnanswered: number;
  checkIntervalSeconds: number;
}

export interface MomentsConfig {
  enabled: boolean;
  allowAuthors: string[];
  allowLike: boolean;
  allowComment: boolean;
  allowReplyComments?: boolean;
  maxRepliesPerPost?: number;
  maxPhotosPerPost?: number;
  activeHoursBeijing: [number, number];
  maxPostAgeHours: number;
  maxLikesPerDay: number;
  maxCommentsPerDay: number;
  delaySeconds: [number, number];
  checkIntervalMinutes: number;
}

export interface StickersConfig {
  enabled: boolean;
  autoSteal: boolean;
  maxCatalogInPrompt: number;
}

export interface ImageGenConfig {
  enabled: boolean;
  model: string; // e.g. 'gpt-image-2.6-sunburst' | 'gpt-image-2.6-flare' | 'gpt-image-2'
  baseUrl: string; // Optional override; empty means inherit active Codex provider or ~/.codex/config.toml
  apiKey: string;
  defaultSize: "1024x1024" | "1536x1024" | "1024x1536";
  defaultQuality: "low" | "medium" | "high";
}

export interface ThreadModelOverride {
  harness?: HarnessId;
  providerId?: string;
  model?: string;
  reasoningEffort?: "low" | "medium" | "high" | "xhigh" | "";
}

export interface ThreadMemoryEpisode {
  id: string;
  ts: number;
  dateLabel: string;
  summary: string;
  turnCount: number;
}

export interface ThreadTempState {
  id: string;
  text: string;
  createdAt: number;
  expiresAt: number;
}

export interface SessionHandoff {
  openTasks: string[];
  keyDecisions: string[];
  constraints: string[];
  keyDetails: string[];
  createdAt: number;
  reason: string;
  sourceSessionId?: string | null;
}

export interface ThreadMemoryRecord {
  threadId: string;
  accountId?: string | null;
  manualNotes: string;
  autoFacts: string[];
  /** Subset of autoFacts marked as core/pinned — never evicted by compaction or caps */
  pinnedFacts?: string[];
  /** Short-term temporary states with deterministic TTL expiry (e.g. sick today, exam tomorrow) */
  tempStates?: ThreadTempState[];
  episodes: ThreadMemoryEpisode[];
  /** Structured rotation / fallback handoff (open tasks, decisions, constraints, key details) */
  handoff?: SessionHandoff | null;
  lastConsolidatedAt: number;
  lastConsolidatedMessageId?: string | null;
  lastConsolidatedTurnCount?: number;
  /** Monotonic counter bumped only when memory content changes (not on no-op cursor updates) */
  contentRevision?: number;
  lastWriteSource?: "auto" | "manual" | "explicit";
  lastWriteSessionId?: string | null;
  updatedAt: number;
  sessionTurns?: number;
  sessionContextTokens?: number;
  sessionCachedTokens?: number;
  sessionTokenSource?: "exact" | "estimated";
  sessionUpdatedAt?: number | null;
}

export type ContextInjectedBlockSource =
  | "system"
  | "global_memory"
  | "thread_memory"
  | "handoff"
  | "history_fresh"
  | "history_delta"
  | "memory_delta"
  | "subagent"
  | "cli_stars"
  | "schedule"
  | "sticker"
  | "life_state"
  | "search_history"
  | "lookup_subagent"
  | "artifact";

export interface ContextInjectedBlock {
  source: ContextInjectedBlockSource;
  label: string;
  chars: number;
  itemCount?: number;
  preview: string;
  content?: string;
}

export interface ContextTelemetryTurn {
  id: string;
  ts: number;
  accountId: string;
  threadId: string;
  sessionId: string | null;
  turnIndex: number;
  mode: "fresh" | "resume" | "resume_fallback";
  harness: HarnessId;
  model?: string;
  latencyMs: number;
  promptChars: number;
  /** Null when provider did not report exact usage; never guessed */
  inputTokens: number | null;
  /** Null when provider did not report cache read tokens; 0 when explicitly reported as 0 */
  cachedTokens: number | null;
  cacheCreationTokens: number | null;
  nonCachedInputTokens: number | null;
  outputTokens: number | null;
  /** 0..1 ratio computed only when inputTokens > 0 && cachedTokens !== null */
  cacheHitRate: number | null;
  tokenSource: "exact" | "estimated" | "unknown";
  memorySyncKind: "full_fresh" | "none" | "incremental" | "static_refresh";
  injectedBlocks: ContextInjectedBlock[];
}

export type ContextTelemetryEventKind =
  | "extract"
  | "compact"
  | "pre_compact"
  | "rotate"
  | "reset_manual"
  | "reset_role"
  | "resume_fallback"
  | "account_changed"
  | "thread_mem_op";

export interface ContextTelemetryEvent {
  id: string;
  ts: number;
  accountId: string;
  threadId: string;
  kind: ContextTelemetryEventKind;
  reason: string;
  beforeTokens?: number | null;
  beforeTurns?: number | null;
  fromSessionId?: string | null;
  toSessionId?: string | null;
  summary: string;
}

export interface ContextTelemetrySummary {
  accountId: string;
  threadId: string;
  peerLabel?: string;
  role?: ThreadRole;
  turnCount: number;
  latestTs: number | null;
  latestInputTokens: number | null;
  latestCachedTokens: number | null;
  latestCacheHitRate: number | null;
  avgNonCachedInputTokens: number | null;
  avgLatencyMs: number | null;
  recentEventCount: number;
  latestEvent?: ContextTelemetryEvent | null;
  hasHandoff: boolean;
  activeTempStates: number;
  historyFloorTs?: number | null;
}

export interface ContextTelemetryDetail {
  summary: ContextTelemetrySummary;
  turns: ContextTelemetryTurn[];
  events: ContextTelemetryEvent[];
}

export interface MemoryAutomationConfig {
  enabled: boolean;
  autoExtract: boolean;
  /** Primary compaction trigger: real context token watermark (default 160000, 1M-model sweet spot under 200K tier) */
  contextTokenBudget: number;
  /** Generous turn safety-net when token usage is unavailable (default 500) */
  maxSessionTurns: number;
  /** Long-idle rotation fallback in hours (default 336 = 14 days) */
  rotateIdleHours: number;
  maxEpisodes: number;
  maxFacts: number;
  /** Optional dedicated lightweight model for background memory extraction & compaction (blank = auto-downgrade) */
  memoryModel?: ThreadModelOverride;
}

export interface HumanRealismConfig {
  /** Scale reply/bubble send delays dynamically by character length for non-owners */
  typingDelayEnabled: boolean;
  /** Send native WeChat "Typing..." indicator in 1:1 direct chats (including Owner) */
  typingIndicatorEnabled?: boolean;
  /** Simulated human mobile typing speed in chars/second (default 4.5) */
  charsPerSecond: number;
  /** Sleep window for Friend / Guest so the bot never instant-replies at 3am (Owner stays 24/7) */
  sleepWindowEnabled: boolean;
  /** Beijing hour range [startHour, endHour], e.g. [1.5, 8.5] = 01:30–08:30 */
  sleepHoursBeijing: [number, number];
  /** "groggy": send 1 short sleepy bubble per 4h then silent; "silent": stay completely silent */
  sleepMode: "groggy" | "silent";
  /** Inject lightweight Beijing time-of-day life/mood state for Friend / Guest */
  dynamicStateEnabled: boolean;
  /** Catch corporate AI clichés & Turing-test traps (mental math, translation, poetry, letter-counting) */
  antiTuringTestGuard: boolean;
  /** Strip Chinese AI writing tells inspired by Humanizer-zh (default true) */
  humanizerZhEnabled?: boolean;
}

export interface DistillStyleRequest {
  /** Self display names/nicknames to extract from pasted/exported chat logs (e.g. ["YxY", "我"]) */
  selfNames: string[];
  /** Pasted chat logs or imported export file content (.txt/.json/.csv) */
  rawText?: string;
  /** Treat every non-empty line in rawText as self speech even without sender prefixes */
  allLinesAreSelf?: boolean;
  /** Optional current-Hub thread IDs to also pull messages from */
  hubThreadIds?: string[];
  /** Which message direction in hubThreadIds represents the user ("incoming" for owner peer, "outgoing" for self account, "both") */
  hubDirection?: "incoming" | "outgoing" | "both";
  /** If true, merge directly into memory.md after distilling; default false (preview first) */
  applyToMemory?: boolean;
}

export interface DistillStyleStats {
  sampleCount: number;
  pairCount: number;
  avgChars: number;
  periodRatePct: number;
  spaceBreakRatePct: number;
  topCatchphrases: string[];
  redactedItems: number;
}

export interface DistillStyleResult {
  ok: boolean;
  markdown?: string;
  mergedMemory?: string;
  stats?: DistillStyleStats;
  error?: string;
}

export interface ScrapeDesktopWeChatRequest {
  /** Contact remark/nickname to search via Cmd+F in Desktop WeChat (optional if useCurrentWindow is true) */
  contactName?: string;
  /** Self nickname label for formatted transcript output (default "YxY") */
  selfName?: string;
  /** Number of scroll pages upward to capture (default 10, clamped 2..25) */
  pages?: number;
  /** Skip Cmd+F search and directly scroll-capture whichever chat is currently open in Desktop WeChat */
  useCurrentWindow?: boolean;
}

export interface ScrapeDesktopWeChatResult {
  ok: boolean;
  detectedTitle?: string;
  formattedTranscript?: string;
  totalTurns?: number;
  selfTurns?: number;
  peerTurns?: number;
  pagesCaptured?: number;
  missingPermission?: "screen" | "accessibility";
  captureProcess?: string;
  capturePreflight?: boolean;
  captureErrorCode?: "screen-recording-preflight" | "window-capture-failed" | "capture-process";
  error?: string;
}

export type ScheduledTaskMode = "remind" | "subagent";

export type ScheduledTaskScheduleKind = "once" | "daily" | "weekdays" | "weekly" | "interval";

export type ScheduledTaskStatus = "active" | "paused" | "completed" | "missed";

export interface ScheduledTaskSchedule {
  kind: ScheduledTaskScheduleKind;
  /** Epoch ms for kind === "once" */
  runAt?: number;
  /** Beijing HH:mm (24h) for daily / weekdays / weekly */
  timeOfDay?: string;
  /** 0 = Sun, 1 = Mon .. 6 = Sat for weekly */
  daysOfWeek?: number[];
  /** Minutes between runs for interval (min 1) */
  intervalMinutes?: number;
}

export interface ScheduledTask {
  id: string;
  title: string;
  /** Reminder note or Subagent task prompt */
  content: string;
  mode: ScheduledTaskMode;
  /** "explicit" = user requested or UI created; "proactive" = auto-captured from casual chat */
  origin?: "explicit" | "proactive";
  /** For mode === "remind": true = natural persona wording via AI, false = verbatim exact content */
  polishWithAi?: boolean;
  targetThreadId: string;
  targetLabel?: string;
  createdByThreadId?: string;
  createdByRole: ThreadRole;
  schedule: ScheduledTaskSchedule;
  /** Optional Harness/Model override for mode === "subagent" */
  harness?: HarnessId;
  model?: string;
  enabled: boolean;
  status: ScheduledTaskStatus;
  nextRunAt: number | null;
  lastRunAt?: number | null;
  lastRunStatus?: "ok" | "error" | "missed" | null;
  lastRunSummary?: string | null;
  runCount: number;
  createdAt: number;
  updatedAt: number;
}

export interface UpsertScheduledTaskInput {
  id?: string;
  title?: string;
  content: string;
  mode: ScheduledTaskMode;
  origin?: "explicit" | "proactive";
  polishWithAi?: boolean;
  targetThreadId: string;
  targetLabel?: string;
  createdByThreadId?: string;
  createdByRole?: ThreadRole;
  schedule: ScheduledTaskSchedule;
  harness?: HarnessId;
  model?: string;
  enabled?: boolean;
}

export interface ScheduledTasksConfig {
  enabled: boolean;
  /** Allow authorized non-owner contacts to set reminders for themselves (default true) */
  allowFriendReminders: boolean;
  /**
   * Who gets non-owner reminder capability:
   * - "all_friends" (default): all Friend-role contacts (+ any extra contacts listed in reminderThreads)
   * - "selected": ONLY contacts explicitly checked in reminderThreads (can include Friend or Guest)
   */
  reminderScope?: "all_friends" | "selected";
  /** Whitelisted contact threadIds granted non-owner reminder capability */
  reminderThreads?: string[];
  /** Allow authorized non-owner contacts to set recurring self-reminders (daily / weekdays / weekly / interval >= 60m) */
  allowFriendRecurring?: boolean;
  /**
   * Who gets non-owner recurring reminder capability when allowFriendRecurring is true:
   * - "all_allowed" (default): all contacts who already have reminder capability
   * - "selected": ONLY contacts checked in recurringThreads (must also have reminder capability)
   */
  recurringScope?: "all_allowed" | "selected";
  /** Whitelisted contact threadIds granted recurring self-reminder capability */
  recurringThreads?: string[];
  /** Max active recurring reminders a single non-owner thread can hold simultaneously (default 2) */
  maxFriendRecurringPerThread?: number;
  /** Auto-capture clear-time important plans from Owner chat for thoughtful advance reminders (default true) */
  proactiveCaptureOwner?: boolean;
  /** Auto-capture major plans from authorized non-owner contacts for warm human-like check-ins (default true) */
  proactiveCaptureFriend?: boolean;
  /** Max active reminders a single non-owner thread can hold simultaneously (default 5) */
  maxFriendRemindersPerThread: number;
  /** Missed-run grace window in minutes on app startup/wake (default 15) */
  missedGraceMinutes: number;
}

export interface SubagentLimitsConfig {
  /** Max concurrent Subagents per Owner thread (default 6) */
  ownerMaxPerThread: number;
  /** Max concurrent Subagents per Friend thread (default 2) */
  friendMaxPerThread: number;
  /** Max total concurrent Subagents across all Friend threads combined (default 3) */
  friendMaxTotal: number;
  /** Global max concurrent Subagents across all roles (default 12) */
  globalMaxTotal: number;
  /** Safety timeout in minutes for Friend Subagents; 0 = unlimited (default 10; Owner is always unlimited) */
  friendTimeoutMinutes: number;
  /** Daily Subagent quota per Friend thread; 0 = unlimited (default 10) */
  friendDailyLimit: number;
}

export interface ConsolidateMemoryResult {
  ok: boolean;
  threadId: string;
  addedFacts: string[];
  removedFacts: string[];
  episodeAdded: boolean;
  sessionRotated: boolean;
  record?: ThreadMemoryRecord;
  message?: string;
  error?: string;
}

export interface CompactMemoryResult {
  ok: boolean;
  threadId: string;
  beforeFacts: number;
  afterFacts: number;
  beforeEpisodes: number;
  afterEpisodes: number;
  mergedEpisodes: boolean;
  modelUsed?: string;
  record?: ThreadMemoryRecord;
  message?: string;
  error?: string;
}

export interface AgentConfig {
  autoReplyEnabled: boolean;
  dryRun: boolean;
  activeHarness: HarnessId;
  activeProviderIds: Record<HarnessId, string>;
  sandboxMode: "workspace-write" | "read-only";
  ownerFullAccess?: boolean;
  networkAccess: boolean;
  allowAllDirect: boolean;
  allowDirectThreads: string[];
  allowGroupThreads: string[];
  threadRoles: Record<string, ThreadRole>;
  threadAliases: Record<string, string>;
  accountAliases?: Record<string, string>;
  pausedThreads?: Record<string, number>;
  hiddenThreads?: Record<string, number>;
  manualSendPauseMinutes?: number;
  threadOverrides?: Record<string, ThreadModelOverride>;
  desktopNotifications?: boolean;
  notificationSound?: boolean;
  openAtLogin?: boolean;
  subagentEnabled?: boolean;
  subagentDefaults?: ThreadModelOverride;
  subagentLimits?: SubagentLimitsConfig;
  slowAckDelayMs?: number;
  groupRequireMention: boolean;
  directTriggerPrefix: string;
  selfTriggerThreads: string[];
  selfTriggerPrefix: string;
  resetCommand: string;
  debounceMs: number;
  maxDebounceWaitMs: number;
  maxBubbles: number;
  bubbleDelayMs: [number, number];
  replyDelayMs: [number, number];
  maxMessageAgeSeconds: number;
  maxRepliesPerMinute: number;
  maxReplyChars: number;
  turnTimeoutMs: number;
  keepSessionMemory: boolean;
  markChatRead: boolean;
  systemPrompt: string;
  proactive: ProactiveConfig;
  moments: MomentsConfig;
  stickers: StickersConfig;
  imageGen: ImageGenConfig;
  memoryAutomation?: MemoryAutomationConfig;
  humanRealism?: HumanRealismConfig;
  scheduledTasks?: ScheduledTasksConfig;
  /** Opt-in: automatically fall back to an alternate enabled provider on 429/quota rate limits */
  autoFallbackProvider?: boolean;
  /** Opt-in: allow read-only Look-around suggestion checks in Personal Assistant */
  lookAroundEnabled?: boolean;
  uiSkin?: UiSkinId;
  customAppearance?: CustomAppearanceConfig;
  desktopPet?: DesktopPetConfig;
  petPersona?: PetPersonaConfig;
}

export interface ActivityEvent {
  id: string;
  ts: string;
  level: "info" | "warn" | "error" | "success";
  category: "hub" | "chat" | "harness" | "proactive" | "schedule" | "moments" | "sticker" | "image" | "system";
  title: string;
  detail?: string;
  threadId?: string;
  harness?: HarnessId;
  meta?: Record<string, unknown>;
}

export interface SubagentStepEvent {
  ts: number;
  kind: "status" | "thinking" | "search" | "command" | "tool" | "plan" | "text" | "error";
  label: string;
  detail?: string;
}

export interface AssistantPlanStep {
  title: string;
  status: "pending" | "in_progress" | "done" | "failed";
}

export interface AssistantProgressStep {
  id: string;
  ts: number;
  kind: "status" | "thinking" | "search" | "command" | "tool" | "plan" | "text" | "error";
  label: string;
  detail?: string;
  durationMs?: number;
  status?: "running" | "done" | "error";
}

export interface AssistantLiveProgress {
  active: boolean;
  sessionId?: string;
  threadId?: string;
  startedAt: number;
  harness: HarnessId;
  model?: string;
  currentKind: AssistantProgressStep["kind"];
  currentLabel: string;
  currentDetail?: string;
  steps: AssistantProgressStep[];
  plan?: AssistantPlanStep[];
}

export interface AssistantThinkingTrace {
  elapsedMs: number;
  steps: AssistantProgressStep[];
  plan?: AssistantPlanStep[];
}

export type MemoryHistoryAuthor = "manual" | "auto" | "explicit" | "compact" | "undo";

export interface MemoryHistoryRow {
  id: string;
  ts: number;
  /** "global" for memory.md, or a contact threadId for per-person thread memory */
  scope: string;
  by: MemoryHistoryAuthor;
  reason?: string;
  added: string[];
  removed: string[];
  beforeSnapshot?: {
    memoryText?: string;
    manualNotes?: string;
    autoFacts?: string[];
    pinnedFacts?: string[];
  };
  undoneById?: string;
}

export interface UndoMemoryHistoryResult {
  ok: boolean;
  scope: string;
  undoRowId?: string;
  memoryText?: string;
  threadMemory?: ThreadMemoryRecord;
  error?: string;
}

export type WorkItemStatus = "planned" | "working" | "waiting" | "needs_you" | "done" | "canceled";

export interface WorkItemNeedsYou {
  questionId: string;
  question: string;
  options?: string[];
  askedAt: number;
  subId?: string;
  answeredText?: string;
  answeredAt?: number;
}

export interface AssistantTopicSession {
  id: string;
  threadId: string;
  title: string;
  isHome?: boolean;
  pinned?: boolean;
  messageCount: number;
  lastPreview?: string;
  createdAt: number;
  updatedAt: number;
}

export interface HarnessQuotaWindow {
  group: string;
  label: string;
  remainingPct: number | null;
  usedPct: number | null;
  resetsAt?: string | null;
}

export interface HarnessBalanceInfo {
  remaining: number;
  total?: number | null;
  used?: number | null;
  todayCost?: number | null;
  unit: string;
  planName?: string | null;
  unlimited?: boolean;
}

export interface HarnessUsageSnapshot {
  harness: HarnessId;
  available: boolean;
  source: "cli" | "relay_api" | "rollout" | "turn_observation" | "unavailable";
  providerName?: string | null;
  statusText?: string;
  balance?: HarnessBalanceInfo | null;
  windows: HarnessQuotaWindow[];
  lastRateLimitedAt?: number | null;
  lastRateLimitMessage?: string | null;
  fetchedAt: number;
}

export interface LookAroundSuggestion {
  id: string;
  kind: "needs_you" | "memo" | "subagent" | "schedule";
  severity: "high" | "normal" | "low";
  title: string;
  detail: string;
  actionLabel: string;
  targetId?: string;
  promptToRun?: string;
  createdAt: number;
}

export interface ActiveSubagentInfo {
  id: string;
  threadId: string;
  peerLabel?: string;
  role: ThreadRole;
  task: string;
  harness?: HarnessId;
  model?: string;
  reasoningEffort?: string;
  displayTarget?: string;
  status?: "running" | "needs_you" | "succeeded" | "failed" | "aborted";
  startedAt: number;
  finishedAt?: number | null;
  latestStep?: string;
  steps?: SubagentStepEvent[];
  resultPreview?: string;
  error?: string;
  sessionId?: string | null;
  worktreePath?: string | null;
  worktreeBranch?: string | null;
  memoId?: string | null;
  needsYou?: WorkItemNeedsYou | null;
}

export interface AgentRuntimeState {
  running: boolean;
  activeHarness: HarnessId;
  activeProviderName: string;
  inFlightThreads: string[];
  debouncingThreads: string[];
  activeSubagents?: ActiveSubagentInfo[];
  recentSubagents?: ActiveSubagentInfo[];
  assistantProgress?: AssistantLiveProgress | null;
  sessionCount: number;
  stickerCount: number;
  startedAt: number | null;
}

export const ASSISTANT_THREAD_ID = "__assistant__";

export type MemoColor = "default" | "amber" | "sky" | "emerald" | "rose" | "violet";

export type MemoRepeat = "none" | "daily" | "weekdays" | "weekly" | "monthly";

export interface MemoNote {
  id: string;
  title: string;
  content: string;
  emoji?: string;
  done: boolean;
  doneAt?: number | null;
  pinned: boolean;
  color: MemoColor;
  remindAt?: number | null;
  remindedAt?: number | null;
  repeat?: MemoRepeat;
  /** Explicit user-chosen display order from drag-and-drop reordering */
  sortOrder?: number;
  source: "manual" | "assistant" | "pet";
  workStatus?: WorkItemStatus;
  linkedSubagentId?: string | null;
  linkedThreadId?: string | null;
  worktreePath?: string | null;
  worktreeBranch?: string | null;
  dependsOn?: string[];
  needsYou?: WorkItemNeedsYou | null;
  createdAt: number;
  updatedAt: number;
}

export interface UpsertMemoInput {
  id?: string;
  title: string;
  content?: string;
  emoji?: string | null;
  done?: boolean;
  pinned?: boolean;
  color?: MemoColor;
  remindAt?: number | null;
  repeat?: MemoRepeat;
  source?: "manual" | "assistant" | "pet";
  workStatus?: WorkItemStatus;
  linkedSubagentId?: string | null;
  linkedThreadId?: string | null;
  worktreePath?: string | null;
  worktreeBranch?: string | null;
  dependsOn?: string[];
  needsYou?: WorkItemNeedsYou | null;
}

export interface AssistantAttachment {
  kind: "image" | "file";
  path: string;
  name: string;
  dataUrl?: string;
}

export interface AssistantActionBadge {
  kind: "memo" | "timer" | "schedule" | "subagent" | "memory";
  label: string;
}

export interface AssistantMessage {
  id: string;
  role: "user" | "assistant" | "system";
  text: string;
  ts: number;
  harness?: HarnessId;
  model?: string;
  attachments?: AssistantAttachment[];
  actions?: AssistantActionBadge[];
  thinkingTrace?: AssistantThinkingTrace;
  source?: "studio" | "pet" | "schedule" | "subagent" | "memo";
}

export interface SendAssistantMessageRequest {
  text: string;
  sessionId?: string;
  attachments?: Array<{ kind: "image" | "file"; path: string; name?: string }>;
  source?: "studio" | "pet";
}

export type PetBoardTab = "schedule" | "memos" | "timer";

export type PetBoardLayoutMode = "sticky" | "overview";

export interface PetBoardState {
  visible: boolean;
  pinned: boolean;
  alwaysOnTop: boolean;
  activeTab: PetBoardTab;
  /** Percentage of the desktop showing through the background, not the content. */
  backgroundTransparency: number;
  fontScale: number;
  boardTitle: string;
  boardEmoji: string;
  layoutMode: PetBoardLayoutMode;
}

export type PetBoardOptions = Partial<Omit<PetBoardState, "activeTab">> & {
  tab?: PetBoardTab;
  panelSize?: "compact" | "standard" | "wide" | "overview";
  weatherCity?: string;
};

export const DEFAULT_PET_BOARD_STATE: Readonly<PetBoardState> = {
  visible: false,
  pinned: false,
  alwaysOnTop: true,
  activeTab: "memos",
  backgroundTransparency: 75,
  fontScale: 1,
  boardTitle: "个人便签",
  boardEmoji: "",
  layoutMode: "sticky",
};

export interface DesktopPetFocusTimerSnapshot {
  active: boolean;
  paused?: boolean;
  label?: string;
  endAt?: number;
  remainingMs?: number;
  durationMinutes?: number;
}

export interface AppSnapshot {
  hubConfig: HubConfig;
  hubStatus: HubStatus;
  accounts: WeChatAccount[];
  agentConfig: AgentConfig;
  agentState: AgentRuntimeState;
  providers: ProviderProfile[];
  harnesses: HarnessDetection[];
  memoryText: string;
  petMemoryText?: string;
  stickers: StickerEntry[];
  scheduledTasks?: ScheduledTask[];
  memos?: MemoNote[];
  assistantMessages?: AssistantMessage[];
  assistantSessions?: AssistantTopicSession[];
  lookAroundSuggestions?: LookAroundSuggestion[];
  harnessUsage?: HarnessUsageSnapshot[];
  petFocusTimer?: DesktopPetFocusTimerSnapshot | null;
  petBoardState?: PetBoardState;
  recentLogs: ActivityEvent[];
}

export interface IncomingNotificationPayload {
  threadId: string;
  peerLabel: string;
  preview: string;
  isGroup?: boolean;
  whitelisted?: boolean;
  avatarDataUrl?: string | null;
  ts?: number;
}

export interface MessageFileInfoResult {
  ok: boolean;
  filename?: string | null;
  byteLength?: number | null;
  kind?: string | null;
  contentType?: string | null;
  state?: string | null;
  cachedPath?: string | null;
  error?: string;
}

export interface MessageFileActionResult {
  ok: boolean;
  filePath?: string;
  filename?: string;
  byteLength?: number | null;
  canceled?: boolean;
  error?: string;
}

export interface StudioApi {
  // Bootstrap & state
  getSnapshot: () => Promise<AppSnapshot>;
  importLegacyBot: () => Promise<{ imported: boolean; message: string }>;

  // WeChat Hub & QR Auth
  updateHubConfig: (cfg: Partial<HubConfig>) => Promise<HubStatus>;
  startHub: () => Promise<HubStatus>;
  stopHub: () => Promise<HubStatus>;
  refreshAccounts: () => Promise<WeChatAccount[]>;
  createAccount: (alias?: string) => Promise<WeChatAccount>;
  renameAccount: (accountId: string, alias: string) => Promise<WeChatAccount[]>;
  selectAccount: (accountId: string) => Promise<HubStatus>;
  startQrLogin: (accountId: string, forceQr?: boolean) => Promise<QrLoginOperation>;
  pollQrLogin: (accountId: string, operationId: string) => Promise<QrLoginOperation>;
  cancelQrLogin: (accountId: string, operationId: string) => Promise<void>;
  logoutAccount: (accountId: string) => Promise<void>;

  // Chats & Messages
  listChats: (limit?: number) => Promise<WeChatChat[]>;
  listContacts: (search?: string) => Promise<WeChatContact[]>;
  getContactAvatar: (
    contactId: string,
    opts?: { refresh?: boolean }
  ) => Promise<{ ok: boolean; dataUrl?: string; cached?: boolean; error?: string }>;
  renameChat: (
    threadId: string,
    name: string,
    syncToWeChat?: boolean
  ) => Promise<{ ok: boolean; syncedToWeChat?: boolean; warning?: string }>;
  markChatRead: (threadId: string) => Promise<{ ok: boolean }>;
  pinChat: (threadId: string, pinned: boolean) => Promise<{ ok: boolean }>;
  muteChat: (threadId: string, muted: boolean) => Promise<{ ok: boolean }>;
  listMessages: (threadId: string, limit?: number) => Promise<WeChatMessage[]>;
  listMessagesPage: (
    threadId: string,
    opts?: { limit?: number; cursor?: string | null; search?: string }
  ) => Promise<{ items: WeChatMessage[]; nextCursor: string | null }>;
  getMessage: (messageId: string) => Promise<WeChatMessage>;
  getMessageMediaPreview: (
    threadId: string,
    messageId: string,
    kindHint?: "image" | "sticker",
    itemId?: string
  ) => Promise<{ ok: boolean; dataUrl?: string; filePath?: string; error?: string }>;
  getMessageFileInfo: (threadId: string, messageId: string) => Promise<MessageFileInfoResult>;
  openMessageFile: (
    threadId: string,
    messageId: string,
    mode?: "open" | "reveal" | "saveAs" | "copyImage" | "copyFile"
  ) => Promise<MessageFileActionResult>;
  openExternalUrl: (url: string) => Promise<{ ok: boolean }>;
  transcribeMessageVoice: (
    messageId: string
  ) => Promise<{ ok: boolean; text?: string; error?: string }>;
  sendText: (
    threadId: string,
    text: string,
    quote?: SendQuoteTarget
  ) => Promise<{ ok: boolean; id?: string }>;
  sendImageFile: (
    threadId: string,
    filePath?: string,
    quote?: SendQuoteTarget
  ) => Promise<{ ok: boolean; id?: string; filePath?: string; canceled?: boolean; error?: string }>;
  sendAttachmentFile: (
    threadId: string,
    filePath?: string
  ) => Promise<{ ok: boolean; id?: string; filePath?: string; canceled?: boolean; error?: string }>;
  getPathForFile?: (file: File) => string;
  sendClipboardImage: (
    threadId: string,
    dataUrl: string,
    filename?: string,
    quote?: SendQuoteTarget
  ) => Promise<{ ok: boolean; id?: string; error?: string }>;
  sendSticker: (threadId: string, stickerId: string) => Promise<{ ok: boolean; id?: string }>;
  generateReplyOnce: (threadId: string, promptOverride?: string) => Promise<{ ok: boolean; reply?: string; error?: string }>;
  pauseThreadAi: (threadId: string, minutes: number | "forever") => Promise<AgentConfig>;
  abortThreadTurn: (threadId: string) => Promise<{ ok: boolean; aborted: boolean }>;
  abortSubagent: (subagentId: string) => Promise<{ ok: boolean; aborted: boolean }>;

  // Harnesses & Providers (cc-switch style)
  detectHarnesses: () => Promise<HarnessDetection[]>;
  listProviders: () => Promise<ProviderProfile[]>;
  upsertProvider: (profile: Omit<ProviderProfile, "createdAt" | "updatedAt"> & { createdAt?: number }) => Promise<ProviderProfile>;
  deleteProvider: (providerId: string) => Promise<void>;
  selectHarnessProvider: (harness: HarnessId, providerId: string) => Promise<AgentConfig>;
  importLocalProviders: () => Promise<{ imported: ProviderProfile[]; notes: string[] }>;
  fetchProviderModels: (req: FetchModelsRequest) => Promise<FetchModelsResult>;
  testProvider: (providerId: string) => Promise<ProviderTestResult>;
  testImageGen: (
    override?: Partial<ImageGenConfig>
  ) => Promise<{
    ok: boolean;
    latencyMs: number;
    model: string;
    previewDataUrl?: string;
    error?: string;
  }>;

  // Agent config, Memory, Automation
  updateAgentConfig: (patch: Partial<AgentConfig>) => Promise<AgentConfig>;
  toggleAgentRunning: (running: boolean) => Promise<AgentRuntimeState>;
  getMemory: () => Promise<string>;
  saveMemory: (content: string) => Promise<{ ok: boolean }>;
  getPetMemory?: () => Promise<string>;
  savePetMemory?: (content: string) => Promise<{ ok: boolean }>;
  pickChatExportFile: () => Promise<{
    ok: boolean;
    filename?: string;
    content?: string;
    byteLength?: number;
    canceled?: boolean;
    error?: string;
  }>;
  scrapeDesktopWeChat: (req: ScrapeDesktopWeChatRequest) => Promise<ScrapeDesktopWeChatResult>;
  distillSpeakingStyle: (req: DistillStyleRequest) => Promise<DistillStyleResult>;
  listThreadMemories: () => Promise<ThreadMemoryRecord[]>;
  getThreadMemory: (threadId: string) => Promise<ThreadMemoryRecord>;
  saveThreadMemory: (
    threadId: string,
    patch: {
      manualNotes?: string;
      autoFacts?: string[];
      pinnedFacts?: string[];
      episodes?: ThreadMemoryEpisode[];
    }
  ) => Promise<ThreadMemoryRecord>;
  consolidateThreadMemory: (
    threadId: string,
    opts?: { rotateSession?: boolean }
  ) => Promise<ConsolidateMemoryResult>;
  compactThreadMemory: (threadId: string) => Promise<CompactMemoryResult>;
  deleteThreadMemory: (threadId: string) => Promise<{ ok: boolean }>;
  listMemoryHistory: (scope: string) => Promise<MemoryHistoryRow[]>;
  undoMemoryHistory: (scope: string, rowId: string) => Promise<UndoMemoryHistoryResult>;
  resetSession: (threadId?: string) => Promise<void>;
  listScheduledTasks: () => Promise<ScheduledTask[]>;
  upsertScheduledTask: (input: UpsertScheduledTaskInput) => Promise<ScheduledTask>;
  toggleScheduledTask: (taskId: string, enabled: boolean) => Promise<ScheduledTask | null>;
  deleteScheduledTask: (taskId: string) => Promise<{ ok: boolean }>;
  runScheduledTaskNow: (taskId: string) => Promise<{ ok: boolean; summary?: string; error?: string }>;
  triggerProactiveNow: (threadId: string, dryRun?: boolean) => Promise<{ ok: boolean; preview?: string; error?: string }>;
  checkMomentsNow: (dryRun?: boolean) => Promise<{ ok: boolean; summary: string }>;
  listMoments: (limit?: number) => Promise<WeChatMoment[]>;
  getMomentMediaPreview: (
    postId: string,
    index: number
  ) => Promise<{ ok: boolean; dataUrl?: string; error?: string }>;
  likeMoment: (postId: string) => Promise<{ ok: boolean }>;
  commentMoment: (
    postId: string,
    text: string,
    replyToCommentId?: string
  ) => Promise<{ ok: boolean }>;
  syncStickers: () => Promise<StickerEntry[]>;
  updateStickerMeta: (
    stickerId: string,
    patch: { meaning?: string; tags?: string[] }
  ) => Promise<StickerEntry[]>;
  importLocalSticker: (
    filePath?: string
  ) => Promise<{
    ok: boolean;
    sticker?: StickerEntry;
    canceled?: boolean;
    error?: string;
  }>;
  removeSticker: (stickerId: string) => Promise<StickerEntry[]>;
  setOpenAtLogin: (enabled: boolean) => Promise<{ ok: boolean; openAtLogin: boolean }>;
  checkMacPermissions: () => Promise<MacPermissionsStatus>;
  requestMacPermission: (
    kind: "screen" | "accessibility" | "fullDisk" | "automation"
  ) => Promise<MacPermissionsStatus>;
  testNotification: () => Promise<{ ok: boolean }>;
  testDesktopPetEffect: (
    effect?: "reminder" | "message" | "happy" | "working" | DesktopPetActionId
  ) => Promise<{ ok: boolean }>;
  startDesktopPetTimer: (
    minutes: number,
    label?: string
  ) => Promise<{ ok: boolean; active: boolean; paused?: boolean; endAt?: number; remainingMs?: number; label?: string }>;
  pauseDesktopPetTimer: () => Promise<DesktopPetFocusTimerSnapshot>;
  extendDesktopPetTimer: (deltaMinutes: number) => Promise<DesktopPetFocusTimerSnapshot>;
  getPetFocusTimer: () => Promise<DesktopPetFocusTimerSnapshot>;
  captureOwnWindow: (target?: "main" | "desktopPet" | "petBoard") => Promise<OwnWindowCaptureResult>;
  openPetBoard: (opts?: {
    tab?: PetBoardTab;
    pinned?: boolean;
    toggle?: boolean;
  }) => Promise<PetBoardState>;
  setPetBoardOptions: (patch: PetBoardOptions) => Promise<PetBoardState>;
  resetDesktopPetPosition: () => Promise<{ ok: boolean }>;
  getCliMonitorStatus?: () => Promise<{
    hooks: CliHookInstallStatus;
    sessions: CliMonitorSession[];
  }>;
  installCliMonitorHooks?: () => Promise<{ ok: boolean; hooks: CliHookInstallStatus }>;
  uninstallCliMonitorHooks?: () => Promise<{ ok: boolean; hooks: CliHookInstallStatus }>;
  testCliMonitorStars?: () => Promise<{ ok: boolean }>;
  previewCliMonitorSound?: (
    preset?: CliMonitorSoundPreset,
    state?: "ready" | "waiting"
  ) => Promise<{ ok: boolean }>;
  dismissCliMonitorSession?: (id: string) => Promise<{ ok: boolean }>;

  // Local Full-Access Personal Assistant (independent of WeChat)
  listAssistantSessions: () => Promise<AssistantTopicSession[]>;
  createAssistantSession: (title?: string) => Promise<AssistantTopicSession>;
  renameAssistantSession: (
    sessionId: string,
    title: string
  ) => Promise<AssistantTopicSession | null>;
  deleteAssistantSession: (sessionId: string) => Promise<{ ok: boolean }>;
  forkAssistantSession: (
    fromSessionId: string,
    upToMessageId: string,
    title?: string
  ) => Promise<{
    ok: boolean;
    session?: AssistantTopicSession;
    messages?: AssistantMessage[];
    error?: string;
  }>;
  rewindAssistantMessage: (
    sessionId: string,
    messageId: string
  ) => Promise<{
    ok: boolean;
    rewoundText?: string;
    messages?: AssistantMessage[];
    error?: string;
  }>;
  listAssistantMessages: (sessionId?: string) => Promise<AssistantMessage[]>;
  sendAssistantMessage: (req: SendAssistantMessageRequest) => Promise<{
    ok: boolean;
    userMessage?: AssistantMessage;
    replyMessage?: AssistantMessage;
    error?: string;
  }>;
  clearAssistantHistory: (sessionId?: string) => Promise<{ ok: boolean }>;
  abortAssistantTurn: (sessionId?: string) => Promise<{ ok: boolean; aborted: boolean }>;
  pickAssistantAttachments: () => Promise<{
    ok: boolean;
    attachments?: AssistantAttachment[];
    canceled?: boolean;
    error?: string;
  }>;
  saveAssistantClipboardImage: (
    dataUrl: string,
    filename?: string
  ) => Promise<{ ok: boolean; attachment?: AssistantAttachment; error?: string }>;
  openLocalFile: (filePath: string, reveal?: boolean) => Promise<{ ok: boolean; error?: string }>;
  copyImage: (input: {
    filePath?: string | null;
    dataUrl?: string | null;
  }) => Promise<{ ok: boolean; error?: string }>;
  copyLocalFile: (filePath: string) => Promise<{ ok: boolean; error?: string }>;
  saveLocalFileAs: (input: {
    filePath?: string | null;
    dataUrl?: string | null;
    defaultName?: string | null;
  }) => Promise<{ ok: boolean; filePath?: string; canceled?: boolean; error?: string }>;

  // macOS-style Memos & Unified Work-Items
  listMemos: () => Promise<MemoNote[]>;
  upsertMemo: (input: UpsertMemoInput) => Promise<MemoNote>;
  toggleMemoDone: (id: string, done?: boolean) => Promise<MemoNote | null>;
  snoozeMemo: (id: string, minutes: number) => Promise<MemoNote | null>;
  deleteMemo: (id: string) => Promise<{ ok: boolean }>;
  reorderMemos: (orderedIds: string[]) => Promise<MemoNote[]>;
  dispatchMemoAsTask: (
    memoId: string,
    opts?: { repoPath?: string; useWorktree?: boolean }
  ) => Promise<{ ok: boolean; subId?: string; memo?: MemoNote; error?: string }>;
  answerNeedsYou: (
    memoId: string,
    answer: string
  ) => Promise<{ ok: boolean; subId?: string; memo?: MemoNote; error?: string }>;
  followUpSubagent: (
    subId: string,
    prompt: string
  ) => Promise<{ ok: boolean; subId?: string; error?: string }>;

  // Live Quota Usage & Read-Only Look-Around Suggestions
  getHarnessUsage: (forceRefresh?: boolean) => Promise<HarnessUsageSnapshot[]>;
  runLookAround: () => Promise<LookAroundSuggestion[]>;
  dismissLookAroundSuggestion: (id: string) => Promise<LookAroundSuggestion[]>;
  pickWallpaperImage: (
    filePath?: string
  ) => Promise<{ ok: boolean; file?: string; dataUrl?: string; canceled?: boolean; error?: string }>;
  clearWallpaperImage: () => Promise<{ ok: boolean; agentConfig?: AgentConfig }>;
  getCustomAssetDataUrl: (
    filename: string
  ) => Promise<{ ok: boolean; dataUrl?: string; error?: string }>;
  pickCustomPetImage: (
    filePath?: string
  ) => Promise<{ ok: boolean; file?: string; dataUrl?: string; canceled?: boolean; error?: string }>;
  generateCustomPetImage: (
    prompt: string
  ) => Promise<{ ok: boolean; file?: string; dataUrl?: string; error?: string }>;
  saveCustomDesktopPet: (input: {
    id?: string;
    name: string;
    description?: string;
    idleImageFile: string;
    happyImageFile?: string | null;
    sleepImageFile?: string | null;
    patLines?: string[];
    selectAfterSave?: boolean;
  }) => Promise<{
    ok: boolean;
    pet?: CustomDesktopPetItem;
    agentConfig?: AgentConfig;
    error?: string;
  }>;
  deleteCustomDesktopPet: (
    petId: string
  ) => Promise<{ ok: boolean; agentConfig?: AgentConfig; error?: string }>;
  checkStickerDns: () => Promise<StickerDnsDiagnosticResult>;
  openDataDir: () => Promise<{ ok: boolean; path: string }>;
  reportActiveView: (state: { tab: string; threadId: string | null }) => void;
  setDockBadge: (count: number) => void;
  openLogsDir: () => Promise<{ ok: boolean; path: string }>;
  clearRecentLogs: () => Promise<{ ok: boolean }>;
  exportDiagnostics: () => Promise<{
    ok: boolean;
    filePath?: string;
    canceled?: boolean;
    error?: string;
  }>;

  // Owner-only Context & Memory Telemetry Inspector
  listContextTelemetry: () => Promise<ContextTelemetrySummary[]>;
  getContextTelemetry: (threadId: string) => Promise<ContextTelemetryDetail>;

  // Push subscriptions from Electron main -> renderer
  onActivity: (cb: (event: ActivityEvent) => void) => () => void;
  onStateChanged: (cb: (patch: Partial<AppSnapshot>) => void) => () => void;
  onMessageCommitted: (cb: (payload: { threadId: string; messageId: string }) => void) => () => void;
  onNavigateToThread: (cb: (threadId: string) => void) => () => void;
  onNavigateToAssistant: (cb: () => void) => () => void;
  onOpenPetPersona?: (cb: () => void) => () => void;
  onOpenSettings: (cb: (section: string) => void) => () => void;
  onOpenSubagentDrawer: (cb: () => void) => () => void;
  onIncomingNotification: (cb: (payload: IncomingNotificationPayload) => void) => () => void;
}

declare global {
  interface Window {
    studio: StudioApi;
  }
}
