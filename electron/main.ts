import { randomUUID } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { app, BrowserWindow, ipcMain, shell } from "electron";
import type {
  ActivityEvent,
  AgentConfig,
  AppSnapshot,
  FetchModelsRequest,
  HarnessDetection,
  HarnessId,
  HubConfig,
  ProviderProfile,
  WeChatAccount,
} from "../shared/types.js";
import { AgentEngine } from "./agent/index.js";
import { ImageGenService, ProviderManager } from "./harness/index.js";
import { AppStore } from "./store/app-store.js";
import { HubManager } from "./wechat/index.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST_RENDERER_HTML = path.resolve(__dirname, "../../dist/index.html");
const PRELOAD_PATH = path.resolve(__dirname, "./preload.cjs");

const MAX_RECENT_LOGS = 250;

let mainWindow: BrowserWindow | null = null;
let store: AppStore;
let hubManager: HubManager;
let providerManager: ProviderManager;
let imageGenService: ImageGenService;
let agentEngine: AgentEngine;

let cachedAccounts: WeChatAccount[] = [];
let cachedHarnesses: HarnessDetection[] = [];
const recentLogs: ActivityEvent[] = [];

function pushToRenderer(channel: string, payload: unknown): void {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  mainWindow.webContents.send(channel, payload);
}

function emitActivity(
  level: ActivityEvent["level"],
  category: ActivityEvent["category"],
  title: string,
  detail?: string,
  extra?: Partial<ActivityEvent>
): void {
  const evt: ActivityEvent = {
    id: randomUUID(),
    ts: new Date().toISOString(),
    level,
    category,
    title,
    detail,
    ...extra,
  };
  recordActivity(evt);
}

function recordActivity(evt: ActivityEvent): void {
  recentLogs.push(evt);
  if (recentLogs.length > MAX_RECENT_LOGS) {
    recentLogs.splice(0, recentLogs.length - MAX_RECENT_LOGS);
  }
  pushToRenderer("studio:activity", evt);
}

function emitState(patch: Partial<AppSnapshot>): void {
  pushToRenderer("studio:stateChanged", patch);
}

function requireClientAndAccount(): {
  client: NonNullable<ReturnType<HubManager["getClient"]>>;
  accountId: string;
} {
  const client = hubManager.getClient();
  if (!client) {
    throw new Error("WeChat Hub 尚未连接，请先启动内置引擎或连接现有 Hub。");
  }
  const accountId = hubManager.getActiveAccountId();
  if (!accountId) {
    throw new Error("当前没有选中的微信账号，请先在账号弹窗中扫码登录或选择账号。");
  }
  return { client, accountId };
}

async function refreshAccountsInternal(): Promise<WeChatAccount[]> {
  const client = hubManager.getClient();
  if (!client) {
    cachedAccounts = [];
    emitState({ accounts: [] });
    return [];
  }
  try {
    const rawAccounts = await client.listAccounts();
    const customAliases = store.getAgentConfig().accountAliases || {};
    const accounts = rawAccounts.map((acc) => {
      const custom = customAliases[acc.id]?.trim();
      return custom ? { ...acc, alias: custom } : acc;
    });
    cachedAccounts = accounts;
    const current = hubManager.getActiveAccountId();
    if (!current || !accounts.some((a) => a.id === current)) {
      const preferred = accounts.find((a) => a.authenticated) || accounts[0] || null;
      hubManager.setActiveAccountId(preferred ? preferred.id : null);
    }
    emitState({ accounts, hubStatus: hubManager.getStatus() });
    return accounts;
  } catch (err) {
    emitActivity("warn", "hub", "刷新微信账号列表失败", err instanceof Error ? err.message : String(err));
    return cachedAccounts;
  }
}

async function buildSnapshot(): Promise<AppSnapshot> {
  return {
    hubConfig: store.getHubConfig(),
    hubStatus: hubManager.getStatus(),
    accounts: cachedAccounts,
    agentConfig: store.getAgentConfig(),
    agentState: agentEngine.getRuntimeState(),
    providers: providerManager.listProviders(),
    harnesses: cachedHarnesses,
    memoryText: store.getMemory(),
    stickers: agentEngine.listStickers(),
    recentLogs: recentLogs.slice(-150),
  };
}

function createWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1320,
    height: 860,
    minWidth: 1024,
    minHeight: 680,
    title: "WeChat Agent Studio",
    backgroundColor: "#0D0E11",
    titleBarStyle: process.platform === "darwin" ? "hiddenInset" : "default",
    trafficLightPosition: process.platform === "darwin" ? { x: 14, y: 13 } : undefined,
    webPreferences: {
      preload: PRELOAD_PATH,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) {
      void shell.openExternal(url);
    }
    return { action: "deny" };
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    void win.loadURL(devUrl);
  } else {
    void win.loadFile(DIST_RENDERER_HTML);
  }

  win.on("closed", () => {
    if (mainWindow === win) mainWindow = null;
  });

  return win;
}

function registerIpcHandlers(): void {
  // Bootstrap & state
  ipcMain.handle("studio:getSnapshot", async () => {
    if (!cachedHarnesses.length) {
      cachedHarnesses = await providerManager.detectAll().catch(() => []);
    }
    if (hubManager.getClient()) {
      await refreshAccountsInternal();
    }
    return buildSnapshot();
  });

  ipcMain.handle("studio:importLegacyBot", async () => {
    const res = await store.importLegacyBot();
    agentEngine.reloadPersistedState();
    emitActivity(res.imported ? "success" : "info", "system", "导入旧版 Bot 配置", res.message);
    emitState({
      agentConfig: store.getAgentConfig(),
      memoryText: store.getMemory(),
      stickers: agentEngine.listStickers(),
      hubStatus: hubManager.getStatus(),
    });
    return res;
  });

  // WeChat Hub & QR Auth
  ipcMain.handle("studio:updateHubConfig", async (_e, patch: Partial<HubConfig>) => {
    const wasRunning = agentEngine.getRuntimeState().running;
    if (wasRunning) await agentEngine.stop();
    const status = await hubManager.updateConfig(patch);
    await refreshAccountsInternal();
    if (wasRunning && status.healthy) {
      await agentEngine.start();
    }
    emitState({
      hubConfig: store.getHubConfig(),
      hubStatus: hubManager.getStatus(),
      accounts: cachedAccounts,
      agentState: agentEngine.getRuntimeState(),
    });
    return hubManager.getStatus();
  });

  ipcMain.handle("studio:startHub", async () => {
    const status = await hubManager.start();
    await refreshAccountsInternal();
    if (status.healthy && store.getAgentConfig().autoReplyEnabled && !agentEngine.getRuntimeState().running) {
      await agentEngine.start();
    }
    emitState({
      hubStatus: hubManager.getStatus(),
      accounts: cachedAccounts,
      agentState: agentEngine.getRuntimeState(),
    });
    return hubManager.getStatus();
  });

  ipcMain.handle("studio:stopHub", async () => {
    if (agentEngine.getRuntimeState().running) {
      await agentEngine.stop();
    }
    await hubManager.stop();
    cachedAccounts = [];
    const status = hubManager.getStatus();
    emitState({
      hubStatus: status,
      accounts: [],
      agentState: agentEngine.getRuntimeState(),
    });
    return status;
  });

  ipcMain.handle("studio:refreshAccounts", async () => refreshAccountsInternal());

  ipcMain.handle("studio:createAccount", async (_e, alias?: string) => {
    const client = hubManager.getClient();
    if (!client) throw new Error("Hub 未运行，无法创建微信账号槽位。");
    const acc = await client.createAccount(alias);
    hubManager.setActiveAccountId(acc.id);
    await refreshAccountsInternal();
    emitActivity("success", "hub", `已创建账号槽位 ${acc.alias || acc.id}`);
    return acc;
  });

  ipcMain.handle("studio:selectAccount", async (_e, accountId: string) => {
    const wasRunning = agentEngine.getRuntimeState().running;
    if (wasRunning) await agentEngine.stop();
    hubManager.setActiveAccountId(accountId);
    if (wasRunning) await agentEngine.start();
    const status = hubManager.getStatus();
    emitState({ hubStatus: status, agentState: agentEngine.getRuntimeState() });
    return status;
  });

  ipcMain.handle("studio:renameAccount", async (_e, accountId: string, alias: string) => {
    const cleanId = String(accountId || "").trim();
    const cleanAlias = String(alias || "").trim();
    if (!cleanId) throw new Error("账号 ID 不能为空");

    const cur = store.getAgentConfig();
    const nextAliases: Record<string, string> = { ...(cur.accountAliases || {}) };
    if (cleanAlias) {
      nextAliases[cleanId] = cleanAlias;
    } else {
      delete nextAliases[cleanId];
    }
    const nextCfg = store.updateAgentConfig({ accountAliases: nextAliases });
    emitState({ agentConfig: nextCfg });

    const client = hubManager.getClient();
    if (client && cleanAlias) {
      try {
        await client.renameAccount(cleanId, cleanAlias);
      } catch {
        // Hub alias may restrict charset (e.g. ASCII slug); local accountAliases still applies cleanly.
      }
    }

    const updated = await refreshAccountsInternal();
    emitActivity(
      "success",
      "hub",
      cleanAlias ? `已重命名登录账号：${cleanAlias}` : "已恢复账号默认名称",
      cleanId
    );
    return updated;
  });

  ipcMain.handle("studio:startQrLogin", async (_e, accountId: string, forceQr?: boolean) => {
    const client = hubManager.getClient();
    if (!client) throw new Error("Hub 未运行，无法发起扫码登录。");
    emitActivity("info", "hub", "发起微信扫码登录", accountId);
    return client.startLogin(accountId, forceQr);
  });

  ipcMain.handle("studio:pollQrLogin", async (_e, accountId: string, operationId: string) => {
    const client = hubManager.getClient();
    if (!client) throw new Error("Hub 未运行");
    const op = await client.pollLogin(accountId, operationId);
    if (op.state === "completed" || op.state === "succeeded") {
      hubManager.setActiveAccountId(accountId);
      await refreshAccountsInternal();
      emitActivity("success", "hub", "微信扫码登录成功", accountId);
    }
    return op;
  });

  ipcMain.handle("studio:cancelQrLogin", async (_e, accountId: string, operationId: string) => {
    const client = hubManager.getClient();
    if (!client) return;
    await client.cancelLogin(accountId, operationId);
  });

  ipcMain.handle("studio:logoutAccount", async (_e, accountId: string) => {
    const client = hubManager.getClient();
    if (!client) throw new Error("Hub 未运行");
    await client.logoutLocal(accountId);
    await refreshAccountsInternal();
    emitActivity("info", "hub", "已退出微信登录（本地保留历史）", accountId);
  });

  // Chats & Messages
  ipcMain.handle("studio:listChats", async (_e, limit = 60) => {
    const client = hubManager.getClient();
    const accountId = hubManager.getActiveAccountId();
    if (!client || !accountId) return [];
    return client.listChats(accountId, limit);
  });

  ipcMain.handle("studio:listContacts", async (_e, search?: string) => {
    const client = hubManager.getClient();
    const accountId = hubManager.getActiveAccountId();
    if (!client || !accountId) return [];
    return client.listContacts(accountId, search);
  });

  ipcMain.handle("studio:renameChat", async (_e, threadId: string, name: string, syncToWeChat = false) => {
    const cleanId = String(threadId || "").trim();
    const cleanName = String(name || "").trim();
    if (!cleanId) throw new Error("会话 ID 不能为空");

    const current = store.getAgentConfig();
    const nextAliases: Record<string, string> = { ...(current.threadAliases || {}) };
    if (cleanName) {
      nextAliases[cleanId] = cleanName;
    } else {
      delete nextAliases[cleanId];
    }
    const nextCfg = store.updateAgentConfig({ threadAliases: nextAliases });
    emitState({ agentConfig: nextCfg });

    let syncedToWeChat = false;
    let warning: string | undefined;
    if (syncToWeChat) {
      try {
        const { client, accountId } = requireClientAndAccount();
        await client.setWeChatRemark(accountId, cleanId, cleanName);
        syncedToWeChat = true;
      } catch (err) {
        warning = err instanceof Error ? err.message : String(err);
      }
    }

    emitActivity(
      warning ? "warn" : "success",
      "chat",
      cleanName ? `已重命名会话：${cleanName}` : "已恢复会话默认名称",
      warning ? `本地已保存，同步微信备注失败：${warning}` : syncedToWeChat ? "已同步更新微信备注" : undefined,
      { threadId: cleanId }
    );
    return { ok: true, syncedToWeChat, warning };
  });

  ipcMain.handle("studio:markChatRead", async (_e, threadId: string) => {
    const cleanId = String(threadId || "").trim();
    if (!cleanId) return { ok: false };
    const client = hubManager.getClient();
    const accountId = hubManager.getActiveAccountId();
    if (!client || !accountId) return { ok: false };
    await client.markChatRead(accountId, cleanId);
    return { ok: true };
  });

  ipcMain.handle("studio:listMessages", async (_e, threadId: string, limit = 50) => {
    const { client, accountId } = requireClientAndAccount();
    return client.listMessages(accountId, threadId, limit);
  });

  ipcMain.handle("studio:sendText", async (_e, threadId: string, text: string) => {
    const { client, accountId } = requireClientAndAccount();
    const res = await client.sendText(accountId, threadId, text, `studio-manual-${randomUUID()}`);
    void client.markChatRead(accountId, threadId).catch(() => {});
    emitActivity("success", "chat", "手动发送消息", text.slice(0, 60), { threadId });
    return { ok: true, id: res.id };
  });

  ipcMain.handle("studio:sendSticker", async (_e, threadId: string, stickerId: string) => {
    const { client, accountId } = requireClientAndAccount();
    const res = await client.sendSticker(accountId, threadId, stickerId, `studio-sticker-${randomUUID()}`);
    void client.markChatRead(accountId, threadId).catch(() => {});
    emitActivity("success", "sticker", "发送表情包", stickerId, { threadId });
    return { ok: true, id: res.id };
  });

  ipcMain.handle("studio:generateReplyOnce", async (_e, threadId: string, promptOverride?: string) => {
    return agentEngine.generateReplyOnce(threadId, promptOverride);
  });

  // Harnesses & Providers
  ipcMain.handle("studio:detectHarnesses", async () => {
    cachedHarnesses = await providerManager.detectAll();
    emitState({ harnesses: cachedHarnesses });
    return cachedHarnesses;
  });

  ipcMain.handle("studio:listProviders", async () => providerManager.listProviders());

  ipcMain.handle(
    "studio:upsertProvider",
    async (_e, profile: Omit<ProviderProfile, "createdAt" | "updatedAt"> & { createdAt?: number }) => {
      const saved = providerManager.upsertProvider(profile);
      emitActivity("success", "harness", `已保存 ${saved.harness} Provider：${saved.name}`);
      emitState({ providers: providerManager.listProviders(), agentState: agentEngine.getRuntimeState() });
      return saved;
    }
  );

  ipcMain.handle("studio:deleteProvider", async (_e, providerId: string) => {
    providerManager.deleteProvider(providerId);
    emitActivity("info", "harness", "已删除 Provider", providerId);
    emitState({ providers: providerManager.listProviders(), agentState: agentEngine.getRuntimeState() });
  });

  ipcMain.handle("studio:selectHarnessProvider", async (_e, harness: HarnessId, providerId: string) => {
    const current = store.getAgentConfig();
    const next = store.updateAgentConfig({
      activeHarness: harness,
      activeProviderIds: {
        ...current.activeProviderIds,
        [harness]: providerId,
      },
    });
    const prov = providerManager.getProvider(providerId);
    emitActivity("success", "harness", `已切换默认引擎 → ${harness} (${prov?.name || providerId})`, undefined, {
      harness,
    });
    emitState({ agentConfig: next, agentState: agentEngine.getRuntimeState() });
    return next;
  });

  ipcMain.handle("studio:importLocalProviders", async () => {
    const res = await providerManager.importFromLocalSystem();
    emitActivity("success", "harness", `已从本机导入 ${res.imported.length} 套配置`, res.notes.join("；"));
    emitState({ providers: providerManager.listProviders() });
    return res;
  });

  ipcMain.handle("studio:fetchProviderModels", async (_e, req: FetchModelsRequest) => {
    const res = await providerManager.fetchModels(req);
    if (res.ok) {
      emitActivity(
        "success",
        "harness",
        `已拉取 ${req.harness} 模型列表 (${res.models.length} 个)`,
        res.source
      );
      if (req.providerId) {
        emitState({ providers: providerManager.listProviders() });
      }
    } else {
      emitActivity("warn", "harness", `拉取 ${req.harness} 模型列表失败`, res.error);
    }
    return res;
  });

  ipcMain.handle("studio:testProvider", async (_e, providerId: string) => {
    const prov = providerManager.getProvider(providerId);
    emitActivity("info", "harness", `正在测速：${prov?.name || providerId}`);
    const res = await providerManager.testProvider(providerId, store.workspaceDir);
    emitActivity(
      res.ok ? "success" : "error",
      "harness",
      res.ok ? `测速通过 (${res.latencyMs}ms)` : `测速失败 (${res.latencyMs}ms)`,
      res.ok ? res.replyPreview : res.error
    );
    return res;
  });

  // Agent config, Memory, Automation
  ipcMain.handle("studio:updateAgentConfig", async (_e, patch: Partial<AgentConfig>) => {
    const next = store.updateAgentConfig(patch);
    emitState({ agentConfig: next, agentState: agentEngine.getRuntimeState() });
    return next;
  });

  ipcMain.handle("studio:toggleAgentRunning", async (_e, running: boolean) => {
    store.updateAgentConfig({ autoReplyEnabled: running });
    if (running) {
      await agentEngine.start();
    } else {
      await agentEngine.stop();
    }
    const state = agentEngine.getRuntimeState();
    emitState({ agentConfig: store.getAgentConfig(), agentState: state });
    return state;
  });

  ipcMain.handle("studio:getMemory", async () => store.getMemory());

  ipcMain.handle("studio:saveMemory", async (_e, content: string) => {
    store.saveMemory(content);
    emitActivity("success", "system", "全局记忆已保存并热同步");
    emitState({ memoryText: store.getMemory() });
    return { ok: true };
  });

  ipcMain.handle("studio:resetSession", async (_e, threadId?: string) => {
    await agentEngine.resetSession(threadId);
    emitActivity("info", "chat", threadId ? "已清空该会话短期记忆" : "已清空全部短期会话记忆", threadId, {
      threadId,
    });
    emitState({ agentState: agentEngine.getRuntimeState() });
  });

  ipcMain.handle("studio:triggerProactiveNow", async (_e, threadId: string, dryRun?: boolean) => {
    return agentEngine.triggerProactiveNow(threadId, dryRun);
  });

  ipcMain.handle("studio:checkMomentsNow", async (_e, dryRun?: boolean) => {
    return agentEngine.checkMomentsNow(dryRun);
  });

  ipcMain.handle("studio:listMoments", async (_e, limit = 15) => {
    const client = hubManager.getClient();
    const accountId = hubManager.getActiveAccountId();
    if (!client || !accountId) return [];
    return client.listMoments(accountId, limit);
  });

  ipcMain.handle("studio:likeMoment", async (_e, postId: string) => {
    const { client, accountId } = requireClientAndAccount();
    await client.likeMoment(accountId, postId);
    emitActivity("success", "moments", "已点赞朋友圈", postId);
    return { ok: true };
  });

  ipcMain.handle("studio:commentMoment", async (_e, postId: string, text: string) => {
    const { client, accountId } = requireClientAndAccount();
    await client.commentMoment(accountId, postId, text, `studio-mom-${randomUUID()}`);
    emitActivity("success", "moments", "已评论朋友圈", text);
    return { ok: true };
  });

  ipcMain.handle("studio:syncStickers", async () => {
    const stickers = await agentEngine.syncStickers();
    emitState({ stickers, agentState: agentEngine.getRuntimeState() });
    return stickers;
  });
}

