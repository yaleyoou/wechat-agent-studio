import { spawn, type ChildProcess } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { HubConfig, HubStatus, WeChatAccount } from "../../shared/types.js";
import type { AppStore } from "../store/app-store.js";
import type { IHubManager, IWeChatClient } from "./interface.js";
import { WeChatClient } from "./wechat-client.js";

export interface HubManagerOptions {
  store: AppStore;
  repoRoot?: string;
  onStatusChange?: (status: HubStatus) => void;
  onLog?: (level: "info" | "warn" | "error" | "success", title: string, detail?: string) => void;
}

function expandHome(filePath: string): string {
  const trimmed = filePath.trim();
  if (trimmed === "~") return os.homedir();
  if (trimmed.startsWith("~/") || trimmed.startsWith(`~${path.sep}`)) {
    return path.join(os.homedir(), trimmed.slice(2));
  }
  return trimmed;
}

function isExecutableFile(candidate: string): boolean {
  try {
    const stat = fs.statSync(candidate);
    if (!stat.isFile()) return false;
    fs.accessSync(candidate, fs.constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

function discoverRepoRoot(): string {
  const startDir = path.dirname(fileURLToPath(import.meta.url));
  let cur = startDir;
  for (let depth = 0; depth < 6; depth++) {
    if (
      fs.existsSync(path.join(cur, "resources", "bin")) ||
      fs.existsSync(path.join(cur, "package.json"))
    ) {
      return cur;
    }
    const parent = path.dirname(cur);
    if (parent === cur) break;
    cur = parent;
  }
  return path.resolve(startDir, "..", "..");
}

function ensurePrivateDir(dirPath: string): void {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true, mode: 0o700 });
  }
  try {
    fs.chmodSync(dirPath, 0o700);
  } catch {
    // Best-effort chmod.
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isStoreInstance(value: AppStore | HubManagerOptions): value is AppStore {
  return typeof (value as AppStore).getHubConfig === "function";
}

export class HubManager implements IHubManager {
  private readonly store: AppStore;
  private readonly repoRoot: string;
  private readonly onStatusChange?: (status: HubStatus) => void;
  private readonly onLog?: (
    level: "info" | "warn" | "error" | "success",
    title: string,
    detail?: string
  ) => void;

  private client: WeChatClient | null = null;
  private child: ChildProcess | null = null;
  private stopping = false;
  private activeAccountId: string | null = null;
  private status: HubStatus;
  private lifecycleLock: Promise<unknown> = Promise.resolve();
  private autoRestartTimer: NodeJS.Timeout | null = null;
  private consecutiveCrashes = 0;
  private healthySince = 0;

  constructor(storeOrOptions: AppStore | HubManagerOptions) {
    if (isStoreInstance(storeOrOptions)) {
      this.store = storeOrOptions;
      this.repoRoot = discoverRepoRoot();
    } else {
      this.store = storeOrOptions.store;
      this.repoRoot = storeOrOptions.repoRoot
        ? path.resolve(storeOrOptions.repoRoot)
        : discoverRepoRoot();
      this.onStatusChange = storeOrOptions.onStatusChange;
      this.onLog = storeOrOptions.onLog;
    }

    this.activeAccountId = this.store.getSelectedAccountId();
    const cfg = this.store.getHubConfig();
    this.status = {
      mode: cfg.mode,
      running: false,
      healthy: false,
      url: this.urlForConfig(cfg),
      pid: null,
      version: null,
      error: null,
      activeAccountId: this.activeAccountId,
    };
  }

  private urlForConfig(cfg: HubConfig): string {
    if (cfg.mode === "embedded") {
      const port = Math.max(1024, Math.min(65535, Number(cfg.embeddedPort) || 16174));
      return `http://127.0.0.1:${port}`;
    }
    return (cfg.externalUrl || "http://127.0.0.1:6174").trim().replace(/\/+$/, "");
  }

  private updateStatus(patch: Partial<HubStatus>): HubStatus {
    this.status = {
      ...this.status,
      ...patch,
      activeAccountId:
        patch.activeAccountId !== undefined ? patch.activeAccountId : this.activeAccountId,
    };
    this.onStatusChange?.(this.getStatus());
    return this.getStatus();
  }

  private enqueue<T>(fn: () => Promise<T>): Promise<T> {
    const next = this.lifecycleLock.then(fn, fn);
    this.lifecycleLock = next.catch(() => undefined);
    return next;
  }

  private ensureEmbeddedOwnerToken(hubDataDir: string): string {
    ensurePrivateDir(hubDataDir);
    const tokenPath = path.join(hubDataDir, "studio-owner.token");
    if (fs.existsSync(tokenPath)) {
      try {
        const existing = fs.readFileSync(tokenPath, "utf8").trim();
        if (existing.length >= 32) {
          try {
            fs.chmodSync(tokenPath, 0o600);
          } catch {
            // Best-effort chmod.
          }
          return existing;
        }
      } catch {
        // Regenerate if unreadable.
      }
    }

    const token = crypto.randomBytes(32).toString("hex");
    const tmpPath = `${tokenPath}.tmp.${process.pid}.${Date.now()}`;
    fs.writeFileSync(tmpPath, `${token}\n`, { encoding: "utf8", mode: 0o600 });
    try {
      fs.chmodSync(tmpPath, 0o600);
    } catch {
      // Best-effort chmod.
    }
    fs.renameSync(tmpPath, tokenPath);
    return token;
  }

  private resolveExternalToken(cfg: HubConfig): string | null {
    if (typeof cfg.externalToken === "string" && cfg.externalToken.trim()) {
      return cfg.externalToken.trim();
    }
    const tokenFile = cfg.externalTokenFile ? expandHome(cfg.externalTokenFile) : "";
    if (!tokenFile || !fs.existsSync(tokenFile)) {
      return null;
    }
    try {
      const content = fs.readFileSync(tokenFile, "utf8").trim();
      return content || null;
    } catch {
      return null;
    }
  }

  private selectInitialAccount(accounts: WeChatAccount[]): string | null {
    if (this.activeAccountId && accounts.some((a) => a.id === this.activeAccountId)) {
      return this.activeAccountId;
    }
    const authenticated = accounts.find((a) => a.authenticated);
    const savedProfile = accounts.find((a) => Boolean(a.ownUsername));
    const picked = authenticated?.id ?? savedProfile?.id ?? accounts[0]?.id ?? null;
    if (picked !== this.activeAccountId) {
      this.activeAccountId = picked;
      this.store.setSelectedAccountId(picked);
    }
    return this.activeAccountId;
  }

  resolveBinary(name: "wx" | "ffmpeg" | "ffprobe"): string {
    const candidates: string[] = [];

    const resourcesPath = (process as NodeJS.Process & { resourcesPath?: string }).resourcesPath;
    if (typeof resourcesPath === "string" && resourcesPath) {
      candidates.push(path.join(resourcesPath, "bin", name));
    }

    candidates.push(path.join(this.repoRoot, "resources", "bin", name));
    candidates.push(path.join(os.homedir(), ".local", "bin", name));

    const envPath = process.env.PATH || "";
    for (const segment of envPath.split(path.delimiter)) {
      if (!segment) continue;
      candidates.push(path.join(segment, name));
    }

    for (const candidate of candidates) {
      if (isExecutableFile(candidate)) {
        return candidate;
      }
    }

    return name;
  }

  getConfig(): HubConfig {
    return this.store.getHubConfig();
  }

  getStatus(): HubStatus {
    return { ...this.status };
  }

  getClient(): IWeChatClient | null {
    return this.client;
  }

  getActiveAccountId(): string | null {
    return this.activeAccountId;
  }

  setActiveAccountId(accountId: string | null): void {
    const normalized = typeof accountId === "string" && accountId.trim() ? accountId.trim() : null;
    this.activeAccountId = normalized;
    this.store.setSelectedAccountId(normalized);
    this.updateStatus({ activeAccountId: normalized });
  }

  getOwnerWxEnv(): Record<string, string> {
    if (!this.status.running || !this.status.healthy || !this.client || !this.activeAccountId) {
      return {};
    }

    const cfg = this.store.getHubConfig();
    let tokenFile = "";

    if (cfg.mode === "embedded") {
      tokenFile = path.join(this.store.hubDataDir, "studio-owner.token");
    } else if (typeof cfg.externalToken === "string" && cfg.externalToken.trim()) {
      ensurePrivateDir(this.store.hubDataDir);
      tokenFile = path.join(this.store.hubDataDir, "external-owner.token");
      const tmpPath = `${tokenFile}.tmp.${process.pid}.${Date.now()}`;
      fs.writeFileSync(tmpPath, `${cfg.externalToken.trim()}\n`, { encoding: "utf8", mode: 0o600 });
      try {
        fs.chmodSync(tmpPath, 0o600);
      } catch {
        // Best-effort chmod.
      }
      fs.renameSync(tmpPath, tokenFile);
    } else if (cfg.externalTokenFile) {
      tokenFile = expandHome(cfg.externalTokenFile);
    }

    if (!tokenFile || !fs.existsSync(tokenFile)) {
      return {};
    }

    ensurePrivateDir(this.store.hubDataDir);
    const clientConfigPath = path.join(this.store.hubDataDir, "studio-client.toml");
    const tomlLines = [
      "schemaVersion = 1",
      'activeServer = "studio"',
      "",
      "[servers.studio]",
      `url = ${JSON.stringify(this.status.url)}`,
      `tokenFile = ${JSON.stringify(tokenFile)}`,
      `defaultAccountId = ${JSON.stringify(this.activeAccountId)}`,
      "",
      "[localProfiles]",
      "",
    ].join("\n");
    const tmpCfg = `${clientConfigPath}.tmp.${process.pid}.${Date.now()}`;
    fs.writeFileSync(tmpCfg, tomlLines, { encoding: "utf8", mode: 0o600 });
    try {
      fs.chmodSync(tmpCfg, 0o600);
    } catch {
      // Best-effort chmod.
    }
    fs.renameSync(tmpCfg, clientConfigPath);

    return {
      AGENT_WECHAT_URL: this.status.url,
      AGENT_WECHAT_TOKEN_FILE: tokenFile,
      AGENT_WECHAT_ACCOUNT: this.activeAccountId,
      AGENT_WECHAT_CONFIG: clientConfigPath,
    };
  }

  async updateConfig(patch: Partial<HubConfig>): Promise<HubStatus> {
    return this.enqueue(async () => {
      this.store.updateHubConfig(patch);
      await this.stopInternal();
      return this.startInternal();
    });
  }

  async start(): Promise<HubStatus> {
    if (this.autoRestartTimer) {
      clearTimeout(this.autoRestartTimer);
      this.autoRestartTimer = null;
    }
    this.consecutiveCrashes = 0;
    return this.enqueue(() => this.startInternal());
  }

  async stop(): Promise<void> {
    await this.enqueue(() => this.stopInternal());
  }

  private async startInternal(): Promise<HubStatus> {
    const cfg = this.store.getHubConfig();
    const url = this.urlForConfig(cfg);

    if (this.status.running && this.status.healthy && this.status.mode === cfg.mode && this.status.url === url && this.client) {
      const ok = await this.client.checkHealth();
      if (ok) {
        return this.getStatus();
      }
    }

    await this.stopInternal({ preserveCrashState: true });

    if (cfg.mode === "embedded") {
      return this.startEmbedded(cfg);
    }
    return this.startExternal(cfg);
  }

  private async startEmbedded(cfg: HubConfig): Promise<HubStatus> {
    const port = Math.max(1024, Math.min(65535, Number(cfg.embeddedPort) || 16174));
    const listenAddr = `127.0.0.1:${port}`;
    const url = `http://${listenAddr}`;
    const wxBin = this.resolveBinary("wx");
    const hubDataDir = this.store.hubDataDir;
    ensurePrivateDir(hubDataDir);

    if (!isExecutableFile(wxBin)) {
      const errMsg = `wx binary not found or not executable: ${wxBin}`;
      this.onLog?.("error", "无法启动内置微信 Hub", errMsg);
      return this.updateStatus({
        mode: "embedded",
        running: false,
        healthy: false,
        url,
        pid: null,
        version: null,
        error: errMsg,
      });
    }

    const ownerToken = this.ensureEmbeddedOwnerToken(hubDataDir);

    this.onLog?.("info", "正在启动内置微信 Hub", `listen=${listenAddr}`);
    this.stopping = false;

    let earlyExitError: string | null = null;
    let exited = false;
    const recentErrLines: string[] = [];

    const child = spawn(
      "bash",
      [
        "-c",
        'ulimit -n 4096 2>/dev/null || true; exec "$@"',
        "_",
        wxBin,
        "serve",
        "--exit-with-parent",
        "--json",
        "--data-dir",
        hubDataDir,
        "--listen",
        listenAddr,
        "--token-stdin",
      ],
      {
        cwd: hubDataDir,
        stdio: ["pipe", "pipe", "pipe"],
        env: process.env,
      }
    );

    this.child = child;

    const recordDiagnostic = (chunk: Buffer) => {
      const text = chunk.toString("utf8").trim();
      if (!text) return;
      for (const line of text.split(/\r?\n/)) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        recentErrLines.push(trimmed.slice(0, 300));
        if (recentErrLines.length > 12) recentErrLines.shift();
      }
    };

    child.stdout?.on("data", recordDiagnostic);
    child.stderr?.on("data", recordDiagnostic);

    child.on("error", (err) => {
      exited = true;
      earlyExitError = err.message;
      if (this.child === child) {
        this.child = null;
        this.client = null;
        if (!this.stopping) {
          this.onLog?.("error", "内置微信 Hub 进程启动错误", err.message);
          this.updateStatus({
            mode: "embedded",
            running: false,
            healthy: false,
            url,
            pid: null,
            error: err.message,
          });
        }
      }
    });

    child.on("exit", (code, signal) => {
      exited = true;
      const tail = recentErrLines.slice(-2).join(" | ");
      earlyExitError = `wx serve exited (code=${code}, signal=${signal})${tail ? `: ${tail}` : ""}`;
      if (this.child === child) {
        this.child = null;
        this.client = null;
        if (!this.stopping) {
          this.onLog?.("warn", "内置微信 Hub 意外退出", earlyExitError);
          this.updateStatus({
            mode: "embedded",
            running: false,
            healthy: false,
            url,
            pid: null,
            error: earlyExitError,
          });
          this.scheduleEmbeddedAutoRestart();
        }
      }
    });

    // Feed owner token securely over stdin pipe, then close stdin.
    child.stdin?.on("error", () => {});
    child.stdin?.write(`${ownerToken}\n`);
    child.stdin?.end();

    const probeClient = new WeChatClient({
      baseUrl: url,
      token: ownerToken,
      wxBin,
      cwd: hubDataDir,
    });

    const deadline = Date.now() + 15_000;
    let healthy = false;
    while (Date.now() < deadline) {
      if (exited) break;
      if (await probeClient.checkHealth()) {
        healthy = true;
        break;
      }
      await sleep(200);
    }

    if (!healthy) {
      const errMsg = earlyExitError || `Timed out waiting for embedded wx serve at ${url}`;
      await this.stopInternal({ preserveCrashState: true });
      this.onLog?.("error", "内置微信 Hub 启动失败", errMsg);
      return this.updateStatus({
        mode: "embedded",
        running: false,
        healthy: false,
        url,
        pid: null,
        version: null,
        error: errMsg,
      });
    }

    let version: string | null = null;
    let pid: number | null = child.pid ?? null;
    try {
      const info = await probeClient.getStatus();
      version = info.version ?? null;
      if (typeof info.pid === "number") pid = info.pid;
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : String(err);
      await this.stopInternal({ preserveCrashState: true });
      this.onLog?.("error", "内置微信 Hub 状态校验失败", errMsg);
      return this.updateStatus({
        mode: "embedded",
        running: false,
        healthy: false,
        url,
        pid: null,
        version: null,
        error: errMsg,
      });
    }

    this.client = probeClient;

    try {
      let accounts = await probeClient.listAccounts();
      const selectedId = this.selectInitialAccount(accounts);
      const target = accounts.find((a) => a.id === selectedId) || accounts[0];
      // Automatically reconnect saved WeChat session when embedded hub cold-starts
      if (target && !target.authenticated && target.ownUsername) {
        this.onLog?.("info", "正在恢复已保存的微信登录态", target.alias || target.id);
        const reconnected = await probeClient.connectAccount(target.id, 15);
        if (reconnected) {
          this.onLog?.("success", "已自动恢复微信在线状态", target.alias || target.id);
          accounts = await probeClient.listAccounts();
          this.selectInitialAccount(accounts);
        }
      }
    } catch {
      // Account list or auto-reconnect may fail transiently; hub itself is healthy.
    }

    this.healthySince = Date.now();
    this.onLog?.(
      "success",
      "内置微信 Hub 已就绪",
      `${url}${version ? ` (wx ${version})` : ""}`
    );

    return this.updateStatus({
      mode: "embedded",
      running: true,
      healthy: true,
      url,
      pid,
      version,
      error: null,
      activeAccountId: this.activeAccountId,
    });
  }

  private scheduleEmbeddedAutoRestart(): void {
    if (this.stopping || this.store.getHubConfig().mode !== "embedded") return;
    if (this.autoRestartTimer) return;
    const prevHealthySince = this.healthySince;
    this.healthySince = 0;
    if (prevHealthySince > 0 && Date.now() - prevHealthySince > 60_000) {
      this.consecutiveCrashes = 0;
    }
    this.consecutiveCrashes += 1;
    if (this.consecutiveCrashes > 4) {
      this.onLog?.(
        "error",
        "内置微信 Hub 连续退出超过重试上限，已停止自动拉起",
        "请点击左下角账号卡片手动重启内置引擎或检查端口占用"
      );
      return;
    }
    const delayMs = [2000, 5000, 12000, 25000][this.consecutiveCrashes - 1] || 15000;
    this.onLog?.(
      "info",
      `将在 ${Math.round(delayMs / 1000)} 秒后自动恢复内置微信 Hub（第 ${this.consecutiveCrashes} 次）`
    );
    this.autoRestartTimer = setTimeout(() => {
      this.autoRestartTimer = null;
      if (this.stopping || this.store.getHubConfig().mode !== "embedded") return;
      void this.enqueue(() => this.startInternal()).catch((err) => {
        this.onLog?.(
          "warn",
          "自动拉起内置微信 Hub 失败",
          err instanceof Error ? err.message : String(err)
        );
      });
    }, delayMs);
    this.autoRestartTimer.unref?.();
  }

  private async startExternal(cfg: HubConfig): Promise<HubStatus> {
    const url = this.urlForConfig(cfg);
    const wxBin = this.resolveBinary("wx");
    const token = this.resolveExternalToken(cfg);

    if (!token) {
      const errMsg = `External hub token not found (checked externalToken and ${cfg.externalTokenFile})`;
      this.onLog?.("warn", "未找到外部微信 Hub Token", errMsg);
      return this.updateStatus({
        mode: "external",
        running: false,
        healthy: false,
        url,
        pid: null,
        version: null,
        error: errMsg,
      });
    }

    const client = new WeChatClient({
      baseUrl: url,
      token,
      wxBin,
      cwd: this.store.hubDataDir,
    });

    const healthy = await client.checkHealth();
    if (!healthy) {
      const errMsg = `External WeChat Hub unreachable at ${url}`;
      this.onLog?.("warn", "外部微信 Hub 不可达", errMsg);
      return this.updateStatus({
        mode: "external",
        running: false,
        healthy: false,
        url,
        pid: null,
        version: null,
        error: errMsg,
      });
    }

    try {
      const [statusInfo, accounts] = await Promise.all([
        client.getStatus(),
        client.listAccounts(),
      ]);

      this.client = client;
      this.selectInitialAccount(accounts);

      const version = statusInfo.version ?? null;
      const pid = typeof statusInfo.pid === "number" ? statusInfo.pid : null;

      this.onLog?.(
        "success",
        "已连接外部微信 Hub",
        `${url}${version ? ` (wx ${version})` : ""} · ${accounts.length} 个账号`
      );

      return this.updateStatus({
        mode: "external",
        running: true,
        healthy: true,
        url,
        pid,
        version,
        error: null,
        activeAccountId: this.activeAccountId,
      });
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : String(err);
      this.client = null;
      this.onLog?.("error", "外部微信 Hub 鉴权或查询失败", errMsg);
      return this.updateStatus({
        mode: "external",
        running: true,
        healthy: false,
        url,
        pid: null,
        version: null,
        error: errMsg,
      });
    }
  }

  private async stopInternal(opts?: { preserveCrashState?: boolean }): Promise<void> {
    if (!opts?.preserveCrashState) {
      if (this.autoRestartTimer) {
        clearTimeout(this.autoRestartTimer);
        this.autoRestartTimer = null;
      }
      this.consecutiveCrashes = 0;
      this.healthySince = 0;
    }
    const cfg = this.store.getHubConfig();
    const url = this.urlForConfig(cfg);
    this.client = null;

    const proc = this.child;
    if (proc) {
      this.stopping = true;
      this.child = null;

      if (proc.exitCode === null && !proc.killed) {
        await new Promise<void>((resolve) => {
          let settled = false;
          const finish = () => {
            if (settled) return;
            settled = true;
            clearTimeout(killTimer);
            resolve();
          };

          proc.once("exit", finish);
          const killTimer = setTimeout(() => {
            try {
              proc.kill("SIGKILL");
            } catch {
              // Ignore if already exited.
            }
            setTimeout(finish, 300);
          }, 4_000);

          try {
            proc.kill("SIGTERM");
          } catch {
            finish();
          }
        });
      }
      this.stopping = false;
      this.onLog?.("info", "内置微信 Hub 已停止");
    }

    this.updateStatus({
      mode: cfg.mode,
      running: false,
      healthy: false,
      url,
      pid: null,
      version: null,
      error: null,
    });
  }
}
