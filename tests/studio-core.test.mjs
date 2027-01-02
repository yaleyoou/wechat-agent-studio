import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import { AppStore } from "../dist-electron/electron/store/app-store.js";
import {
  ScheduledTaskManager,
  computeNextRunAt,
  parseBeijingDateTime,
  parseDurationToMs,
  parseScheduleDirectiveSpec,
  toBeijingComponents,
} from "../dist-electron/electron/agent/scheduled-task-manager.js";
import {
  mergeStyleSectionIntoMemory,
  parsePastedChatText,
  redactSensitiveChatText,
} from "../dist-electron/electron/agent/style-distiller.js";
import { ProactiveScheduler } from "../dist-electron/electron/agent/proactive-scheduler.js";
import { MomentsEngine } from "../dist-electron/electron/agent/moments-engine.js";
import { StickerManager } from "../dist-electron/electron/agent/sticker-manager.js";
import { ProviderManager, isModelIncompatibleWithHarness } from "../dist-electron/electron/harness/provider-manager.js";
import { agyModelHasBuiltInEffort } from "../dist-electron/electron/harness/agy-runner.js";
import {
  AgentEngine,
  isThreadAllowedRecurringReminders,
  isThreadAllowedReminders,
  resolveEffectiveThreadOverride,
  resolveMemoryModelRouting,
} from "../dist-electron/electron/agent/agent-engine.js";
import {
  dedupeTrailingEmoji,
  detectPersonaLeak,
  humanizeWeChatBubble,
  sanitizeSearchCitationsAndUrls,
  scanControlDirectives,
} from "../dist-electron/electron/agent/persona-guard.js";
import { MemoryManager, randomInRange, resolveThreadRole } from "../dist-electron/electron/agent/memory-manager.js";
import { MemoManager, parseMemoDirectiveSpec } from "../dist-electron/electron/agent/memo-manager.js";
import { resolvePetBoardTaskScope } from "../dist-electron/electron/agent/pet-board-scope.js";
import { classifyCaptureFailure } from "../dist-electron/electron/agent/desktop-wechat-scraper.js";
import { ASSISTANT_THREAD_ID } from "../dist-electron/shared/types.js";

function makeTempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), `was-test-${prefix}-`));
}

