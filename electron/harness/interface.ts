import type {
  AssistantPlanStep,
  FetchModelsRequest,
  FetchModelsResult,
  HarnessDetection,
  HarnessId,
  ImageGenConfig,
  ProviderProfile,
  ProviderTestResult,
  SandboxMode,
} from "../../shared/types.js";

export interface HarnessRunRequest {
  provider: ProviderProfile;
  workspaceDir: string;
  prompt: string;
  sessionId?: string | null;
  imagePaths?: string[];
  sandboxMode: SandboxMode;
  networkAccess: boolean;
  timeoutMs: number;
  ephemeral?: boolean;
  /**
   * When false, resume failure throws to caller instead of silently retrying
   * a fresh CLI session with the bare resumed prompt (prevents persona-less amnesia).
   */
  allowInternalResumeFallback?: boolean;
  isolateCodingInstructions?: boolean;
  systemPromptOverride?: string;
  extraEnv?: Record<string, string>;
  signal?: AbortSignal;
  onProgress?: (event: {
    kind: "status" | "thinking" | "search" | "command" | "tool" | "plan" | "text" | "error";
    label: string;
    detail?: string;
    itemId?: string;
    done?: boolean;
    plan?: AssistantPlanStep[];
  }) => void;
}

export interface HarnessTokenUsage {
  /** Total prompt/context tokens seen on this turn (including cached prefix tokens) */
  contextTokens: number;
  /** Explicitly reported cache-read tokens (0 preserved when reported; undefined if unreported) */
  cachedTokens?: number;
  /** Explicitly reported cache-creation tokens (e.g. Claude cache_creation_input_tokens) */
  cacheCreationTokens?: number;
  /** Explicitly computed non-cached input tokens (undefined if cache reporting unavailable) */
  nonCachedInputTokens?: number;
  outputTokens?: number;
  contextWindow?: number;
  reported?: boolean;
}

export interface HarnessRunResult {
  reply: string;
  sessionId: string | null;
  elapsedMs: number;
  harness: HarnessId;
  usage?: HarnessTokenUsage;
}

export interface IHarnessRunner {
  readonly harness: HarnessId;
  detect(): Promise<HarnessDetection>;
  run(req: HarnessRunRequest): Promise<HarnessRunResult>;
}

export interface IProviderManager {
  listProviders(): ProviderProfile[];
  getProvider(id: string): ProviderProfile | undefined;
  getActiveProvider(harness: HarnessId, activeIds: Record<HarnessId, string>): ProviderProfile;
  upsertProvider(
    profile: Omit<ProviderProfile, "createdAt" | "updatedAt"> & { createdAt?: number }
  ): ProviderProfile;
  deleteProvider(id: string): void;
  detectAll(): Promise<HarnessDetection[]>;
  importFromLocalSystem(): Promise<{ imported: ProviderProfile[]; notes: string[] }>;
  fetchModels(req: FetchModelsRequest): Promise<FetchModelsResult>;
  runWithHarness(
    harness: HarnessId,
    activeIds: Record<HarnessId, string>,
    req: Omit<HarnessRunRequest, "provider"> & {
      providerIdOverride?: string;
      modelOverride?: string;
      reasoningEffortOverride?: "low" | "medium" | "high" | "xhigh";
      fallbackOnRateLimit?: boolean;
      fallbackPrompt?: string;
      onRateLimit?: (info: { harness: HarnessId; providerId: string; message: string }) => void;
      onFallback?: (info: {
        harness: HarnessId;
        fromProvider: string;
        toProvider: string;
        reason: string;
      }) => void;
    }
  ): Promise<HarnessRunResult>;
  testProvider(providerId: string, workspaceDir: string): Promise<ProviderTestResult>;
}

export interface IImageGenService {
  ensureToolScript(
    toolDir: string,
    imageGenCfg: ImageGenConfig,
    activeCodexProvider?: ProviderProfile
  ): Promise<string>;
}
