import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import {
  AgentEngine,
  ContextTelemetryStore,
  MemoryManager,
  StickerManager,
  computeMemoryDeltaBlock,
  pruneExpiredTempStates,
} from "../dist-electron/electron/agent/index.js";

function makeTempDir(tag) {
  return fs.mkdtempSync(path.join(os.tmpdir(), `was-ctx-${tag}-`));
}

function makeBaseConfig(overrides = {}) {
  return {
    autoReplyEnabled: true,
    activeHarness: "codex",
    activeProviderIds: { codex: "codex-default", claude: "claude-default", agy: "agy-default" },
    systemPrompt: "你是真人 YxY，在微信自然聊天。",
    keepSessionMemory: true,
    subagentEnabled: true,
    turnTimeoutMs: 30000,
    threadRoles: {
      wxid_owner: "owner",
      wxid_alice: "friend",
      wxid_bob: "friend",
    },
    threadAliases: {
      wxid_owner: "YxY",
      wxid_alice: "Alice",
      wxid_bob: "Bob",
    },
    memoryAutomation: {
      enabled: true,
      autoExtract: true,
      contextTokenBudget: 160000,
      maxSessionTurns: 500,
      rotateIdleHours: 336,
      maxEpisodes: 6,
      maxFacts: 40,
    },
    humanRealism: {
      typingDelayEnabled: false,
      charsPerSecond: 4.5,
      sleepWindowEnabled: false,
      sleepHoursBeijing: [1.5, 8.5],
      sleepMode: "silent",
      dynamicStateEnabled: true,
      antiTuringTestGuard: true,
      humanizerZhEnabled: true,
    },
    stickers: {
      enabled: true,
      autoSteal: false,
      maxCatalogInPrompt: 35,
    },
    scheduledTasks: {
      enabled: true,
    },
    ...overrides,
  };
}

function makeStubHarnessHarness(handler) {
  return {
    listProviders: () => [],
    getProvider: () => undefined,
    getActiveProvider: (harness) => ({
      id: `${harness}-default`,
      harness,
      name: "Default",
      useSystemDefault: true,
      createdAt: 0,
      updatedAt: 0,
    }),
    upsertProvider: () => {
      throw new Error("not implemented");
    },
    deleteProvider: () => {},
    detectAll: async () => [],
    importFromLocalSystem: async () => ({ imported: [], notes: [] }),
    fetchModels: async () => ({ ok: true, models: [] }),
    runWithHarness: async (harness, activeIds, req) => handler(harness, activeIds, req),
    testProvider: async () => ({ ok: true, latencyMs: 1 }),
  };
}

function makeStubHub({ accountId = "acc-1", messagesByThread = {} } = {}) {
  let currentAccountId = accountId;
  const client = {
    listMessages: async (_acc, tid, limit = 100) => {
      const list = messagesByThread[tid] || [];
      return list.slice(-limit);
    },
    listMessagesPage: async (_acc, tid, opts = {}) => {
      const list = messagesByThread[tid] || [];
      const q = (opts.search || "").trim().toLowerCase();
      const filtered = q
        ? list.filter((m) => String(m.body || "").toLowerCase().includes(q))
        : list;
      return { items: filtered.slice(-(opts.limit || 20)), nextCursor: null };
    },
    listSavedStickers: async () => [],
    sendText: async () => ({ id: `sent-${Date.now()}`, state: "ok" }),
  };
  return {
    setAccountId: (next) => {
      currentAccountId = next;
    },
    getClient: () => client,
    getActiveAccountId: () => currentAccountId,
    getConfig: () => ({ mode: "managed", host: "127.0.0.1", port: 16174, dataDir: "" }),
    resolveBinary: (name) => name,
    getStatus: () => ({ running: true, healthy: true, activeAccountId: currentAccountId }),
  };
}

const stubImageGen = {
  ensureToolScript: async () => "/tmp/stub-imagegen",
};