test("AppStore normalizes uiSkin, desktopPet, overnight hours, delay tuples, and subagentLimits", () => {
  const dir = makeTempDir("store");
  try {
    const store = new AppStore(dir);
    const initial = store.getAgentConfig();
    assert.equal(initial.uiSkin, "obsidian");
    assert.equal(initial.desktopPet?.enabled, true);
    assert.equal(initial.desktopPet?.character, "cyber-cat");

    // Legacy "light" -> "mist", overnight activeHours [23, 7] preserved, reversed delay [3000, 900] sorted
    const updated = store.updateAgentConfig({
      uiSkin: "light",
      bubbleDelayMs: [3000, 900],
      proactive: {
        ...initial.proactive,
        activeHoursBeijing: [23, 7],
      },
      subagentLimits: {
        ...initial.subagentLimits,
        globalMaxTotal: 3,
      },
      desktopPet: {
        ...initial.desktopPet,
        character: "aurora-fox",
        size: "lg",
        opacity: 0.2,
      },
    });

    assert.equal(updated.uiSkin, "mist");
    assert.deepEqual(updated.bubbleDelayMs, [900, 3000]);
    assert.deepEqual(updated.proactive.activeHoursBeijing, [23, 7]);
    // ownerMaxPerThread (default 6) must be clamped down to globalMaxTotal (3)
    assert.equal(updated.subagentLimits?.globalMaxTotal, 3);
    assert.equal(updated.subagentLimits?.ownerMaxPerThread, 3);
    assert.equal(updated.desktopPet?.character, "aurora-fox");
    assert.equal(updated.desktopPet?.size, "lg");
    assert.equal(updated.desktopPet?.opacity, 0.5);

    // Custom wallpaper / accent appearance & custom desktop pet normalization + traversal guard
    const customized = store.updateAgentConfig({
      customAppearance: {
        wallpaperFile: "../../etc/passwd",
        wallpaperScope: "window",
        wallpaperBlur: 99,
        wallpaperOverlayOpacity: 0.01,
        accentColor: "#EC4899",
      },
      desktopPet: {
        ...updated.desktopPet,
        character: "custom-orange-cat",
        customPets: [
          {
            id: "custom-orange-cat",
            name: "像素橘猫",
            idleImageFile: "../evil/cat.png",
            patLines: ["摸摸头", "喝水啦"],
            createdAt: 100,
          },
        ],
      },
    });
    assert.equal(customized.customAppearance?.wallpaperFile, "passwd");
    assert.equal(customized.customAppearance?.wallpaperScope, "window");
    assert.equal(customized.customAppearance?.wallpaperBlur, 20);
    assert.equal(customized.customAppearance?.wallpaperOverlayOpacity, 0.15);
    assert.equal(customized.customAppearance?.accentColor, "#ec4899");
    assert.equal(customized.desktopPet?.character, "custom-orange-cat");
    assert.equal(customized.desktopPet?.customPets?.[0]?.idleImageFile, "cat.png");

    // Removing active custom pet falls back cleanly to "cyber-cat"
    const afterPetDelete = store.updateAgentConfig({
      desktopPet: {
        ...customized.desktopPet,
        customPets: [],
      },
    });
    assert.equal(afterPetDelete.desktopPet?.character, "cyber-cat");

    // External providers.json edit keeps built-in *-system defaults
    const customProv = [
      {
        id: "custom-codex",
        name: "Custom Codex",
        harness: "codex",
        useSystemDefault: false,
        createdAt: 1,
        updatedAt: 1,
      },
    ];
    fs.writeFileSync(path.join(dir, "providers.json"), JSON.stringify(customProv, null, 2));
    const changes = store.syncExternalChanges(false);
    assert.equal(changes.providersChanged, true);
    const ids = store.listProviders().map((p) => p.id);
    assert.ok(ids.includes("custom-codex"));
    assert.ok(ids.includes("codex-system"));
    assert.ok(ids.includes("claude-system"));
    assert.ok(ids.includes("agy-system"));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("AppStore.importLegacyBot preserves existing Studio threadRoles", async () => {
  const dir = makeTempDir("legacy");
  const legacyDir = makeTempDir("legacy-src");
  try {
    const store = new AppStore(dir);
    store.updateAgentConfig({
      threadRoles: {
        wxid_existing_friend: "friend",
      },
    });
    fs.writeFileSync(
      path.join(legacyDir, "config.json"),
      JSON.stringify({
        threadRoles: {
          wxid_legacy_owner: "owner",
        },
      })
    );
    const res = await store.importLegacyBot(legacyDir);
    assert.equal(res.imported, true);
    const roles = store.getAgentConfig().threadRoles;
    assert.equal(roles.wxid_existing_friend, "friend");
    assert.equal(roles.wxid_legacy_owner, "owner");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
    fs.rmSync(legacyDir, { recursive: true, force: true });
  }
});

test("AppStore keeps only known desktop pet action IDs in disabledActions", () => {
  const dir = makeTempDir("pet-actions");
  try {
    const store = new AppStore(dir);
    const cfg = store.getAgentConfig();
    const updated = store.updateAgentConfig({
      desktopPet: {
        ...cfg.desktopPet,
        disabledActions: ["action-taichi", "action-not-real"],
      },
    });
    assert.deepEqual(updated.desktopPet?.disabledActions, ["action-taichi"]);
    assert.deepEqual(updated.desktopPet?.deletedActions, ["action-taichi", "action-cake", "action-hammock"]);

    const restored = store.updateAgentConfig({
      desktopPet: {
        ...updated.desktopPet,
        deletedActions: [],
      },
    });
    assert.deepEqual(restored.desktopPet?.deletedActions, []);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("Desktop pet embedded renderer script parses before packaging", () => {
  const source = fs.readFileSync(path.join(process.cwd(), "electron/desktop-pet.ts"), "utf8");
  const templateStart = source.indexOf("const PET_HTML = `") + "const PET_HTML = `".length;
  const templateEnd = source.indexOf("`;", templateStart);
  assert.ok(templateStart > 0);
  assert.ok(templateEnd > templateStart);
  const html = source.slice(templateStart, templateEnd);
  const script = html.match(/<script>([\s\S]*?)<\/script>/)?.[1];
  assert.ok(script);
  assert.doesNotThrow(() => new Function(script.replaceAll("\\`", "`")));
});

test("Desktop pet uses the Zzz badge without a face-covering sleep bubble", () => {
  const source = fs.readFileSync(path.join(process.cwd(), "electron/desktop-pet.ts"), "utf8");
  assert.match(source, /state-action-nap \.zzz-badge/);
  assert.match(source, /state-action-hammock \.zzz-badge/);
  assert.match(source, /state-sleeping \.wl-vfx-night/);
  assert.match(source, /<g class="wl-vfx-night">/);
  assert.doesNotMatch(source, /cx="59\.2" cy="61\.2"/);
});

test("Desktop pet keeps a 20-frame hammock sequence and idle nap loop", () => {
  const source = fs.readFileSync(path.join(process.cwd(), "electron/desktop-pet.ts"), "utf8");
  const hammockStart = source.indexOf('state: "action-hammock"');
  const napStart = source.indexOf('state: "action-nap"');
  assert.ok(hammockStart >= 0);
  assert.ok(napStart > hammockStart);
  const hammock = source.slice(hammockStart, napStart);
  assert.equal((hammock.match(/frame: \{/g) || []).length, 20);
  assert.match(hammock, /durationMs: 12000/);
  assert.match(source, /requestAnimationFrame\(tick\)/);
  assert.match(source, /Date\.now\(\) - lastPetInteractionAt >= 60000/);
  const clickStatesStart = source.indexOf("const CLICK_ACTION_STATES = new Set");
  const clickStatesEnd = source.indexOf("function pickNextInteractiveAction", clickStatesStart);
  assert.ok(clickStatesStart >= 0);
  assert.ok(clickStatesEnd > clickStatesStart);
  assert.doesNotMatch(source.slice(clickStatesStart, clickStatesEnd), /action-hammock/);
});

test("randomInRange respects explicit [0, 0] zero delay instead of falling back", () => {
  assert.equal(randomInRange([0, 0], 1000, 2000), 0);
});

test("ScheduledTaskManager retries failed one-shot tasks within grace window and fires onTaskTriggered on success", async () => {
  const dir = makeTempDir("sched");
  try {
    let shouldFail = true;
    const triggered = [];
    const mockHub = {
      getClient: () => ({}),
      getActiveAccountId: () => "acc-1",
    };

    const mgr = new ScheduledTaskManager({
      storeDir: dir,
      hubManager: mockHub,
      getConfig: () => ({
        dryRun: false,
        scheduledTasks: {
          enabled: true,
          allowFriendReminders: true,
          maxFriendRemindersPerThread: 5,
          missedGraceMinutes: 15,
        },
      }),
      getChatLabel: async (tid) => tid,
      enqueueThread: async (_tid, fn) => fn(),
      callHarnessForThread: async () => "到点提醒测试",
      parseOutgoingActions: (text) => [{ kind: "text", text }],
      sendActions: async () => {
        if (shouldFail) throw new Error("transient network error");
      },
      dispatchSubagent: async () => ({ ok: true, summary: "done" }),
      onTaskTriggered: (info) => triggered.push(info),
    });

    const task = await mgr.upsertTask({
      title: "取快递",
      content: "记得去南门拿快递",
      mode: "remind",
      polishWithAi: false,
      targetThreadId: "wxid_owner",
      createdByRole: "owner",
      schedule: {
        kind: "once",
        runAt: Date.now() + 20_000,
      },
    });

    // Force task due right now
    const internalTask = mgr.getTask(task.id);
    internalTask.nextRunAt = Date.now() - 500;
    internalTask.schedule.runAt = Date.now() - 500;

    // First tick fails transiently: task must remain active with a 60s retry, NOT completed!
    await mgr.tick();
    await new Promise((r) => setTimeout(r, 40));
    const afterFail = mgr.getTask(task.id);
    assert.equal(afterFail.lastRunStatus, "error");
    assert.equal(afterFail.status, "active");
    assert.equal(afterFail.enabled, true);
    assert.ok(afterFail.nextRunAt > Date.now());
    assert.equal(triggered.length, 0);

    // Second tick succeeds: task transitions to completed and triggers Desktop Pet hook!
    shouldFail = false;
    afterFail.nextRunAt = Date.now() - 100;
    await mgr.tick();
    await new Promise((r) => setTimeout(r, 40));
    const afterOk = mgr.getTask(task.id);
    assert.equal(afterOk.status, "completed");
    assert.equal(afterOk.enabled, false);
    assert.equal(afterOk.lastRunStatus, "ok");
    assert.equal(triggered.length, 1);
    assert.equal(triggered[0].task.title, "取快递");

    // One-shot subagent scheduled task MUST also mark completed after dispatch (no infinite re-trigger)
    const subTask = await mgr.upsertTask({
      title: "查天气发早报",
      content: "查合肥今日天气发给我",
      mode: "subagent",
      targetThreadId: "wxid_owner",
      createdByRole: "owner",
      schedule: {
        kind: "once",
        runAt: Date.now() + 20_000,
      },
    });
    const internalSub = mgr.getTask(subTask.id);
    internalSub.nextRunAt = Date.now() - 200;
    internalSub.schedule.runAt = Date.now() - 200;
    await mgr.tick();
    await new Promise((r) => setTimeout(r, 40));
    const afterSub = mgr.getTask(subTask.id);
    assert.equal(afterSub.status, "completed");
    assert.equal(afterSub.enabled, false);
    assert.equal(afterSub.nextRunAt, null);
    assert.equal(afterSub.runCount, 1);

    // Reminder AI polish passes bounded 45s timeout + skipSessionRetry and falls back cleanly without double-prefixing
    const polishCalls = [];
    const sentFallbackTexts = [];
    const mgrPolish = new ScheduledTaskManager({
      storeDir: dir,
      hubManager: mockHub,
      getConfig: () => ({
        dryRun: false,
        scheduledTasks: {
          enabled: true,
          allowFriendReminders: true,
          maxFriendRemindersPerThread: 5,
          missedGraceMinutes: 15,
        },
      }),
      getChatLabel: async () => "板栗饼",
      enqueueThread: async (_tid, fn) => fn(),
      callHarnessForThread: async (_tid, _prompt, _imgs, opts) => {
        polishCalls.push(opts);
        throw new Error("Codex CLI 执行超时（>45s）");
      },
      parseOutgoingActions: (text) => [{ kind: "text", text }],
      sendActions: async (_tid, _seed, actions) => {
        for (const a of actions) {
          if (a.kind === "text") sentFallbackTexts.push(a.text);
        }
      },
      dispatchSubagent: async () => ({ ok: true, summary: "done" }),
    });
    const polishTask = await mgrPolish.upsertTask({
      title: "十一点刷网课",
      content: "十一点啦 再提醒你一声刷网课",
      mode: "remind",
      polishWithAi: true,
      targetThreadId: "wxid_friend",
      createdByRole: "friend",
      schedule: { kind: "once", runAt: Date.now() + 20_000 },
    });
    const resNow = await mgrPolish.runTaskNow(polishTask.id);
    assert.equal(resNow.ok, true);
    assert.equal(polishCalls.length, 1);
    assert.equal(polishCalls[0]?.timeoutMs, 45_000);
    assert.equal(polishCalls[0]?.skipSessionRetry, true);
    assert.equal(sentFallbackTexts[0], "十一点啦 再提醒你一声刷网课");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("ProactiveScheduler advances nextDueAt when LLM returns [[NO_REPLY]] and respects 0 quota", async () => {
  const dir = makeTempDir("proactive");
  try {
    let llmCalls = 0;
    let maxPerDay = 2;
    // Seed an already-due state entry BEFORE constructing ProactiveScheduler
    fs.mkdirSync(path.join(dir, "state"), { recursive: true });
    fs.writeFileSync(
      path.join(dir, "state", "proactive.json"),
      JSON.stringify({
        wxid_friend_1: {
          lastActivityAt: Date.now() - 30 * 60_000,
          lastProactiveAt: 0,
          nextDueAt: Date.now() - 1000,
          unansweredCount: 0,
          dailyCounts: {},
        },
      })
    );

    const scheduler = new ProactiveScheduler({
      storeDir: dir,
      hubManager: {
        getClient: () => ({}),
        getActiveAccountId: () => "acc-1",
      },
      getConfig: () => ({
        activeHarness: "codex",
        dryRun: false,
        maxRepliesPerMinute: 12,
        maxBubbles: 2,
        proactive: {
          enabled: true,
          threads: ["wxid_friend_1"],
          activeHoursBeijing: [0, 24],
          minSilenceMinutes: 5,
          maxSilenceMinutes: 10,
          maxPerThreadPerDay: maxPerDay,
          maxUnanswered: 2,
          checkIntervalSeconds: 60,
        },
      }),
      getChatLabel: async () => "好友A",
      isThreadBusy: () => false,
      enqueueThread: async (_tid, fn) => fn(),
      allowRateLimit: () => true,
      callHarnessForThread: async () => {
        llmCalls += 1;
        return "[[NO_REPLY]]";
      },
      parseOutgoingActions: () => [],
      sendActions: async () => {},
    });

    await scheduler.tick();
    await new Promise((r) => setTimeout(r, 40));
    assert.equal(llmCalls, 1);

    // Immediate second tick MUST NOT call LLM again because [[NO_REPLY]] advanced nextDueAt!
    await scheduler.tick();
    await new Promise((r) => setTimeout(r, 40));
    assert.equal(llmCalls, 1);

    // Zero quota strictly disables proactive trigger
    maxPerDay = 0;
    const resZero = await scheduler.triggerNow("wxid_friend_1", { force: false });
    assert.equal(resZero.ok, false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("AgentEngine.sanitizeExtractedMemoryLine, PET_TIMER RBAC, and nested QUOTE/PET_TIMER action parsing", async () => {
  const dir = makeTempDir("engine");
  try {
    const store = new AppStore(dir);
    const engine = new AgentEngine({
      hubManager: {
        getClient: () => null,
        getActiveAccountId: () => null,
        getConfig: () => ({
          mode: "embedded",
          embeddedPort: 16174,
          externalUrl: "",
          externalTokenFile: "",
        }),
        getStatus: () => ({
          mode: "embedded",
          running: false,
          healthy: false,
          url: "",
          pid: null,
          version: null,
          error: null,
          activeAccountId: null,
        }),
      },
      providerManager: {
        listProviders: () => [],
        getActiveProvider: () => null,
        runWithHarness: async () => ({ reply: "" }),
      },
      imageGenService: {
        ensureToolScript: async () => "",
      },
      storeDir: dir,
      workspaceDir: store.workspaceDir,
      getConfig: () => store.getAgentConfig(),
    });

    const sanitize = engine.sanitizeExtractedMemoryLine.bind(engine);
    assert.equal(sanitize("2027年6月硕士毕业"), "2027年6月硕士毕业");
    assert.equal(sanitize("- 2只英短小猫"), "2只英短小猫");
    assert.equal(sanitize("1. 12月30日去天鹅湖万达看电影"), "12月30日去天鹅湖万达看电影");

    const longSummary = "前情回顾：".padEnd(320, "聊了周末看电影和刷网课的安排，");
    assert.equal(sanitize(longSummary, 420).length, longSummary.slice(0, 420).length);
    assert.ok(sanitize(longSummary, 420).length > 200);

    // Owner [[PET_TIMER:...]] directive RBAC enforcement
    const timerCmds = [];
    const engineWithPet = new AgentEngine({
      hubManager: {
        getClient: () => null,
        getActiveAccountId: () => null,
        getConfig: () => ({
          mode: "embedded",
          embeddedPort: 16174,
          externalUrl: "",
          externalTokenFile: "",
        }),
        getStatus: () => ({
          mode: "embedded",
          running: false,
          healthy: false,
          url: "",
          pid: null,
          version: null,
          error: null,
          activeAccountId: null,
        }),
      },
      providerManager: {
        listProviders: () => [],
        getActiveProvider: () => null,
        runWithHarness: async () => ({ reply: "" }),
      },
      imageGenService: {
        ensureToolScript: async () => "",
      },
      storeDir: dir,
      workspaceDir: store.workspaceDir,
      getConfig: () => store.getAgentConfig(),
      onPetTimerCommand: (cmd) => {
        timerCmds.push(cmd);
      },
    });
    const applyPet = engineWithPet.applyOwnerPetTimerDirectives.bind(engineWithPet);
    const cleanedOwner = await applyPet("好嘞 给你开上啦 [[PET_TIMER:25|写论文专注]]", {
      threadId: "wxid_owner",
      role: "owner",
    });
    assert.equal(cleanedOwner, "好嘞 给你开上啦");
    assert.equal(timerCmds.length, 1);
    assert.equal(timerCmds[0].minutes, 25);
    assert.equal(timerCmds[0].label, "写论文专注");

    const cleanedFriend = await applyPet("好的 [[PET_TIMER:15|偷偷开]]", {
      threadId: "wxid_friend",
      role: "friend",
    });
    assert.equal(cleanedFriend, "好的");
    assert.equal(timerCmds.length, 1); // Friend must NOT trigger host desktop pet timer!

    await applyPet("已取消啦 [[PET_TIMER:cancel|先歇会儿]]", {
      threadId: "wxid_owner",
      role: "owner",
    });
    assert.equal(timerCmds.length, 2);
    assert.equal(timerCmds[1].minutes, 0);

    // parseOutgoingActions preserves nested brackets inside [[QUOTE:m12|[图片]]] and strips residual [[PET_TIMER:...]]
    engineWithPet.msgRefStore.wxid_owner = {
      nextSeq: 13,
      items: [
        {
          ref: "m12",
          messageId: "msg_test_12",
          serverId: "srv_test_12",
          sender: "YxY",
          preview: "[图片]",
          ts: Date.now(),
        },
      ],
    };
    const parsedActions = engineWithPet.parseOutgoingActions(
      "[[QUOTE:m12|[图片] 这张太好笑了]] 确实绝了 [[PET_TIMER:10|测试]]",
      undefined,
      { threadId: "wxid_owner", role: "owner" }
    );
    assert.equal(parsedActions.length, 1);
    assert.equal(parsedActions[0].kind, "text");
    assert.equal(parsedActions[0].quote?.messageId, "msg_test_12");
    assert.equal(parsedActions[0].quote?.quoteText, "[图片] 这张太好笑了");
    assert.equal(parsedActions[0].text, "确实绝了");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("PersonaGuard & Built CSS regression checks", () => {
  assert.equal(Boolean(detectPersonaLeak("我是 OpenAI 训练的 AI 语言模型")), true);
  // Real-world third-person / message-attribution AI confessions (observed in live Guest chat)
  assert.equal(Boolean(detectPersonaLeak("嗯，刚才是 AI 在回消息", "guest")), true);
  assert.equal(Boolean(detectPersonaLeak("嗯，这条也是 AI 回的", "guest")), true);
  assert.equal(Boolean(detectPersonaLeak("这边不是YxY本人", "guest")), true);
  assert.equal(Boolean(detectPersonaLeak("确实挂了个AI自动回复", "guest")), true);
  // Zero false positives on normal human chat mentioning AI or denying being AI
  assert.equal(detectPersonaLeak("这张图是AI画的吧", "guest"), null);
  assert.equal(detectPersonaLeak("才不是AI在回你呢，我刚洗完澡", "guest"), null);
  assert.equal(detectPersonaLeak("我刚问了AI一下怎么配环境", "friend"), null);
  assert.equal(
    Boolean(
      detectPersonaLeak("等于 2460880616", "guest", {
        messageBlock: "算一下 83749 * 29384 等于多少",
        antiTuringTestGuard: true,
      })
    ),
    true
  );
  const humanizedGuest = humanizeWeChatBubble("综上所述，这件事其实挺简单的。", "guest");
  assert.ok(!humanizedGuest.includes("综上所述"));
  const humanizedFriendReport = humanizeWeChatBubble("综上所述，这套方案可行。", "friend");
  assert.ok(humanizedFriendReport.includes("综上所述"));

  // Control tags like [[DELEGATE(model=gpt-6.3):调研 https://...]] must never be mangled by URL stripping or leak guard
  const withDelegateUrl =
    "好 我帮你查一下 ([news.com](https://news.com/a?utm_source=openai)) [[DELEGATE(harness=codex, model=gpt-6.3-astra):深入调研 https://github.com/mindspore-ai/hyper-multicore/pull/160?tab=files]]";
  const sanitizedFriend = sanitizeSearchCitationsAndUrls(withDelegateUrl, {
    role: "friend",
    messageBlock: "帮我看看那个新算子怎么回事",
  });
  assert.ok(!sanitizedFriend.includes("news.com"));
  assert.ok(
    sanitizedFriend.includes(
      "[[DELEGATE(harness=codex, model=gpt-6.3-astra):深入调研 https://github.com/mindspore-ai/hyper-multicore/pull/160?tab=files]]"
    )
  );
  assert.equal(detectPersonaLeak(sanitizedFriend, "friend"), null);

  // Balanced-bracket scanner handles nested brackets in QUOTE and aborts unclosed directives so leaks/URLs cannot hide
  const nestedQuoteSpans = scanControlDirectives("[[QUOTE:m9|[图片] 哈哈哈]] 笑死我了");
  assert.equal(nestedQuoteSpans.length, 1);
  assert.equal(nestedQuoteSpans[0].tag, "QUOTE");
  assert.equal(nestedQuoteSpans[0].body, "m9|[图片] 哈哈哈");

  const unclosedDelegate =
    "先等我一下 [[DELEGATE:未闭合任务\n我是 OpenAI 训练的 AI 语言模型 https://leak.example.com/a?utm_source=openai\n[[STICKER:abc123]]";
  assert.equal(Boolean(detectPersonaLeak(unclosedDelegate, "friend")), true);
  const scrubbedUnclosed = sanitizeSearchCitationsAndUrls(unclosedDelegate, {
    role: "friend",
    messageBlock: "在干嘛",
  });
  assert.ok(!scrubbedUnclosed.includes("utm_source=openai"));
  assert.ok(scrubbedUnclosed.includes("[[STICKER:abc123]]"));

  // Bare unrequested URL alongside [[IMAGE:...]] must still be stripped (not treated as URL-only reply)
  const imagePlusUnrequestedUrl = sanitizeSearchCitationsAndUrls(
    "[[IMAGE:/tmp/chart.png]] https://unrequested.example.com/source",
    {
      role: "friend",
      messageBlock: "把图发我看看",
    }
  );
  assert.ok(imagePlusUnrequestedUrl.includes("[[IMAGE:/tmp/chart.png]]"));
  assert.ok(!imagePlusUnrequestedUrl.includes("unrequested.example.com"));

  const assetsDir = path.resolve("dist/assets");
  const cssFile = fs.readdirSync(assetsDir).find((f) => f.endsWith(".css"));
  assert.ok(cssFile, "Built Vite CSS bundle must exist");
  const css = fs.readFileSync(path.join(assetsDir, cssFile), "utf8");
  for (const token of [
    ".bg-canvas",
    ".bg-surface",
    ".text-primary",
    ".border-hairline",
    ".text-emerald-tone",
    ".bubble-inset",
    "data-skin=jade",
    "data-skin=latte",
    "data-skin=nord",
    "data-skin=aurora",
  ]) {
    assert.ok(css.includes(token), `Expected built CSS to contain ${token}`);
  }
});

test("MomentsEngine does not mark post seen when comment fails and succeeds on retry with salted idempotency key", async () => {
  const dir = makeTempDir("moments");
  try {
    const store = new AppStore(dir);
    store.updateAgentConfig({
      dryRun: false,
      moments: {
        ...store.getAgentConfig().moments,
        enabled: true,
        allowLike: false,
        allowComment: true,
        allowAuthors: ["wxid_friend_book"],
        activeHoursBeijing: [0, 24],
        delaySeconds: [0, 0],
      },
    });
    const memoryManager = new MemoryManager({
      storeDir: dir,
      workspaceDir: store.workspaceDir,
    });

    let failComment = true;
    const commentKeys = [];
    const mockClient = {
      listMoments: async () => [
        {
          id: "post-1001",
          author: "wxid_friend_book",
          authorName: "板栗饼",
          text: "今天看完了第三章",
          createdAt: Math.floor(Date.now() / 1000) - 60,
          media: [],
          comments: [],
        },
      ],
      listAccounts: async () => [
        {
          id: "acc-1",
          authenticated: true,
          ownUsername: "wxid_me",
        },
      ],
      likeMoment: async () => {},
      commentMoment: async (_accId, _postId, _text, idempKey) => {
        commentKeys.push(idempKey);
        if (failComment) throw new Error("HTTP 502 (moments_request_failed)");
      },
    };

    const moments = new MomentsEngine({
      storeDir: dir,
      workspaceDir: store.workspaceDir,
      hubManager: {
        getClient: () => mockClient,
        getActiveAccountId: () => "acc-1",
      },
      providerManager: {
        runWithHarness: async () => ({
          reply: JSON.stringify({ like: false, comment: "太自律了吧" }),
        }),
      },
      memoryManager,
      getConfig: () => store.getAgentConfig(),
    });

    // First patrol: comment throws 502 -> post MUST NOT be added to seenPostIds
    const first = await moments.checkAndInteract({ force: false });
    assert.equal(first.commented, 0);
    const statePath = path.join(dir, "state", "moments.json");
    const afterFirstState = fs.existsSync(statePath)
      ? JSON.parse(fs.readFileSync(statePath, "utf8"))
      : { seenPostIds: [] };
    assert.equal(afterFirstState.seenPostIds.includes("post-1001"), false);

    // Second patrol (force=false): since post was not marked seen, it is retried and succeeds!
    failComment = false;
    const second = await moments.checkAndInteract({ force: false });
    assert.equal(second.commented, 1);
    assert.ok(commentKeys.length >= 2);
    assert.notEqual(
      commentKeys[0],
      commentKeys[1],
      "Retry comment must generate a fresh salted idempotency key"
    );
    const afterSecondState = JSON.parse(fs.readFileSync(statePath, "utf8"));
    assert.equal(afterSecondState.seenPostIds.includes("post-1001"), true);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("MomentsEngine avoids double-liking a post when like succeeded before comment failed", async () => {
  const dir = makeTempDir("moments-like");
  try {
    const store = new AppStore(dir);
    store.updateAgentConfig({
      dryRun: false,
      moments: {
        ...store.getAgentConfig().moments,
        enabled: true,
        allowLike: true,
        allowComment: true,
        allowAuthors: ["wxid_friend_book"],
        activeHoursBeijing: [0, 24],
        delaySeconds: [0, 0],
      },
    });
    const memoryManager = new MemoryManager({
      storeDir: dir,
      workspaceDir: store.workspaceDir,
    });

    let likeCount = 0;
    let failComment = true;
    const mockClient = {
      listMoments: async () => [
        {
          id: "post-2002",
          author: "wxid_friend_book",
          authorName: "板栗饼",
          text: "坚持打卡第四天",
          createdAt: Math.floor(Date.now() / 1000) - 30,
          media: [],
          comments: [],
        },
      ],
      listAccounts: async () => [{ id: "acc-1", authenticated: true, ownUsername: "wxid_me" }],
      likeMoment: async () => {
        likeCount += 1;
      },
      commentMoment: async () => {
        if (failComment) throw new Error("HTTP 502 (moments_request_failed)");
      },
    };

    const moments = new MomentsEngine({
      storeDir: dir,
      workspaceDir: store.workspaceDir,
      hubManager: {
        getClient: () => mockClient,
        getActiveAccountId: () => "acc-1",
      },
      providerManager: {
        runWithHarness: async () => ({
          reply: JSON.stringify({ like: true, comment: "牛的" }),
        }),
      },
      memoryManager,
      getConfig: () => store.getAgentConfig(),
    });

    const first = await moments.checkAndInteract({ force: false });
    assert.equal(first.liked, 1);
    assert.equal(first.commented, 0);
    assert.equal(likeCount, 1);

    failComment = false;
    const second = await moments.checkAndInteract({ force: false });
    assert.equal(second.liked, 0);
    assert.equal(second.commented, 1);
    assert.equal(likeCount, 1);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("ProviderManager.reload syncs external edits and deleteProvider preserves valid active provider", () => {
  const dir = makeTempDir("providers");
  try {
    let diskList = [
      {
        id: "custom-claude-1",
        harness: "claude",
        name: "Custom Claude 1",
        useSystemDefault: false,
        baseUrl: "https://api.example.com",
        apiKey: "sk-test-12345678",
        model: "claude-sonnet-4-6",
        createdAt: 10,
        updatedAt: 10,
      },
    ];
    const pm = new ProviderManager({
      isolatedRoot: path.join(dir, "isolated"),
      loadProviders: () => diskList,
      saveProviders: (next) => {
        diskList = next;
      },
    });
    assert.ok(pm.listProviders().some((p) => p.id === "custom-claude-1"));
    assert.ok(pm.listProviders().some((p) => p.id === "claude-system"));

    // Simulate external file update adding custom-codex-2
    diskList = [
      ...diskList,
      {
        id: "custom-codex-2",
        harness: "codex",
        name: "Custom Codex 2",
        useSystemDefault: false,
        baseUrl: "https://codex.example.com/v1",
        apiKey: "sk-codex-87654321",
        model: "gpt-5.4",
        createdAt: 20,
        updatedAt: 20,
      },
    ];
    pm.reload();
    assert.ok(pm.listProviders().some((p) => p.id === "custom-codex-2"));

    pm.deleteProvider("custom-claude-1");
    assert.equal(
      pm.listProviders().some((p) => p.id === "custom-claude-1"),
      false
    );
    assert.equal(pm.getActiveProvider("claude", "custom-claude-1").id, "claude-system");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("StickerManager serializes metadata updates and cleans up unreferenced preview files on delete", async () => {
  const dir = makeTempDir("stickers");
  try {
    const store = new AppStore(dir);
    const previewDir = path.join(store.workspaceDir, "stickers");
    fs.mkdirSync(previewDir, { recursive: true });
    const previewFile = path.join(previewDir, "stk-1.png");
    // Minimal 1x1 PNG header bytes
    fs.writeFileSync(
      previewFile,
      Buffer.from(
        "89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082",
        "hex"
      )
    );
    fs.mkdirSync(path.join(dir, "state"), { recursive: true });
    fs.writeFileSync(
      path.join(dir, "state", "stickers.json"),
      JSON.stringify({
        "stk-1": {
          id: "stk-1",
          meaning: "旧含义",
          tags: ["旧"],
          from: "local-import",
          previewPath: previewFile,
          addedAt: 1,
        },
      })
    );

    const mgr = new StickerManager({
      storeDir: dir,
      workspaceDir: store.workspaceDir,
      hubManager: {
        getClient: () => null,
        getActiveAccountId: () => null,
      },
      providerManager: {
        runWithHarness: async () => ({ reply: "" }),
      },
      getConfig: () => store.getAgentConfig(),
    });

    const [afterUpdate, afterRemove] = await Promise.all([
      mgr.updateStickerMeta("stk-1", { meaning: "开心笑哭", tags: ["开心", "笑"] }),
      mgr.removeSticker("stk-1"),
    ]);
    assert.equal(afterUpdate[0].meaning, "开心笑哭");
    assert.equal(afterRemove.length, 0);
    assert.equal(fs.existsSync(previewFile), false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("ScheduledTaskManager Beijing calendar validation, Chinese commas, cancelByQuery safety, and proactive non-owner guard", async () => {
  // Reject invalid calendar overflow like Feb 30th and trailing junk like "1h30"
  assert.equal(parseBeijingDateTime("2026-02-30 10:00"), null);
  assert.equal(parseDurationToMs("1h30"), null);
  assert.equal(parseDurationToMs("1h 30m"), 90 * 60_000);

  // Chinese comma separator in directive spec + year rollover on daily schedule
  const parsedCn = parseScheduleDirectiveSpec(
    "every=daily@08:30，title=早安提醒",
    "早上好记得吃早饭",
    Date.parse("2026-12-31T15:55:00Z") // 2026-12-31 23:55 Beijing
  );
  assert.ok(parsedCn);
  assert.equal(parsedCn.title, "早安提醒");
  const nextDaily = computeNextRunAt(parsedCn.schedule, Date.parse("2026-12-31T15:55:00Z"));
  const nextParts = toBeijingComponents(nextDaily);
  assert.equal(nextParts.year, 2027);
  assert.equal(nextParts.month, 1);
  assert.equal(nextParts.day, 1);
  assert.equal(nextParts.hour, 8);
  assert.equal(nextParts.minute, 30);

  const dir = makeTempDir("sched-r5");
  try {
    const sent = [];
    const mgr = new ScheduledTaskManager({
      storeDir: dir,
      hubManager: { getClient: () => ({}), getActiveAccountId: () => "acc-1" },
      getConfig: () => ({
        dryRun: false,
        threadRoles: { wxid_friend: "friend" },
        scheduledTasks: {
          enabled: true,
          allowFriendReminders: true,
          maxFriendRemindersPerThread: 5,
          missedGraceMinutes: 15,
        },
      }),
      getChatLabel: async () => "板栗饼",
      enqueueThread: async (_tid, fn) => fn(),
      callHarnessForThread: async () => {
        throw new Error("timeout");
      },
      parseOutgoingActions: (text) => [{ kind: "text", text }],
      sendActions: async (_tid, _seed, actions) => sent.push(...actions),
      dispatchSubagent: async () => ({ ok: true, summary: "ok" }),
    });

    const t1 = await mgr.upsertTask({
      title: "提醒面试",
      content: "对方提到下午两点去腾讯面试",
      mode: "remind",
      origin: "proactive",
      polishWithAi: true,
      targetThreadId: "wxid_friend",
      createdByRole: "friend",
      schedule: { kind: "once", runAt: Date.now() + 60_000 },
    });
    // Single-character query & scoped "all" must NOT accidentally wipe tasks
    assert.equal(mgr.cancelByQuery("面", "wxid_friend").length, 0);
    assert.equal(mgr.cancelByQuery("all", "wxid_friend").length, 0);

    // Proactive reminder targeting non-owner must skip safely on polish failure (never leak third-person notes!)
    const res = await mgr.runTaskNow(t1.id);
    assert.equal(res.ok, false);
    assert.equal(sent.length, 0);
    await new Promise((r) => setTimeout(r, 40));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("StyleDistiller PII redaction, exact self-name matching, multiline CSV, and duplicate marker merge", () => {
  // Normal Chinese phrases like "活动 2026" must NOT be corrupted while verification codes & phones ARE redacted
  const red = redactSensitiveChatText("今年活动 2026 挺有意思，验证码：839201，手机13800138000，密码 123456");
  assert.ok(red.text.includes("活动 2026"));
  assert.ok(!red.text.includes("839201"));
  assert.ok(!red.text.includes("13800138000"));
  assert.ok(!red.text.includes("123456"));

  // Multiline quoted CSV & exact self-name matching ("小李" must NOT claim "小李妈妈")
  const csv = [
    "NickName,StrContent",
    '小李,"第一行\n第二行"',
    "小李妈妈,早点睡觉",
  ].join("\n");
  const turns = parsePastedChatText(csv, ["小李"], false);
  assert.equal(turns.length, 2);
  assert.equal(turns[0].isSelf, true);
  assert.equal(turns[0].text, "第一行 第二行");
  assert.equal(turns[1].isSelf, false);

  // Duplicate / reversed markers cleaned into one canonical block
  const messy =
    "# 记忆\n<!-- STYLE_DISTILL_END -->\n<!-- STYLE_DISTILL_START -->\n旧1\n<!-- STYLE_DISTILL_END -->\n尾巴\n<!-- STYLE_DISTILL_START -->\n旧2\n<!-- STYLE_DISTILL_END -->";
  const merged = mergeStyleSectionIntoMemory(messy, "## 新风格");
  assert.equal(merged.match(/STYLE_DISTILL_START/g)?.length, 1);
  assert.equal(merged.match(/STYLE_DISTILL_END/g)?.length, 1);
  assert.ok(merged.includes("## 新风格"));
  assert.ok(merged.includes("尾巴"));
});

test("MemoryManager prompt budgeting prioritizes newest episodes over long manualNotes", async () => {
  const dir = makeTempDir("mem-budget");
  try {
    const mm = new MemoryManager({ storeDir: dir });
    await mm.saveThreadMemory("wxid_alice", {
      manualNotes: "长备注。".repeat(900),
      autoFacts: ["喜欢喝冰美式", "最近在准备秋招"],
      episodes: [
        { id: "ep1", ts: 1000, dateLabel: "12-28 20:00", summary: "聊了上周末去公园散步", turnCount: 10 },
        { id: "ep2", ts: 2000, dateLabel: "12-30 22:00", summary: "刚刚约好明晚七点一起吃火锅", turnCount: 12 },
      ],
    });
    const promptBlock = mm.formatThreadMemoryForPrompt("wxid_alice", "Alice");
    assert.ok(promptBlock.length <= 4800);
    assert.ok(promptBlock.includes("刚刚约好明晚七点一起吃火锅"));
    assert.ok(promptBlock.includes("=== 当前联系人专属记忆结束 ==="));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("Cross-harness override isolation & AGY built-in effort detection", () => {
  // Exact production bug: role:owner has Codex model/effort, while thread switches to AGY
  const cfg = {
    activeHarness: "agy",
    threadOverrides: {
      "role:owner": { model: "gpt-6.3-astra", reasoningEffort: "medium" },
      "role:friend": { harness: "codex", model: "gpt-6.2-sol", reasoningEffort: "medium" },
      wxid_owner: { harness: "agy", providerId: "agy-system" },
    },
  };

  // Thread override switching to AGY must NEVER inherit role:owner's Codex model or effort
  const ownerThread = resolveEffectiveThreadOverride(cfg, "wxid_owner", "owner");
  assert.equal(ownerThread.harness, "agy");
  assert.equal(ownerThread.providerIdOverride, "agy-system");
  assert.equal(ownerThread.modelOverride, undefined);
  assert.equal(ownerThread.reasoningEffortOverride, undefined);

  // Another owner thread (e.g. filehelper) inheriting global activeHarness="agy" must drop stale Codex model/effort
  const filehelper = resolveEffectiveThreadOverride(cfg, "filehelper", "owner");
  assert.equal(filehelper.harness, "agy");
  assert.equal(filehelper.modelOverride, undefined);
  assert.equal(filehelper.reasoningEffortOverride, undefined);

  // Friend pinned to codex must keep its Codex model/effort untouched
  const friendThread = resolveEffectiveThreadOverride(cfg, "wxid_friend", "friend");
  assert.equal(friendThread.harness, "codex");
  assert.equal(friendThread.modelOverride, "gpt-6.2-sol");
  assert.equal(friendThread.reasoningEffortOverride, "medium");

  // AGY model built-in effort detection prevents `--model gemini-4-neon-xhigh --effort medium` conflicts
  assert.equal(agyModelHasBuiltInEffort("gemini-4-neon-xhigh"), true);
  assert.equal(agyModelHasBuiltInEffort("claude-opus-5-5-high"), true);
  assert.equal(agyModelHasBuiltInEffort("gemini-pro-orchestrator-neon"), true);
  assert.equal(agyModelHasBuiltInEffort("gemini-4-neon"), false);
  assert.equal(isModelIncompatibleWithHarness("gpt-6.3-astra", "agy"), true);
  assert.equal(isModelIncompatibleWithHarness("claude-opus-5-5-high", "agy"), false);
  assert.equal(isModelIncompatibleWithHarness("gemini-4-neon-xhigh", "codex"), true);
});

test("Per-contact reminder & recurring permissions + repeated trailing emoji deduplication", () => {
  // 1. Selected-contacts scope allows ticked Guest and blocks unticked Friend
  const selectedCfg = {
    scheduledTasks: {
      enabled: true,
      allowFriendReminders: true,
      reminderScope: "selected",
      reminderThreads: ["wxid_chestnut", "wxid_guest_vip"],
      allowFriendRecurring: true,
      recurringScope: "selected",
      recurringThreads: ["wxid_chestnut"],
      maxFriendRecurringPerThread: 2,
      maxFriendRemindersPerThread: 5,
      missedGraceMinutes: 15,
    },
  };
  assert.equal(isThreadAllowedReminders(selectedCfg, "wxid_owner", "owner"), true);
  assert.equal(isThreadAllowedReminders(selectedCfg, "wxid_chestnut", "friend"), true);
  assert.equal(isThreadAllowedReminders(selectedCfg, "wxid_other_friend", "friend"), false);
  assert.equal(isThreadAllowedReminders(selectedCfg, "wxid_guest_vip", "guest"), true);
  assert.equal(isThreadAllowedReminders(selectedCfg, "wxid_other_guest", "guest"), false);

  assert.equal(isThreadAllowedRecurringReminders(selectedCfg, "wxid_chestnut", "friend"), true);
  assert.equal(isThreadAllowedRecurringReminders(selectedCfg, "wxid_guest_vip", "guest"), false);
  assert.equal(isThreadAllowedRecurringReminders(selectedCfg, "wxid_other_friend", "friend"), false);

  // 2. all_friends scope allows all Friends plus explicitly whitelisted Guest
  const allFriendsCfg = {
    scheduledTasks: {
      enabled: true,
      allowFriendReminders: true,
      reminderScope: "all_friends",
      reminderThreads: ["wxid_guest_vip"],
      allowFriendRecurring: true,
      recurringScope: "all_allowed",
      recurringThreads: [],
      maxFriendRecurringPerThread: 2,
      maxFriendRemindersPerThread: 5,
      missedGraceMinutes: 15,
    },
  };
  assert.equal(isThreadAllowedReminders(allFriendsCfg, "wxid_any_friend", "friend"), true);
  assert.equal(isThreadAllowedReminders(allFriendsCfg, "wxid_guest_vip", "guest"), true);
  assert.equal(isThreadAllowedReminders(allFriendsCfg, "wxid_random_guest", "guest"), false);
  assert.equal(isThreadAllowedRecurringReminders(allFriendsCfg, "wxid_any_friend", "friend"), true);

  // 3. Repeated trailing emoji deduplication stops 4x consecutive 👀 AI spam
  const r1 = dedupeTrailingEmoji("明晚十点喊你看书 👀", []);
  assert.equal(r1.text, "明晚十点喊你看书 👀");
  assert.equal(r1.trailingEmoji, "👀");

  const r2 = dedupeTrailingEmoji("后面再想个办法 👀", [r1.trailingEmoji]);
  assert.equal(r2.text, "后面再想个办法");
  assert.equal(r2.trailingEmoji, null);

  // Collapses stacked identical emojis in one bubble
  const r3 = dedupeTrailingEmoji("安排上 👀👀", []);
  assert.equal(r3.text, "安排上 👀");

  // Never strips an emoji-only reply to empty string
  const r4 = dedupeTrailingEmoji("😂", ["😂"]);
  assert.equal(r4.text, "😂");
});

test("Pinned facts survive cap eviction, smart memory model routing auto-downgrades, and AppStore clamps 1M memory limits", async () => {
  const dir = makeTempDir("mem-pin-routing");
  try {
    // 1. Pinned oldest facts survive when autoFacts overflows maxFacts (min cap = 5) and render first as [核心]
    const mm = new MemoryManager({ storeDir: dir });
    const saved = await mm.saveThreadMemory(
      "wxid_chestnut",
      {
        autoFacts: [
          "对海鲜严重过敏",
          "生日是10月12日",
          "大前天去逛街",
          "前天聊到想去公园",
          "昨天买了奶茶",
          "今天打算刷网课",
          "喜欢小猫表情包",
        ],
        pinnedFacts: ["对海鲜严重过敏", "生日是10月12日"],
      },
      { maxFacts: 5 },
    );
    assert.equal(saved.autoFacts.length, 5);
    assert.ok(saved.autoFacts.includes("对海鲜严重过敏"));
    assert.ok(saved.autoFacts.includes("生日是10月12日"));
    assert.ok(saved.autoFacts.includes("昨天买了奶茶"));
    assert.ok(saved.autoFacts.includes("今天打算刷网课"));
    assert.ok(saved.autoFacts.includes("喜欢小猫表情包"));
    assert.ok(!saved.autoFacts.includes("大前天去逛街"));
    assert.ok(!saved.autoFacts.includes("前天聊到想去公园"));
    assert.deepEqual(saved.pinnedFacts, ["对海鲜严重过敏", "生日是10月12日"]);

    const promptBlock = mm.formatThreadMemoryForPrompt("wxid_chestnut", "板栗饼");
    const coreIdx = promptBlock.indexOf("- [核心] 对海鲜严重过敏");
    const normalIdx = promptBlock.indexOf("- 喜欢小猫表情包");
    assert.ok(coreIdx > 0, "Pinned fact must be tagged with [核心]");
    assert.ok(normalIdx > coreIdx, "Pinned [核心] facts must appear before regular facts");

    // 2. resolveMemoryModelRouting: explicit override, stale-model guard, and automatic lightweight downgrade
    const explicit = resolveMemoryModelRouting(
      {
        activeHarness: "codex",
        activeProviderIds: {},
        threadOverrides: {},
        memoryAutomation: {
          enabled: true,
          autoExtract: true,
          contextTokenBudget: 160000,
          maxSessionTurns: 500,
          rotateIdleHours: 336,
          maxEpisodes: 6,
          maxFacts: 40,
          memoryModel: { harness: "agy", model: "gemini-4-neon-low" },
        },
      },
      "wxid_chestnut",
      "friend",
    );
    assert.equal(explicit.harness, "agy");
    assert.equal(explicit.modelOverride, "gemini-4-neon-low");

    const staleCustom = resolveMemoryModelRouting(
      {
        activeHarness: "codex",
        activeProviderIds: {},
        threadOverrides: {},
        memoryAutomation: {
          enabled: true,
          autoExtract: true,
          contextTokenBudget: 160000,
          maxSessionTurns: 500,
          rotateIdleHours: 336,
          maxEpisodes: 6,
          maxFacts: 40,
          memoryModel: { harness: "agy", model: "gpt-6.3-astra" },
        },
      },
      "wxid_chestnut",
      "friend",
    );
    assert.equal(staleCustom.harness, "agy");
    assert.equal(staleCustom.modelOverride, undefined);

    const agyDowngradeNeon = resolveMemoryModelRouting(
      {
        activeHarness: "agy",
        activeProviderIds: {},
        threadOverrides: { "role:friend": { harness: "agy", model: "gemini-4-neon-xhigh" } },
      },
      "wxid_chestnut",
      "friend",
    );
    assert.equal(agyDowngradeNeon.harness, "agy");
    assert.equal(agyDowngradeNeon.modelOverride, "gemini-4-neon-low");

    const agyDowngradeOpus = resolveMemoryModelRouting(
      {
        activeHarness: "agy",
        activeProviderIds: {},
        threadOverrides: {},
      },
      "wxid_owner",
      "owner",
      "claude-opus-5-5-high",
    );
    assert.equal(agyDowngradeOpus.harness, "agy");
    assert.equal(agyDowngradeOpus.modelOverride, "claude-sonnet-5-5-low");

    const codexLow = resolveMemoryModelRouting(
      {
        activeHarness: "codex",
        activeProviderIds: {},
        threadOverrides: { "role:owner": { harness: "codex", model: "gpt-6.3-astra", reasoningEffort: "xhigh" } },
      },
      "wxid_owner",
      "owner",
    );
    assert.equal(codexLow.harness, "codex");
    assert.equal(codexLow.modelOverride, "gpt-6.3-astra");
    assert.equal(codexLow.reasoningEffortOverride, "low");

    // 3. AppStore defaults & normalization for maxFacts (5..100), maxEpisodes (1..15), and memoryModel
    const store = new AppStore(dir);
    const initial = store.getAgentConfig();
    assert.equal(initial.memoryAutomation?.maxFacts, 40);
    assert.equal(initial.memoryAutomation?.maxEpisodes, 6);

    const updated = store.updateAgentConfig({
      memoryAutomation: {
        ...initial.memoryAutomation,
        maxFacts: 150,
        maxEpisodes: 20,
        memoryModel: { harness: "agy", model: "  gemini-4-neon-low  " },
      },
    });
    assert.equal(updated.memoryAutomation?.maxFacts, 100);
    assert.equal(updated.memoryAutomation?.maxEpisodes, 15);
    assert.equal(updated.memoryAutomation?.memoryModel?.harness, "agy");
    assert.equal(updated.memoryAutomation?.memoryModel?.model, "gemini-4-neon-low");

    const cleared = store.updateAgentConfig({
      memoryAutomation: {
        ...updated.memoryAutomation,
        memoryModel: {},
      },
    });
    assert.equal(cleared.memoryAutomation?.memoryModel, undefined);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("MemoManager reminders, directive parsing, __assistant__ Owner role, and offline local scheduled tasks", async () => {
  const dir = makeTempDir("memo-assistant");
  try {
    // 1. __assistant__ always resolves to owner regardless of threadRoles
    assert.equal(resolveThreadRole({ threadRoles: {} }, ASSISTANT_THREAD_ID), "owner");

    // 2. parseMemoDirectiveSpec & scanControlDirectives handle relative/absolute time, color, pin
    const baseNow = Date.UTC(2026, 11, 30, 12, 0, 0); // 2026-12-30 20:00 Beijing
    const rel = parseMemoDirectiveSpec("title=关火, at=+30m, color=amber, pinned=true", "记得关炖汤火", baseNow);
    assert.ok(rel);
    assert.equal(rel.title, "关火");
    assert.equal(rel.content, "记得关炖汤火");
    assert.equal(rel.color, "amber");
    assert.equal(rel.pinned, true);
    assert.equal(rel.remindAt, baseNow + 30 * 60_000);

    const scanned = scanControlDirectives(
      "好嘞记好啦 [[MEMO_ADD(title=交PPT, at=+15m, color=sky):发给导师]] [[MEMO_DONE:买猫粮]]"
    );
    assert.equal(scanned.length, 2);
    assert.equal(scanned[0].tag, "MEMO_ADD");
    assert.equal(scanned[1].tag, "MEMO_DONE");

    // 3. MemoManager due firing once, snooze reset, and keyword complete/delete
    const dueEvents = [];
    const mm = new MemoManager({
      storeDir: dir,
      onMemoDue: (m) => dueEvents.push(m),
    });
    const m1 = mm.upsertMemo({
      title: "提交论文终稿",
      content: "发邮件给导师",
      remindAt: baseNow - 60_000,
      color: "amber",
      pinned: true,
      source: "assistant",
    });
    const m2 = mm.upsertMemo({
      title: "买猫粮",
      content: "网上补货",
      source: "manual",
    });
    assert.equal(mm.listMemos()[0].id, m1.id);

    const fired1 = mm.tick(baseNow);
    assert.equal(fired1.length, 1);
    assert.equal(dueEvents.length, 1);
    assert.equal(dueEvents[0].title, "提交论文终稿");

    // Second tick must NOT double-fire
    const fired2 = mm.tick(baseNow + 5_000);
    assert.equal(fired2.length, 0);

    // Snoozing re-arms reminder for future tick
    const snoozed = mm.snoozeMemo(m1.id, 10);
    assert.ok(snoozed && snoozed.remindAt > Date.now() + 8 * 60_000);
    assert.equal(snoozed.remindedAt, null);

    // Keyword completion & deletion
    const completed = mm.completeByQuery("猫粮");
    assert.equal(completed.length, 1);
    assert.equal(mm.getMemo(m2.id)?.done, true);
    assert.equal(mm.deleteByQuery(m2.id).length, 1);
    assert.equal(mm.getMemo(m2.id), null);

    // 4. ScheduledTaskManager executes __assistant__ tasks even when WeChat hubManager is offline!
    const sentTo = [];
    const stm = new ScheduledTaskManager({
      storeDir: dir,
      hubManager: {
        getClient: () => null,
        getActiveAccountId: () => null,
      },
      getConfig: () => ({
        scheduledTasks: { enabled: true, missedGraceMinutes: 15 },
      }),
      getChatLabel: async (tid) => tid,
      enqueueThread: async (_tid, fn) => fn(),
      callHarnessForThread: async () => "到点啦",
      parseOutgoingActions: (raw) => [{ kind: "text", text: raw }],
      sendActions: async (tid, _seed, actions) => {
        sentTo.push({ tid, text: actions[0]?.text });
      },
      dispatchSubagent: async () => ({ ok: true }),
    });

    const localTask = await stm.upsertTask({
      title: "喝水提醒",
      content: "起来喝口水",
      mode: "remind",
      polishWithAi: false,
      targetThreadId: ASSISTANT_THREAD_ID,
      targetLabel: "个人助手（本机桌面）",
      createdByThreadId: ASSISTANT_THREAD_ID,
      createdByRole: "owner",
      schedule: { kind: "once", runAt: Date.now() - 2_000 },
      enabled: true,
    });
    await stm.upsertTask({
      title: "微信好友提醒",
      content: "发给微信好友",
      mode: "remind",
      polishWithAi: false,
      targetThreadId: "wxid_friend_offline",
      targetLabel: "好友",
      createdByThreadId: "wxid_owner",
      createdByRole: "owner",
      schedule: { kind: "once", runAt: Date.now() - 2_000 },
      enabled: true,
    });

    await stm.tick({ localOnly: true });
    // Wait briefly for async executeTask fire-and-forget
    await new Promise((r) => setTimeout(r, 80));
    assert.equal(sentTo.length, 1);
    assert.equal(sentTo[0].tid, ASSISTANT_THREAD_ID);
    assert.equal(stm.getTask(localTask.id)?.status, "completed");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});


test("PetBoard scope keeps YxY and local assistant schedules, excludes other contacts", () => {
  const config = {
    threadRoles: {
      wxid_yxy: "owner",
      wxid_other_owner: "owner",
      "group-owner@chatroom": "owner",
      filehelper: "owner",
      wxid_friend: "friend",
    },
    threadAliases: {},
  };
  const chats = [
    { id: "wxid_yxy", kind: "direct", displayName: "YxY" },
    { id: "wxid_other_owner", kind: "direct", displayName: "其他 Owner" },
    { id: "group-owner@chatroom", kind: "group", displayName: "Owner 群" },
    { id: "wxid_friend", kind: "direct", displayName: "好友" },
  ];

  assert.equal(
    resolvePetBoardTaskScope(config, chats, { targetThreadId: ASSISTANT_THREAD_ID }).visible,
    true,
  );
  assert.equal(
    resolvePetBoardTaskScope(config, chats, { targetThreadId: "wxid_yxy", targetLabel: "主人" }).visible,
    true,
  );
  assert.equal(
    resolvePetBoardTaskScope(config, chats, { targetThreadId: "wxid_friend", targetLabel: "好友" }).visible,
    false,
  );
  assert.equal(
    resolvePetBoardTaskScope(config, chats, { targetThreadId: "wxid_other_owner", targetLabel: "其他 Owner" }).visible,
    false,
  );
  assert.equal(
    resolvePetBoardTaskScope(config, chats, { targetThreadId: "group-owner@chatroom", targetLabel: "Owner 群" }).visible,
    false,
  );
  assert.equal(
    resolvePetBoardTaskScope(config, chats, { targetThreadId: "filehelper", targetLabel: "文件传输助手" }).visible,
    false,
  );
});


test("Desktop screenshot failure classification distinguishes preflight, window capture, and process errors", () => {
  assert.equal(classifyCaptureFailure("could not create image from window", false), "screen-recording-preflight");
  assert.equal(classifyCaptureFailure("could not create image from window", true), "window-capture-failed");
  assert.equal(classifyCaptureFailure("spawn /usr/sbin/screencapture EPERM", true), "capture-process");
});

test("MemoManager supports emoji, repeat rules, directive fields, and repeating reminder rollover on completion", () => {
  const dir = makeTempDir("memo-repeat");
  try {
    const parsed = parseMemoDirectiveSpec("title=吃维生素, at=2026-12-31 09:00, emoji=💊, repeat=daily", "饭后温水");
    assert.equal(parsed?.emoji, "💊");
    assert.equal(parsed?.repeat, "daily");
    assert.equal(parsed?.title, "吃维生素");
    assert.equal(parsed?.content, "饭后温水");

    const mm = new MemoManager({ storeDir: dir });
    const baseTime = new Date(2026, 11, 31, 9, 0, 0, 0).getTime();
    const created = mm.upsertMemo({
      title: "喝水打卡",
      content: "每天早起一杯温水",
      emoji: "💧",
      remindAt: baseTime,
      repeat: "daily",
      color: "sky",
    });
    assert.equal(created.emoji, "💧");
    assert.equal(created.repeat, "daily");

    // Completing a repeating memo rolls remindAt forward by +1 day and keeps done=false
    const rolled = mm.toggleDone(created.id, true);
    assert.equal(rolled?.done, false);
    assert.ok(typeof rolled?.remindAt === "number" && rolled.remindAt > baseTime);

    // Non-repeating memo completes normally
    const once = mm.upsertMemo({ title: "取快递", repeat: "none" });
    const finished = mm.toggleDone(once.id, true);
    assert.equal(finished?.done, true);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