async function bootstrapServices(): Promise<void> {
  store = new AppStore();

  hubManager = new HubManager({
    store,
    onStatusChange: (status) => {
      emitState({ hubStatus: status });
    },
    onLog: (level, message) => {
      emitActivity(level === "error" ? "error" : level === "warn" ? "warn" : "info", "hub", message);
    },
  });

  providerManager = new ProviderManager({
    isolatedRoot: path.join(store.baseDir, "isolated"),
    loadProviders: () => store.listProviders(),
    saveProviders: (list) => {
      store.saveProviders(list);
    },
  });

  imageGenService = new ImageGenService();

  agentEngine = new AgentEngine({
    hubManager,
    providerManager,
    imageGenService,
    storeDir: store.baseDir,
    workspaceDir: store.workspaceDir,
    getConfig: () => store.getAgentConfig(),
    onActivity: (evt) => recordActivity(evt),
    onStateChanged: (patch) => emitState(patch),
    onMessageCommitted: (payload) => pushToRenderer("studio:messageCommitted", payload),
  });

  registerIpcHandlers();

  // Background non-blocking startup checks
  void providerManager
    .detectAll()
    .then((detected) => {
      cachedHarnesses = detected;
      emitState({ harnesses: detected });
    })
    .catch(() => {});

  void hubManager
    .start()
    .then(async (status) => {
      await refreshAccountsInternal();
      emitState({ hubStatus: hubManager.getStatus(), accounts: cachedAccounts });
      if (status.healthy && store.getAgentConfig().autoReplyEnabled) {
        await agentEngine.start();
        emitState({ agentState: agentEngine.getRuntimeState() });
      }
    })
    .catch((err) => {
      emitActivity("warn", "hub", "启动时连接 Hub 失败（可点击账号管理切换或扫码）", String(err));
    });
}

app.setName("WeChat Agent Studio");

app.whenReady().then(async () => {
  await bootstrapServices();
  mainWindow = createWindow();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      mainWindow = createWindow();
    }
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});

let shuttingDown = false;
app.on("before-quit", (event) => {
  if (shuttingDown) return;
  shuttingDown = true;
  event.preventDefault();
  Promise.allSettled([agentEngine?.stop(), hubManager?.stop()])
    .catch(() => {})
    .finally(() => {
      app.exit(0);
    });
});