test("Proposal 1 & 3: Write/inject decoupling, stable sticker ordering, zero self-re-inject, compact external delta", async () => {
  const dir = makeTempDir("cache-decouple");
  try {
    const storeDir = path.join(dir, "store");
    const workspaceDir = path.join(dir, "workspace");
    let cfg = makeBaseConfig();
    const prompts = [];
    let callIdx = 0;

    const hub = makeStubHub({ accountId: "acc-A" });
    const providerManager = makeStubHarnessHarness((_h, _ids, req) => {
      callIdx += 1;
      prompts.push({ sessionId: req.sessionId, prompt: req.prompt, allowFallback: req.allowInternalResumeFallback });
      return {
        reply: `ok-${callIdx}`,
        sessionId: req.sessionId || "sess-alice-1",
        elapsedMs: 120,
        harness: "codex",
        usage: {
          contextTokens: 12000 + callIdx * 100,
          cachedTokens: callIdx === 1 ? 0 : 11400,
          nonCachedInputTokens: callIdx === 1 ? 12000 : 600 + callIdx * 100,
          outputTokens: 40,
          reported: true,
        },
      };
    });

    const engine = new AgentEngine({
      hubManager: hub,
      providerManager,
      imageGenService: stubImageGen,
      storeDir,
      workspaceDir,
      getConfig: () => cfg,
    });
    await engine.memoryManager.writeMemory("# 全局人设\n- 喜欢喝美式\n- 中科大研二\n");

    // 1. Fresh turn loads full instructions
    await engine.callHarnessForThread("wxid_alice", "[m1] 你好呀");
    assert.equal(prompts.length, 1);
    assert.equal(prompts[0].sessionId, null);
    assert.equal(prompts[0].allowFallback, false);
    assert.ok(prompts[0].prompt.includes("全局人设"));
    const freshPromptChars = prompts[0].prompt.length;

    // 2. Background auto-summary from the SAME live session MUST NOT re-inject into live session
    await engine.memoryManager.saveThreadMemory(
      "wxid_alice",
      { autoFacts: ["Alice 养了一只橘猫"] },
      { source: "auto", sourceSessionId: "sess-alice-1" }
    );
    await engine.callHarnessForThread("wxid_alice", "[m2] 刚才猫打翻了杯子");
    assert.equal(prompts[1].sessionId, "sess-alice-1");
    assert.ok(!prompts[1].prompt.includes("<全局记忆或设定已更新>"), "Auto extract must NOT dump full instructions");
    assert.ok(!prompts[1].prompt.includes("<增量记忆同步>"), "Same-session auto write must NOT re-inject");
    assert.ok(prompts[1].prompt.length < 400, `Expected tiny resumed prompt, got ${prompts[1].prompt.length} chars`);

    // 3. Manual external edit/deletion sends ONLY compact <增量记忆同步> (not full 10K dump)
    await engine.memoryManager.writeMemory("# 全局人设\n- 喜欢喝拿铁\n- 中科大研二\n");
    await engine.callHarnessForThread("wxid_alice", "[m3] 你喝啥咖啡");
    assert.ok(prompts[2].prompt.includes("<增量记忆同步>"));
    assert.ok(prompts[2].prompt.includes("+ - 喜欢喝拿铁"));
    assert.ok(prompts[2].prompt.includes("- 已删除/作废：- 喜欢喝美式"));
    assert.ok(!prompts[2].prompt.includes("<全局记忆或设定已更新>"));
    assert.ok(
      prompts[2].prompt.length < freshPromptChars * 0.25,
      `Incremental delta (${prompts[2].prompt.length}) should be far smaller than full instruction (${freshPromptChars})`
    );

    // 4. Stable sticker catalog ordering (oldest-first) keeps prefix invariant when adding a new sticker
    const sm = new StickerManager({
      storeDir,
      workspaceDir,
      hubManager: hub,
      providerManager,
      getConfig: () => cfg,
    });
    sm.catalog = {
      s1: { id: "s1", meaning: "微笑", tags: ["开心"], from: "t", previewPath: "", addedAt: 100 },
      s2: { id: "s2", meaning: "无语", tags: ["吐槽"], from: "t", previewPath: "", addedAt: 200 },
    };
    const beforeCatalog = sm.formatCatalogForPrompt(35);
    sm.catalog.s3 = { id: "s3", meaning: "大笑", tags: ["搞笑"], from: "t", previewPath: "", addedAt: 300 };
    const afterCatalog = sm.formatCatalogForPrompt(35);
    assert.ok(afterCatalog.startsWith(beforeCatalog), "Appending a newer sticker must preserve existing prefix bytes");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("Proposal 2: 3-tier memory deterministic TTL expiry, no-op value gate, and immediate [[THREAD_MEM]] ops", async () => {
  const dir = makeTempDir("3tier-mem");
  try {
    const storeDir = path.join(dir, "store");
    const workspaceDir = path.join(dir, "workspace");
    const cfg = makeBaseConfig();
    const mm = new MemoryManager({ storeDir });
    const now = Date.now();

    // Deterministic TTL expiry in code (no LLM needed)
    await mm.saveThreadMemory("wxid_alice", {
      autoFacts: ["对花生过敏"],
      pinnedFacts: ["对花生过敏"],
      tempStates: [
        { id: "t-expired", text: "昨天发烧了", createdAt: now - 100_000, expiresAt: now - 1000 },
        { id: "t-active", text: "明晚有算法考试", createdAt: now, expiresAt: now + 72 * 3_600_000 },
      ],
    });
    const rendered = mm.formatThreadMemoryForPrompt("wxid_alice", "Alice", { nowMs: now });
    assert.ok(rendered.includes("明晚有算法考试"), "Active tempState must render");
    assert.ok(!rendered.includes("昨天发烧了"), "Expired tempState must be dropped deterministically");
    assert.equal(pruneExpiredTempStates(mm.getThreadMemory("wxid_alice").tempStates, now).length, 1);

    // No-op cursor update must NOT bump contentRevision
    const revBefore = mm.getThreadMemory("wxid_alice").contentRevision;
    await mm.saveThreadMemory(
      "wxid_alice",
      { lastConsolidatedAt: now + 5000, lastConsolidatedMessageId: "m-99", lastConsolidatedTurnCount: 10 },
      { bumpContentRevision: false }
    );
    assert.equal(mm.getThreadMemory("wxid_alice").contentRevision, revBefore);

    // Immediate [[THREAD_MEM]] directive works + enforces non-owner pin protection
    const hub = makeStubHub({ accountId: "acc-A" });
    const providerManager = makeStubHarnessHarness(() => ({
      reply:
        "记住啦 祝你考试顺利[[THREAD_MEM(op=add, tier=temp, ttl=48h):周五要交课程报告]][[THREAD_MEM(op=delete, tier=fact):对花生过敏]]",
      sessionId: "sess-a",
      elapsedMs: 80,
      harness: "codex",
    }));
    const engine = new AgentEngine({
      hubManager: hub,
      providerManager,
      imageGenService: stubImageGen,
      storeDir,
      workspaceDir,
      getConfig: () => cfg,
    });
    const reply = await engine.callHarnessForThread("wxid_alice", "[m1] 帮我记住周五交报告，忘掉花生过敏");
    assert.equal(reply, "记住啦 祝你考试顺利");
    const recAfter = engine.memoryManager.getThreadMemory("wxid_alice");
    assert.ok(recAfter.autoFacts.includes("对花生过敏"), "Non-owner must NOT delete pinned core fact");
    assert.ok(
      (recAfter.tempStates || []).some((t) => t.text.includes("周五要交课程报告")),
      "Immediate tempState directive must persist"
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("Proposal 4, 5 & 6: Resume-failure fallback, /reset & role-downgrade floor, isolated SEARCH_HISTORY & LOOKUP_SUBAGENT", async () => {
  const dir = makeTempDir("fallback-iso");
  try {
    const storeDir = path.join(dir, "store");
    const workspaceDir = path.join(dir, "workspace");
    let cfg = makeBaseConfig();
    const baseTs = Date.now() - 3_600_000;

    // Seed messages across two contacts (wxid_alice and wxid_bob)
    const aliceMsgs = Array.from({ length: 120 }, (_, i) => ({
      id: `wxid_alice:${i + 1}`,
      threadId: "wxid_alice",
      direction: i % 2 === 0 ? "incoming" : "outgoing",
      type: 1,
      body: i === 5 ? "上次约定的暗号是蓝莓芝士蛋糕" : `第${i + 1}条日常消息，内容${"很长".repeat(45)}`,
      createdAt: new Date(baseTs + i * 1000).toISOString(),
    }));
    const bobMsgs = [
      {
        id: "wxid_bob:1",
        threadId: "wxid_bob",
        direction: "incoming",
        type: 1,
        body: "Bob的绝密暗号是抹茶拿铁",
        createdAt: new Date(baseTs + 5000).toISOString(),
      },
    ];
    const hub = makeStubHub({
      accountId: "acc-A",
      messagesByThread: { wxid_alice: aliceMsgs, wxid_bob: bobMsgs },
    });

    const calls = [];
    let failResumeOnce = false;
    let triggerSearchOnce = false;
    const providerManager = makeStubHarnessHarness((_h, _ids, req) => {
      calls.push(req);
      if (failResumeOnce && req.sessionId) {
        assert.equal(req.allowInternalResumeFallback, false, "Chat calls must disable silent runner fallback");
        failResumeOnce = false;
        throw new Error("CLI resume session expired");
      }
      if (triggerSearchOnce && !req.prompt.includes("历史原话检索结果")) {
        triggerSearchOnce = false;
        return {
          reply: "[[SEARCH_HISTORY(limit=5):暗号]]",
          sessionId: req.sessionId || "sess-search",
          elapsedMs: 60,
          harness: "codex",
        };
      }
      return {
        reply: req.prompt.includes("蓝莓芝士蛋糕") ? "是蓝莓芝士蛋糕呀" : "收到",
        sessionId: req.sessionId || `sess-${calls.length}`,
        elapsedMs: 90,
        harness: "codex",
        usage: { contextTokens: 15000, cachedTokens: 0, nonCachedInputTokens: 15000, reported: true },
      };
    });

    const engine = new AgentEngine({
      hubManager: hub,
      providerManager,
      imageGenService: stubImageGen,
      storeDir,
      workspaceDir,
      getConfig: () => cfg,
    });
    await engine.memoryManager.writeMemory("# 全局记忆\n- 真人设定");

    // 1. Fresh backfill obeys dual cap (<=100 msgs AND <=7000 chars)
    await engine.callHarnessForThread("wxid_alice", "[m1] 开聊");
    const firstPrompt = calls[0].prompt;
    const historyPart = firstPrompt.slice(
      firstPrompt.indexOf("=== 最近微信聊天记录"),
      firstPrompt.indexOf("=== 最近微信聊天记录结束 ===") + 20
    );
    assert.ok(historyPart.length > 500 && historyPart.length <= 7200, `History block must respect 7K char budget (got ${historyPart.length})`);

    // 2. Resume failure MUST rebuild full persona + handoff instead of persona-less retry
    await engine.memoryManager.saveThreadMemory("wxid_alice", {
      handoff: {
        openTasks: ["给 Alice 发周五 PPT 模板"],
        keyDecisions: ["周六下午两点见"],
        constraints: ["别提加班"],
        keyDetails: ["预算 300"],
        createdAt: Date.now(),
        reason: "pre_compact",
        sourceSessionId: "sess-1",
      },
    });
    failResumeOnce = true;
    await engine.callHarnessForThread("wxid_alice", "[m2] 刚才说到哪了");
    const fallbackReq = calls[calls.length - 1];
    assert.equal(fallbackReq.sessionId, null);
    assert.ok(fallbackReq.prompt.includes("真人设定"), "Fallback prompt MUST include global persona");
    assert.ok(fallbackReq.prompt.includes("给 Alice 发周五 PPT 模板"), "Fallback prompt MUST include SessionHandoff");
    const detailAfterFallback = engine.getContextTelemetry("wxid_alice");
    assert.equal(detailAfterFallback.turns[0].mode, "resume_fallback");
    assert.ok(detailAfterFallback.events.some((e) => e.kind === "resume_fallback"));

    // 3. Isolated [[SEARCH_HISTORY]] recalls Alice's old message and NEVER leaks Bob's message
    triggerSearchOnce = true;
    const recalled = await engine.callHarnessForThread("wxid_alice", "[m3] 咱们上次暗号是啥来着");
    assert.equal(recalled, "是蓝莓芝士蛋糕呀");
    const searchFollowUp = calls[calls.length - 1].prompt;
    assert.ok(searchFollowUp.includes("蓝莓芝士蛋糕"));
    assert.ok(!searchFollowUp.includes("抹茶拿铁"), "Must NEVER leak another contact's message");

    // 4. Explicit /reset sets historyFloorTs & clears handoff so pre-reset messages do NOT resurrect
    await engine.resetSession("wxid_alice");
    assert.equal(engine.memoryManager.getThreadMemory("wxid_alice").handoff ?? null, null);
    assert.ok(engine.memoryManager.getHistoryFloor("wxid_alice", "acc-A") > baseTs + 120_000);
    await engine.callHarnessForThread("wxid_alice", "[m4] 重新开始");
    const postResetPrompt = calls[calls.length - 1].prompt;
    assert.ok(!postResetPrompt.includes("第120条日常消息"), "Pre-/reset messages must NOT flow back into fresh backfill");
    assert.ok(!postResetPrompt.includes("给 Alice 发周五 PPT 模板"), "Cleared handoff must NOT resurrect after /reset");

    // 5. Account switch triggers account_changed hard reset
    hub.setAccountId("acc-B");
    const compatAfterAccSwitch = engine.memoryManager.getCompatibleSession("wxid_alice", {
      accountId: "acc-B",
      harness: "codex",
      providerId: "codex-default",
      sandboxMode: "workspace-write",
      role: "friend",
      memoryHash: "h",
    });
    assert.equal(compatAfterAccSwitch.resetReason, "account_changed");

    // 6. Subagent run & artifact lookup strictly enforce (accountId, threadId) isolation
    const telemetry = engine.contextTelemetry;
    await telemetry.saveSubagentRun({
      subId: "sub-secret-1",
      accountId: "acc-A",
      threadId: "wxid_owner",
      role: "owner",
      peerLabel: "YxY",
      task: "检查服务器",
      displayTarget: "codex",
      status: "succeeded",
      startedAt: Date.now() - 5000,
      finishedAt: Date.now(),
      resultPreview: "全部正常",
      fullReply: "服务器日志完整详情",
      outputPaths: [],
      steps: [],
    });
    assert.ok(telemetry.lookupSubagentRun("sub-secret-1", { accountId: "acc-A", threadId: "wxid_owner" }));
    assert.equal(telemetry.lookupSubagentRun("sub-secret-1", { accountId: "acc-A", threadId: "wxid_alice" }), null);
    assert.equal(telemetry.lookupSubagentRun("sub-secret-1", { accountId: "acc-B", threadId: "wxid_owner" }), null);

    const artId = await telemetry.saveThreadArtifact(
      { accountId: "acc-A", threadId: "wxid_alice", label: "转发记录" },
      "仅属于 Alice 的归档内容"
    );
    assert.ok(telemetry.readThreadArtifact(artId, { accountId: "acc-A", threadId: "wxid_alice" })?.includes("仅属于 Alice"));
    assert.equal(telemetry.readThreadArtifact(artId, { accountId: "acc-A", threadId: "wxid_bob" }), null);
    assert.equal(telemetry.readThreadArtifact(artId, { accountId: "acc-B", threadId: "wxid_alice" }), null);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("Proposal 7: Telemetry distinguishes reported 0 from unreported null, never carries stale cachedTokens, and proves before/after reduction", async () => {
  const dir = makeTempDir("telemetry-bench");
  try {
    const storeDir = path.join(dir, "store");
    const workspaceDir = path.join(dir, "workspace");
    const cfg = makeBaseConfig();
    const mm = new MemoryManager({ storeDir });

    // 1. setSession MUST NOT carry forward stale cachedTokens when next turn has unreported usage
    await mm.setSession("wxid_alice", {
      sessionId: "s1",
      accountId: "acc-A",
      harness: "codex",
      providerId: "codex-default",
      memoryHash: "h1",
      sandboxMode: "workspace-write",
      role: "friend",
      contextTokens: 20000,
      cachedTokens: 18000,
      tokenSource: "exact",
    });
    assert.equal(mm.getSession("wxid_alice")?.cachedTokens, 18000);
    await mm.setSession("wxid_alice", {
      sessionId: "s1",
      accountId: "acc-A",
      harness: "codex",
      providerId: "codex-default",
      memoryHash: "h1",
      sandboxMode: "workspace-write",
      role: "friend",
      contextTokens: 21000,
      tokenSource: "estimated",
    });
    assert.equal(mm.getSession("wxid_alice")?.cachedTokens, undefined, "Stale cachedTokens must NOT carry over");

    // 2. Telemetry preserves reported 0 vs unreported null
    const store = new ContextTelemetryStore(storeDir);
    await store.recordTurn({
      accountId: "acc-A",
      threadId: "wxid_alice",
      sessionId: "s1",
      turnIndex: 1,
      mode: "fresh",
      harness: "codex",
      latencyMs: 500,
      promptChars: 5000,
      inputTokens: 3000,
      cachedTokens: 0,
      cacheCreationTokens: null,
      nonCachedInputTokens: 3000,
      outputTokens: 100,
      cacheHitRate: 0,
      tokenSource: "exact",
      memorySyncKind: "full_fresh",
      injectedBlocks: [],
    });
    await store.recordTurn({
      accountId: "acc-A",
      threadId: "wxid_alice",
      sessionId: "s1",
      turnIndex: 2,
      mode: "resume",
      harness: "codex",
      latencyMs: 300,
      promptChars: 120,
      inputTokens: null,
      cachedTokens: null,
      cacheCreationTokens: null,
      nonCachedInputTokens: null,
      outputTokens: null,
      cacheHitRate: null,
      tokenSource: "unknown",
      memorySyncKind: "none",
      injectedBlocks: [],
    });
    const detail = store.getDetail("acc-A", "wxid_alice");
    assert.equal(detail.turns[0].inputTokens, null);
    assert.equal(detail.turns[0].cachedTokens, null);
    assert.equal(detail.turns[0].cacheHitRate, null);
    assert.equal(detail.turns[1].cachedTokens, 0);
    assert.equal(detail.turns[1].cacheHitRate, 0);

    // 3. Quantitative Before vs After prompt-size comparison (legacy full re-dump vs new incremental/zero-resend)
    const legacyInstruction = mm.buildInstructionBlock({
      systemPrompt: cfg.systemPrompt,
      memoryText: "# 全局人设\n" + "- 习惯与背景条目说明\n".repeat(120),
      threadMemoryText: "=== 专属记忆 ===\n" + "- 个人细节与前情摘要\n".repeat(40),
      roleNotice: "=== 权限说明 ===\n" + "- 拟人规则与约束\n".repeat(60),
      stickerCatalogText: Array.from({ length: 35 }, (_, i) => `- stk_${i}: 表情含义${i} [情绪]`).join("\n"),
      isUpdate: true,
    });
    const newDelta = computeMemoryDeltaBlock(
      {
        globalMemory: "- 喜欢美式\n- 住东区",
        manualNotes: "好朋友",
        facts: ["养猫"],
        tempStates: [],
      },
      {
        globalMemory: "- 喜欢拿铁\n- 住东区",
        manualNotes: "好朋友",
        facts: ["养猫"],
        tempStates: [],
      }
    );
    const reductionPct = ((legacyInstruction.length - newDelta.length) / legacyInstruction.length) * 100;
    assert.ok(reductionPct > 90, `Expected >90% prompt reduction on external memory update, got ${reductionPct.toFixed(1)}%`);
    console.log(
      `[Context Benchmark] Legacy re-dump: ${legacyInstruction.length} chars | New incremental sync: ${newDelta.length} chars | Saved: ${reductionPct.toFixed(1)}%`
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("Personal Assistant streams live thinking, commands, and plan progress and saves thinkingTrace", async () => {
  const dir = makeTempDir("assistant-progress");
  try {
    const storeDir = path.join(dir, "store");
    const workspaceDir = path.join(dir, "workspace");
    const cfg = makeBaseConfig();
    const hub = makeStubHub({ accountId: "acc-A" });
    const observedProgress = [];

    const providerManager = makeStubHarnessHarness(async (_h, _ids, req) => {
      assert.equal(typeof req.onProgress, "function", "sendAssistantMessage must wire onProgress");
      req.onProgress({ kind: "thinking", itemId: "r1", label: "正在思考", detail: "分析 MegaKDA 算子源码结构", done: false });
      req.onProgress({ kind: "thinking", itemId: "r1", label: "思考", detail: "分析 MegaKDA 算子源码结构与接口", done: true });
      req.onProgress({ kind: "command", itemId: "c1", label: "执行命令", detail: "git log -3 --oneline", done: false });
      req.onProgress({ kind: "command", itemId: "c1", label: "已执行命令", detail: "git log -3 --oneline", done: true });
      req.onProgress({
        kind: "plan",
        itemId: "p1",
        label: "执行计划 (1/2)",
        plan: [
          { title: "阅读 MegaKDA 调度源码", status: "done" },
          { title: "讲解 Attention 前向流程", status: "in_progress" },
        ],
      });
      await new Promise((r) => setTimeout(r, 140));
      return {
        reply: "我们从 MegaKDA 调度框架开始讲。",
        sessionId: "sess-assistant-1",
        elapsedMs: 180,
        harness: "codex",
      };
    });

    const engine = new AgentEngine({
      hubManager: hub,
      providerManager,
      imageGenService: stubImageGen,
      storeDir,
      workspaceDir,
      getConfig: () => cfg,
      onStateChanged: (patch) => {
        if (patch.agentState?.assistantProgress) {
          observedProgress.push(patch.agentState.assistantProgress);
        }
      },
    });

    const res = await engine.sendAssistantMessage({ text: "现在开始给我教学1", source: "studio" });
    assert.equal(res.ok, true);
    assert.ok(observedProgress.length >= 1, "Must stream live assistantProgress snapshots");
    const lastLive = observedProgress[observedProgress.length - 1];
    assert.ok(lastLive.steps.some((s) => s.kind === "thinking" && s.detail?.includes("MegaKDA")));
    assert.ok(lastLive.steps.some((s) => s.kind === "command" && s.detail?.includes("git log")));
    assert.equal(lastLive.plan?.length, 2);

    // After completion, live progress clears cleanly and thinkingTrace is persisted on replyMessage
    assert.equal(engine.getRuntimeState().assistantProgress, null);
    assert.ok(res.replyMessage?.thinkingTrace);
    assert.equal(res.replyMessage.thinkingTrace.steps.length, 2);
    assert.equal(res.replyMessage.thinkingTrace.plan?.length, 2);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
