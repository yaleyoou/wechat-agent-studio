import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  CheckCircle2,
  ExternalLink,
  FileUp,
  Loader2,
  Monitor,
  ShieldCheck,
  Sparkles,
  Upload,
  X,
} from "lucide-react";
import type {
  AgentConfig,
  DistillStyleStats,
  WeChatChat,
} from "@shared/types";
import { NumericInput } from "./NumericInput";

interface StyleDistillerModalProps {
  open: boolean;
  chats: WeChatChat[];
  agentConfig: AgentConfig;
  onClose: () => void;
  onApplyMergedMemory: (mergedMemory: string) => Promise<boolean | void>;
  onNotify: (level: "info" | "success" | "warn" | "error", text: string) => void;
}

export const StyleDistillerModal: React.FC<StyleDistillerModalProps> = ({
  open,
  chats,
  agentConfig,
  onClose,
  onApplyMergedMemory,
  onNotify,
}) => {
  const [selfNamesInput, setSelfNamesInput] = useState("");
  const [rawText, setRawText] = useState("");
  const [importedFilename, setImportedFilename] = useState<string | null>(null);
  const [allLinesAreSelf, setAllLinesAreSelf] = useState(false);
  const [selectedHubThreads, setSelectedHubThreads] = useState<string[]>([]);
  const [hubDirection, setHubDirection] = useState<"incoming" | "outgoing">("incoming");

  // Desktop WeChat automated scraper state
  const [scrapeContact, setScrapeContact] = useState("");
  const [scrapePages, setScrapePages] = useState(10);
  const [useCurrentWindow, setUseCurrentWindow] = useState(false);
  const [scraping, setScraping] = useState(false);
  const [missingPerm, setMissingPerm] = useState<"screen" | "accessibility" | null>(null);

  const [distilling, setDistilling] = useState(false);
  const [applying, setApplying] = useState(false);
  const [previewMarkdown, setPreviewMarkdown] = useState<string | null>(null);
  const [mergedMemory, setMergedMemory] = useState<string | null>(null);
  const [stats, setStats] = useState<DistillStyleStats | null>(null);

  const ownerChat = useMemo(() => {
    const ownerEntry = Object.entries(agentConfig.threadRoles || {}).find(
      ([tid, role]) => role === "owner" && tid !== "filehelper",
    );
    if (!ownerEntry) return null;
    const chat = chats.find((c) => c.id === ownerEntry[0]);
    return {
      id: ownerEntry[0],
      label: agentConfig.threadAliases?.[ownerEntry[0]] || chat?.displayName || ownerEntry[0],
    };
  }, [agentConfig.threadRoles, agentConfig.threadAliases, chats]);

  const wasOpenRef = useRef(false);
  useEffect(() => {
    if (open && !wasOpenRef.current) {
      setPreviewMarkdown(null);
      setMergedMemory(null);
      setStats(null);
      setMissingPerm(null);
      setSelfNamesInput((cur) => (cur.trim() ? cur : ownerChat?.label || ""));
    }
    wasOpenRef.current = open;
  }, [open, ownerChat?.label]);

  const isBusy = scraping || distilling || applying;

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !isBusy) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose, isBusy]);

  if (!open) return null;

  const handleScrapeDesktopWeChat = async () => {
    if (scraping) return;
    if (!useCurrentWindow && !scrapeContact.trim()) {
      onNotify("warn", "请先填写桌面微信里的联系人备注或昵称");
      return;
    }
    if (!window.studio?.scrapeDesktopWeChat) {
      onNotify("warn", "预览模式无法调用桌面微信自动抓取");
      return;
    }

    setScraping(true);
    setMissingPerm(null);
    try {
      const res = await window.studio.scrapeDesktopWeChat({
        contactName: scrapeContact.trim(),
        selfName: selfNamesInput.split(/[,，、;\s]+/)[0]?.trim() || "我",
        pages: scrapePages,
        useCurrentWindow,
      });
      if (!res.ok) {
        if (res.missingPermission) {
          setMissingPerm(res.missingPermission);
        }
        onNotify("warn", res.error || "桌面微信自动抓取未完成");
        return;
      }
      if (res.formattedTranscript) {
        setAllLinesAreSelf(false);
        setRawText((prev) =>
          prev.trim()
            ? `${prev.trim()}\n\n${res.formattedTranscript}`
            : res.formattedTranscript!,
        );
        setImportedFilename(
          `${res.detectedTitle || scrapeContact || "桌面微信"} (${res.selfTurns || 0}条本人/${res.peerTurns || 0}条对方)`,
        );
      }
      onNotify(
        "success",
        `已从「${res.detectedTitle || scrapeContact}」抓出 ${res.totalTurns || 0} 条对话（你本人 ${res.selfTurns || 0} 条），可继续追加其他好友或直接点下方开始提炼`,
      );
    } catch (err) {
      onNotify("error", `抓取失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setScraping(false);
    }
  };

  const handleOpenPermission = async (kind: "screen" | "accessibility") => {
    if (!window.studio?.requestMacPermission) return;
    try {
      await window.studio.requestMacPermission(kind);
    } catch (err) {
      onNotify("error", `打开系统权限设置失败：${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const handleImportFile = async () => {
    if (!window.studio?.pickChatExportFile) {
      onNotify("warn", "预览模式无法打开本地文件选择器");
      return;
    }
    try {
      const res = await window.studio.pickChatExportFile();
      if (res.canceled) return;
      if (!res.ok || !res.content) {
        onNotify("error", res.error || "读取聊天记录文件失败");
        return;
      }
      setRawText((prev) => (prev.trim() ? `${prev.trim()}\n\n${res.content}` : res.content!));
      setImportedFilename(res.filename || "已导入文件");
      onNotify("success", `已导入 ${res.filename}（${Math.round((res.byteLength || 0) / 1024)} KB）`);
    } catch (err) {
      onNotify("error", `导入失败：${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const toggleHubThread = (tid: string) => {
    setSelectedHubThreads((prev) =>
      prev.includes(tid) ? prev.filter((x) => x !== tid) : [...prev, tid],
    );
  };

  const handleDistill = async () => {
    if (distilling) return;
    if (!rawText.trim() && selectedHubThreads.length === 0) {
      onNotify("warn", "请先从桌面微信抓取、粘贴聊天记录，或勾选已有会话");
      return;
    }
    if (!window.studio?.distillSpeakingStyle) {
      onNotify("warn", "预览模式无法调用风格蒸馏");
      return;
    }

    const selfNames = selfNamesInput
      .split(/[,，、;\s]+/)
      .map((s) => s.trim())
      .filter(Boolean);

    setDistilling(true);
    setPreviewMarkdown(null);
    setMergedMemory(null);
    setStats(null);
    try {
      const res = await window.studio.distillSpeakingStyle({
        selfNames: selfNames.length ? selfNames : ["我"],
        rawText,
        allLinesAreSelf,
        hubThreadIds: selectedHubThreads,
        hubDirection,
        applyToMemory: false,
      });
      if (!res.ok || !res.markdown) {
        onNotify("warn", res.error || "风格蒸馏失败");
        if (res.stats) setStats(res.stats);
        return;
      }
      setPreviewMarkdown(res.markdown);
      setMergedMemory(res.mergedMemory || null);
      setStats(res.stats || null);
      onNotify("success", `已从 ${res.stats?.sampleCount || 0} 条发言提炼出说话风格，确认后可一键写入`);
    } catch (err) {
      onNotify("error", `蒸馏失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setDistilling(false);
    }
  };

  const handleApply = async () => {
    if (!previewMarkdown?.trim() || applying) return;
    if (!mergedMemory || !mergedMemory.trim()) {
      onNotify("error", "生成结果为空，请重新提炼后再写入");
      return;
    }
    setApplying(true);
    try {
      const START = "<!-- STYLE_DISTILL_START -->";
      const END = "<!-- STYLE_DISTILL_END -->";
      const sIdx = mergedMemory.indexOf(START);
      const eIdx = mergedMemory.indexOf(END);
      const finalMem =
        sIdx >= 0 && eIdx > sIdx
          ? `${mergedMemory.slice(0, sIdx)}${START}\n${previewMarkdown.trim()}\n${END}${mergedMemory.slice(eIdx + END.length)}`
          : mergedMemory;
      const ok = await onApplyMergedMemory(finalMem);
      if (ok === false) return;
      onNotify("success", "已将提炼出的聊天风格合并写入全局人设（memory.md），下轮对话立即生效");
      onClose();
    } catch (err) {
      onNotify("error", `写入失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setApplying(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[var(--bg-backdrop)] backdrop-blur-[2px] flex items-center justify-center p-4"
      onMouseDown={(e) => {
        if (!isBusy && e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="studio-card w-full max-w-[700px] max-h-[90vh] flex flex-col overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-3.5 border-b border-hairline flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-accent" />
            <span className="text-[14px] font-semibold text-primary">
              蒸馏聊天风格
            </span>
          </div>
          <button
            type="button"
            disabled={isBusy}
            onClick={onClose}
            className="text-muted hover:text-primary p-1 rounded-md disabled:opacity-40"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 overflow-y-auto">
          {!previewMarkdown ? (
            <>
              {/* One-Click Desktop WeChat Automated Grabber */}
              <div className="p-3.5 rounded-xl bg-surface-2/70 border border-hairline space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-[13px] font-medium text-primary">
                    <Monitor className="w-4 h-4 text-accent shrink-0" />
                    <span>从桌面版微信自动翻页抓取</span>
                  </div>
                  <label className="flex items-center gap-1.5 text-[12px] text-secondary cursor-pointer">
                    <input
                      type="checkbox"
                      checked={useCurrentWindow}
                      onChange={(e) => setUseCurrentWindow(e.target.checked)}
                      className="w-3.5 h-3.5 accent-emerald-500"
                    />
                    <span>不搜索，直接抓当前已打开窗口</span>
                  </label>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {!useCurrentWindow && (
                    <input
                      type="text"
                      value={scrapeContact}
                      onChange={(e) => setScrapeContact(e.target.value)}
                      placeholder="输入联系人备注或昵称…"
                      className="studio-input flex-1 min-w-[180px] h-9 px-3 text-[13px]"
                    />
                  )}
                  <label className="flex items-center gap-1.5 text-[12px] text-muted">
                    <span>上翻</span>
                    <NumericInput
                      min={2}
                      max={25}
                      fallback={10}
                      value={scrapePages}
                      onChange={setScrapePages}
                      className="studio-input w-14 h-9 px-2 text-right font-mono text-[12.5px]"
                    />
                    <span>屏</span>
                  </label>

                  <button
                    type="button"
                    disabled={scraping}
                    onClick={() => void handleScrapeDesktopWeChat()}
                    className="studio-btn studio-btn-primary h-9 px-3.5 text-[12.5px]"
                  >
                    {scraping ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>正在翻页识图，请松开键鼠…</span>
                      </>
                    ) : (
                      <>
                        <Monitor className="w-3.5 h-3.5" />
                        <span>自动抓取到下方</span>
                      </>
                    )}
                  </button>
                </div>

                {missingPerm && (
                  <div className="px-3 py-2 rounded-lg bg-[var(--amber-soft)] text-amber-tone text-[12px] flex items-center justify-between gap-2">
                    <span>
                      需要开启 WeChat Agent Studio 的「
                      {missingPerm === "accessibility" ? "辅助功能（勾选即生效，无需重启）" : "屏幕录制"}
                      」权限才能操控微信翻页识图
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleOpenPermission(missingPerm)}
                      className="studio-btn studio-btn-secondary h-7 px-2.5 text-[11.5px] shrink-0"
                    >
                      <ExternalLink className="w-3 h-3" />
                      <span>打开系统设置</span>
                    </button>
                  </div>
                )}

                <div className="flex items-center gap-1.5 text-[11.5px] text-muted">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-tone shrink-0" />
                  <span>
                    仅执行切窗与向上滚轮 + Vision 左右气泡分离（绝不点输入框、零误发），临时截图读完即删，敏感数字本地自动脱敏。
                  </span>
                </div>
              </div>

              {/* Self Name Input */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-[12.5px] font-medium text-secondary">
                    本人昵称标识（用于筛出本人发言）
                  </label>
                  <input
                    type="text"
                    value={selfNamesInput}
                    onChange={(e) => setSelfNamesInput(e.target.value)}
                    placeholder="多个昵称用逗号分隔，例如：我, 微信昵称"
                    className="studio-input w-full h-9 px-3 text-[13px]"
                  />
                </div>

                <div className="flex items-end pb-1">
                  <label className="flex items-center gap-2 text-[12.5px] text-secondary cursor-pointer">
                    <input
                      type="checkbox"
                      checked={allLinesAreSelf}
                      onChange={(e) => setAllLinesAreSelf(e.target.checked)}
                      className="w-4 h-4 accent-emerald-500"
                    />
                    <span>下方每行全是我自己说的话</span>
                  </label>
                </div>
              </div>

              {/* Captured / Pasted Corpus */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-[12.5px] font-medium text-secondary">
                    抓取结果 / 粘贴聊天记录（可多次抓取不同好友累加）
                  </label>
                  <div className="flex items-center gap-2">
                    {importedFilename && (
                      <span className="text-[11.5px] text-emerald-tone truncate max-w-[220px]">
                        {importedFilename}
                      </span>
                    )}
                    {rawText && (
                      <button
                        type="button"
                        onClick={() => {
                          setRawText("");
                          setImportedFilename(null);
                        }}
                        className="text-[11.5px] text-muted hover:text-rose-tone"
                      >
                        清空
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void handleImportFile()}
                      className="studio-btn studio-btn-secondary h-7 px-2.5 text-[12px]"
                    >
                      <FileUp className="w-3.5 h-3.5" />
                      <span>导入文件</span>
                    </button>
                  </div>
                </div>
                <textarea
                  rows={7}
                  value={rawText}
                  onChange={(e) => setRawText(e.target.value)}
                  placeholder={
                    "点上方「自动抓取到下方」会自动填入按左右气泡分离好的对话，也可以直接粘贴聊天记录或导入导出文件…"
                  }
                  className="studio-input w-full px-3 py-2 text-[12.5px] font-mono leading-relaxed resize-y"
                />
                <div className="flex items-center justify-between text-[11.5px] text-muted">
                  <span>支持桌面微信自动翻页识图、复制粘贴或 JSON/CSV/TXT 导出文件</span>
                  <span className="font-mono">{rawText.length.toLocaleString()} 字符</span>
                </div>
              </div>

              {/* Optional: Also pull from current Hub chats */}
              {chats.length > 0 && (
                <div className="space-y-2 pt-1 border-t border-hairline">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[12.5px] font-medium text-secondary">
                      可选：顺带拉取当前软件里已有会话的发言
                    </span>
                    <div className="inline-flex rounded-lg bg-surface-2 p-0.5 text-[11.5px]">
                      <button
                        type="button"
                        onClick={() => setHubDirection("incoming")}
                        className={`px-2 py-0.5 rounded ${
                          hubDirection === "incoming"
                            ? "bg-surface text-primary font-medium"
                            : "text-muted"
                        }`}
                      >
                        取对方发言
                      </button>
                      <button
                        type="button"
                        onClick={() => setHubDirection("outgoing")}
                        className={`px-2 py-0.5 rounded ${
                          hubDirection === "outgoing"
                            ? "bg-surface text-primary font-medium"
                            : "text-muted"
                        }`}
                      >
                        取本号发出
                      </button>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {chats.slice(0, 12).map((c) => {
                      const label = agentConfig.threadAliases?.[c.id] || c.displayName || c.id;
                      const picked = selectedHubThreads.includes(c.id);
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => toggleHubThread(c.id)}
                          className={`px-2.5 py-1 rounded-lg text-[12px] border transition-colors ${
                            picked
                              ? "border-accent bg-accent/15 text-primary font-medium"
                              : "border-hairline bg-surface-2/50 text-muted hover:text-primary"
                          }`}
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </>
          ) : (
            <div className="space-y-3">
              {stats && (
                <div className="flex flex-wrap items-center gap-2 text-[12px]">
                  <span className="px-2.5 py-1 rounded-lg bg-[var(--emerald-soft)] text-emerald-tone font-medium flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>提炼自 {stats.sampleCount} 条本人发言（{stats.pairCount} 组对答）</span>
                  </span>
                  <span className="px-2 py-1 rounded-lg bg-surface-2 text-muted">
                    均长 {stats.avgChars} 字
                  </span>
                  <span className="px-2 py-1 rounded-lg bg-surface-2 text-muted">
                    句号率 {stats.periodRatePct}% · 空格断句 {stats.spaceBreakRatePct}%
                  </span>
                  {stats.redactedItems > 0 && (
                    <span className="px-2 py-1 rounded-lg bg-surface-2 text-amber-tone">
                      已脱敏 {stats.redactedItems} 处隐私
                    </span>
                  )}
                </div>
              )}

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-[12.5px] font-medium text-secondary">
                    提炼结果预览（可直接微调，点击下方按钮安全合并进 memory.md）
                  </label>
                  <button
                    type="button"
                    onClick={() => setPreviewMarkdown(null)}
                    className="text-[12px] text-accent hover:underline"
                  >
                    返回继续抓取或修改语料
                  </button>
                </div>
                <textarea
                  rows={14}
                  value={previewMarkdown}
                  onChange={(e) => setPreviewMarkdown(e.target.value)}
                  className="studio-input w-full px-3.5 py-2.5 text-[12.5px] font-mono leading-relaxed resize-y"
                />
              </div>
            </div>
          )}
        </div>

        <div className="px-5 py-3.5 border-t border-hairline flex items-center justify-between gap-3">
          <span className="text-[12px] text-muted">
            {previewMarkdown
              ? "将自动更新 memory.md 末尾的「真实聊天风格档案」区块，不影响其他记忆"
              : "建议提供 20～200 条日常聊天语料，提炼还原度最佳"}
          </span>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={isBusy}
              onClick={onClose}
              className="studio-btn studio-btn-ghost h-8 px-3 text-[12.5px] disabled:opacity-40"
            >
              取消
            </button>
            {!previewMarkdown ? (
              <button
                type="button"
                disabled={
                  scraping || distilling || (!rawText.trim() && selectedHubThreads.length === 0)
                }
                onClick={() => void handleDistill()}
                className="studio-btn studio-btn-primary h-8 px-4 text-[12.5px]"
              >
                {distilling ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>正在分析提炼…</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>开始提炼风格</span>
                  </>
                )}
              </button>
            ) : (
              <button
                type="button"
                disabled={applying || !previewMarkdown.trim()}
                onClick={() => void handleApply()}
                className="studio-btn studio-btn-primary h-8 px-4 text-[12.5px]"
              >
                {applying ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Upload className="w-3.5 h-3.5" />
                )}
                <span>合并写入 memory.md</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
