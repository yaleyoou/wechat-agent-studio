import { execFile } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type {
  ScrapeDesktopWeChatRequest,
  ScrapeDesktopWeChatResult,
} from "../../shared/types.js";
import { redactSensitiveChatText } from "./style-distiller.js";

const SWIFT_SCRAPER_SOURCE = `
import Cocoa
import ApplicationServices
import CoreGraphics
import Vision

struct OcrBox {
  let text: String
  let minX: Double
  let maxX: Double
  let topY: Double
  let bottomY: Double
}

struct BubbleTurn {
  let isSelf: Bool
  var text: String
}

func jsonOut(_ dict: [String: Any]) {
  if let data = try? JSONSerialization.data(withJSONObject: dict, options: []),
     let str = String(data: data, encoding: .utf8) {
    print(str)
  }
}

let args = CommandLine.arguments
let contactName = args.count > 1 ? args[1] : ""
let pagesCount = max(2, min(25, Int(args.count > 2 ? args[2] : "10") ?? 10))
let useCurrent = (args.count > 3 ? args[3] : "0") == "1"
let tmpDir = args.count > 4 ? args[4] : "/tmp"

let capturePreflight = CGPreflightScreenCaptureAccess()
if !capturePreflight {
  jsonOut([
    "ok": false,
    "missingPermission": "screen",
    "captureProcess": "/usr/sbin/screencapture",
    "capturePreflight": false,
    "captureErrorCode": "screen-recording-preflight",
    "error": "macOS 屏幕录制权限未授予实际截图进程。CGPreflightScreenCaptureAccess()=false，外部窗口（微信、cmux、其他 App）无法生成窗口图像。请在系统设置的「隐私与安全性 → 屏幕录制」中勾选当前 WeChat Agent Studio 后重启应用。"
  ])
  exit(0)
}

let running = NSRunningApplication.runningApplications(withBundleIdentifier: "com.tencent.xinWeChat")
guard let wxApp = running.first else {
  jsonOut(["ok": false, "error": "未检测到桌面版微信正在运行，请先打开并登录电脑版微信"])
  exit(0)
}

wxApp.activate(options: [.activateAllWindows])
Thread.sleep(forTimeInterval: 0.45)

func findMainWeChatWindow() -> (wid: Int, x: Double, y: Double, w: Double, h: Double)? {
  let opts = CGWindowListOption(arrayLiteral: .optionOnScreenOnly, .excludeDesktopElements)
  guard let list = CGWindowListCopyWindowInfo(opts, kCGNullWindowID) as? [[String: Any]] else {
    return nil
  }
  var best: (Int, Double, Double, Double, Double, Double)? = nil
  for item in list {
    let owner = item[kCGWindowOwnerName as String] as? String ?? ""
    if owner != "微信" && owner != "WeChat" { continue }
    let layer = item[kCGWindowLayer as String] as? Int ?? -1
    if layer != 0 { continue }
    let wid = item[kCGWindowNumber as String] as? Int ?? 0
    guard let b = item[kCGWindowBounds as String] as? [String: Any] else { continue }
    let x = (b["X"] as? NSNumber)?.doubleValue ?? 0
    let y = (b["Y"] as? NSNumber)?.doubleValue ?? 0
    let w = (b["Width"] as? NSNumber)?.doubleValue ?? 0
    let h = (b["Height"] as? NSNumber)?.doubleValue ?? 0
    if w >= 520 && h >= 420 {
      let area = w * h
      if best == nil || area > best!.5 {
        best = (wid, x, y, w, h, area)
      }
    }
  }
  if let b = best { return (b.0, b.1, b.2, b.3, b.4) }
  return nil
}

guard var win = findMainWeChatWindow() else {
  jsonOut(["ok": false, "error": "未找到桌面版微信主窗口，请先将电脑版微信主窗口置于桌面可见状态（不要最小化）"])
  exit(0)
}

func sendKey(_ keyCode: CGKeyCode, flags: CGEventFlags = []) {
  let src = CGEventSource(stateID: .hidSystemState)
  if let down = CGEvent(keyboardEventSource: src, virtualKey: keyCode, keyDown: true),
     let up = CGEvent(keyboardEventSource: src, virtualKey: keyCode, keyDown: false) {
    down.flags = flags
    up.flags = flags
    down.post(tap: .cghidEventTap)
    Thread.sleep(forTimeInterval: 0.04)
    up.post(tap: .cghidEventTap)
  }
}

if !useCurrent && !contactName.isEmpty {
  let pb = NSPasteboard.general
  let savedClip = pb.string(forType: .string)
  pb.clearContents()
  pb.setString(contactName, forType: .string)

  // Cmd+F -> Cmd+A -> Cmd+V -> wait -> Return
  sendKey(3, flags: .maskCommand) // 'f'
  Thread.sleep(forTimeInterval: 0.35)
  sendKey(0, flags: .maskCommand) // 'a'
  Thread.sleep(forTimeInterval: 0.08)
  sendKey(9, flags: .maskCommand) // 'v'
  Thread.sleep(forTimeInterval: 0.95)

  // Restore clipboard immediately
  pb.clearContents()
  if let old = savedClip {
    pb.setString(old, forType: .string)
  }

  // Press Return once to open top search match
  sendKey(36)
  Thread.sleep(forTimeInterval: 0.70)
  if let refreshed = findMainWeChatWindow() {
    win = refreshed
  }
}

struct CaptureResult {
  let ok: Bool
  let detail: String
}

func captureWindow(_ wid: Int, _ outPath: String) -> CaptureResult {
  let proc = Process()
  let errPipe = Pipe()
  proc.executableURL = URL(fileURLWithPath: "/usr/sbin/screencapture")
  proc.arguments = ["-x", "-o", "-l", String(wid), outPath]
  proc.standardError = errPipe
  do {
    try proc.run()
    proc.waitUntilExit()
    let stderr = String(data: errPipe.fileHandleForReading.readDataToEndOfFile(), encoding: .utf8) ?? ""
    let ok = proc.terminationStatus == 0 && FileManager.default.fileExists(atPath: outPath)
    return CaptureResult(ok: ok, detail: stderr.trimmingCharacters(in: .whitespacesAndNewlines))
  } catch {
    return CaptureResult(ok: false, detail: error.localizedDescription)
  }
}

func recognizeBoxes(_ imgPath: String) -> [OcrBox] {
  guard let nsImg = NSImage(contentsOfFile: imgPath),
        let tiff = nsImg.tiffRepresentation,
        let bitmap = NSBitmapImageRep(data: tiff),
        let cgImg = bitmap.cgImage else {
    return []
  }
  var out: [OcrBox] = []
  let req = VNRecognizeTextRequest { request, _ in
    guard let results = request.results as? [VNRecognizedTextObservation] else { return }
    for obs in results {
      guard let cand = obs.topCandidates(1).first else { continue }
      let str = cand.string.trimmingCharacters(in: .whitespacesAndNewlines)
      if str.isEmpty { continue }
      let bb = obs.boundingBox
      let minX = Double(bb.minX)
      let maxX = Double(bb.maxX)
      let topY = Double(1.0 - bb.maxY)
      let bottomY = Double(1.0 - bb.minY)
      out.append(OcrBox(text: str, minX: minX, maxX: maxX, topY: topY, bottomY: bottomY))
    }
  }
  req.recognitionLevel = .accurate
  req.usesLanguageCorrection = true
  req.recognitionLanguages = ["zh-Hans", "en-US"]
  let handler = VNImageRequestHandler(cgImage: cgImg, options: [:])
  try? handler.perform([req])
  return out.sorted { a, b in
    if abs(a.topY - b.topY) > 0.008 { return a.topY < b.topY }
    return a.minX < b.minX
  }
}

let timestampPattern = try! NSRegularExpression(
  pattern: "^(?:昨天|今天|前天|星期[一二三四五六日天]|周[一二三四五六日天]|\\\\d{4}年\\\\d{1,2}月\\\\d{1,2}日|\\\\d{1,2}月\\\\d{1,2}日|\\\\d{1,2}[-/]\\\\d{1,2})?\\\\s*(?:上午|下午|早上|晚上|凌晨)?\\\\s*\\\\d{1,2}[:：]\\\\d{2}$"
)

func isSystemOrTime(_ s: String) -> Bool {
  let range = NSRange(location: 0, length: s.utf16.count)
  if timestampPattern.firstMatch(in: s, options: [], range: range) != nil { return true }
  if s == "以下为新消息" || s == "以上是打招呼的内容" || s.contains("撤回了一条消息") || s == "发送(S)" || s == "发送" {
    return true
  }
  return false
}

func extractHeaderTitle(_ boxes: [OcrBox]) -> String {
  let candidates = boxes.filter { b in
    b.minX >= 0.27 && b.maxX <= 0.85 && b.topY >= 0.005 && b.bottomY <= 0.095
  }
  return candidates.map { $0.text }.joined(separator: " ").trimmingCharacters(in: .whitespaces)
}

func extractPageTurns(_ boxes: [OcrBox]) -> [BubbleTurn] {
  var rawItems: [(isSelf: Bool, box: OcrBox)] = []
  for b in boxes {
    // Message canvas bounds: right of conversation list (~0.31), below title bar (~0.085), above input editor (~0.75)
    if b.minX < 0.31 || b.maxX > 0.985 { continue }
    if b.topY < 0.082 || b.bottomY > 0.755 { continue }
    if isSystemOrTime(b.text) { continue }
    let width = b.maxX - b.minX
    let midX = (b.minX + b.maxX) / 2.0
    // Centered short system notices
    if midX > 0.56 && midX < 0.74 && width < 0.18 && (b.text.contains("拍了拍") || b.text.contains("消息")) {
      continue
    }

    let isSelf = (b.maxX >= 0.845 && b.minX >= 0.45) || (b.minX >= 0.505)
    let isPeer = (b.minX >= 0.315 && b.minX < 0.505 && b.maxX < 0.845)
    if !isSelf && !isPeer { continue }
    rawItems.append((isSelf: isSelf, box: b))
  }

  var merged: [BubbleTurn] = []
  var lastBox: OcrBox? = nil
  for item in rawItems {
    if !merged.isEmpty,
       let prev = lastBox,
       merged[merged.count - 1].isSelf == item.isSelf {
      let vGap = item.box.topY - prev.bottomY
      let sameLeft = abs(item.box.minX - prev.minX) < 0.055
      let sameRight = abs(item.box.maxX - prev.maxX) < 0.055
      if vGap >= -0.01 && vGap < 0.025 && (sameLeft || sameRight) {
        merged[merged.count - 1].text += " " + item.box.text
        lastBox = OcrBox(
          text: merged[merged.count - 1].text,
          minX: min(prev.minX, item.box.minX),
          maxX: max(prev.maxX, item.box.maxX),
          topY: prev.topY,
          bottomY: max(prev.bottomY, item.box.bottomY)
        )
        continue
      }
    }
    merged.append(BubbleTurn(isSelf: item.isSelf, text: item.box.text))
    lastBox = item.box
  }
  return merged
}

// Move mouse safely to upper-middle of message reading area (never clicks, never touches input box)
let hoverPt = CGPoint(x: win.x + win.w * 0.65, y: win.y + win.h * 0.36)
CGWarpMouseCursorPosition(hoverPt)
if let moveEvt = CGEvent(mouseEventSource: nil, mouseType: .mouseMoved, mouseCursorPosition: hoverPt, mouseButton: .left) {
  moveEvt.post(tap: .cghidEventTap)
}
Thread.sleep(forTimeInterval: 0.15)

var allPagesTurns: [[BubbleTurn]] = []
var detectedTitle = ""
var prevSignature = ""

for idx in 0..<pagesCount {
  let imgPath = (tmpDir as NSString).appendingPathComponent("page_\\(idx).png")
  let capture = captureWindow(win.wid, imgPath)
  if !capture.ok {
    let detail = capture.detail.isEmpty ? "screencapture 未返回附加信息" : capture.detail
    jsonOut([
      "ok": false,
      "missingPermission": "screen",
      "captureProcess": "/usr/sbin/screencapture",
      "capturePreflight": capturePreflight,
      "captureErrorCode": "window-capture-failed",
      "error": "外部窗口截图失败（窗口 ID \(win.wid)）。实际进程 /usr/sbin/screencapture 返回：\(detail)。请确认当前 WeChat Agent Studio 已在「屏幕录制」中授权，并在授权后重启应用。桌宠和主窗口应使用应用内 capturePage，不走此外部窗口链路。"
    ])
    exit(0)
  }
  let boxes = recognizeBoxes(imgPath)
  if idx == 0 {
    detectedTitle = extractHeaderTitle(boxes)
    if !useCurrent && !contactName.isEmpty {
      let cleanTarget = contactName.replacingOccurrences(of: " ", with: "").lowercased()
      let cleanTitle = detectedTitle.replacingOccurrences(of: " ", with: "").lowercased()
      if !cleanTitle.isEmpty && !cleanTitle.contains(cleanTarget) && !cleanTarget.contains(cleanTitle) {
        // Close search overlay just in case and stop safely without scrolling wrong chat
        sendKey(53) // Escape
        jsonOut([
          "ok": false,
          "detectedTitle": detectedTitle,
          "error": "切窗后顶部标题为「\\(detectedTitle)」，与「\\(contactName)」不一致；为防误抓已自动停止。你也可以在微信手动点开该好友窗口，勾选「直接抓当前已打开窗口」重试。"
        ])
        exit(0)
      }
    }
  }

  let pageTurns = extractPageTurns(boxes)
  let sig = pageTurns.map { "\\($0.isSelf ? "S" : "P"):\\($0.text)" }.joined(separator: "|")
  if idx > 0 && !sig.isEmpty && sig == prevSignature {
    // Reached top of chat history
    break
  }
  prevSignature = sig
  allPagesTurns.append(pageTurns)

  if idx < pagesCount - 1 {
    // Scroll UP smoothly toward older messages
    let src = CGEventSource(stateID: .hidSystemState)
    for _ in 0..<7 {
      if let scroll = CGEvent(scrollWheelEvent2Source: src, units: .pixel, wheelCount: 1, wheel1: 68, wheel2: 0, wheel3: 0) {
        scroll.location = hoverPt
        scroll.post(tap: .cghidEventTap)
      }
      Thread.sleep(forTimeInterval: 0.035)
    }
    Thread.sleep(forTimeInterval: 0.34)
  }
}

// Stitch from oldest page to newest page, removing boundary overlap
let chronologicalPages = Array(allPagesTurns.reversed())
var stitched: [BubbleTurn] = []

for page in chronologicalPages {
  if stitched.isEmpty {
    stitched.append(contentsOf: page)
    continue
  }
  // Find largest k (up to 6) where suffix of stitched matches prefix of page
  let maxK = min(6, min(stitched.count, page.count))
  var overlap = 0
  if maxK >= 1 {
    for k in stride(from: maxK, through: 1, by: -1) {
      var match = true
      for j in 0..<k {
        let a = stitched[stitched.count - k + j]
        let b = page[j]
        if a.isSelf != b.isSelf || a.text != b.text {
          match = false
          break
        }
      }
      if match {
        overlap = k
        break
      }
    }
  }
  for turn in page.dropFirst(overlap) {
    // Also skip immediate adjacent exact duplicate
    if let last = stitched.last, last.isSelf == turn.isSelf && last.text == turn.text {
      continue
    }
    stitched.append(turn)
  }
}

let payloadTurns: [[String: Any]] = stitched.map { ["isSelf": $0.isSelf, "text": $0.text] }
jsonOut([
  "ok": true,
  "detectedTitle": detectedTitle,
  "pagesCaptured": allPagesTurns.count,
  "turns": payloadTurns
])
`;

interface SwiftRawOutput {
  ok: boolean;
  detectedTitle?: string;
  pagesCaptured?: number;
  turns?: Array<{ isSelf: boolean; text: string }>;
  missingPermission?: "screen" | "accessibility";
  captureProcess?: string;
  capturePreflight?: boolean;
  captureErrorCode?: "screen-recording-preflight" | "window-capture-failed" | "capture-process";
  error?: string;
}

export function classifyCaptureFailure(
  stderr: string,
  capturePreflight: boolean,
): "screen-recording-preflight" | "window-capture-failed" | "capture-process" {
  if (!capturePreflight) return "screen-recording-preflight";
  if (/could not create image from window/i.test(stderr)) return "window-capture-failed";
  return "capture-process";
}

export async function runDesktopWeChatScrape(
  req: ScrapeDesktopWeChatRequest
): Promise<ScrapeDesktopWeChatResult> {
  if (process.platform !== "darwin") {
    return { ok: false, error: "桌面微信窗口自动抓取仅支持 macOS" };
  }

  const contactName = (req.contactName || "").trim();
  const useCurrentWindow = Boolean(req.useCurrentWindow);
  if (!useCurrentWindow && !contactName) {
    return { ok: false, error: "请填写要抓取的微信联系人备注/昵称，或勾选「直接抓当前已打开窗口」" };
  }

  const selfLabel = (req.selfName || "我").split(/[,，、;\s]+/)[0]?.trim() || "我";
  const pages = Math.max(2, Math.min(25, Math.round(Number(req.pages) || 10)));
  const privateCacheDir = path.join(os.homedir(), ".cache", "wechat-agent-studio", "scraper");
  fs.mkdirSync(privateCacheDir, { recursive: true, mode: 0o700 });
  const sessionDir = path.join(privateCacheDir, `grab-${randomUUID().slice(0, 8)}`);
  fs.mkdirSync(sessionDir, { recursive: true, mode: 0o700 });

  const binHash = createHash("sha1").update(SWIFT_SCRAPER_SOURCE).digest("hex").slice(0, 10);
  const cachedBin = path.join(privateCacheDir, `was-wx-scraper-${binHash}`);

  try {
    if (!fs.existsSync(cachedBin)) {
      const scriptPath = path.join(sessionDir, "scraper.swift");
      const tmpOutBin = path.join(sessionDir, `was-wx-scraper-${binHash}.tmp`);
      fs.writeFileSync(scriptPath, SWIFT_SCRAPER_SOURCE, { encoding: "utf8", mode: 0o600 });
      await new Promise<void>((resolve, reject) => {
        execFile(
          "/usr/bin/swiftc",
          ["-O", scriptPath, "-o", tmpOutBin],
          { timeout: 60_000 },
          (err, _out, stderr) => {
            if (err) {
              reject(new Error((stderr || err.message || "编译辅助抓取工具失败").trim()));
              return;
            }
            try {
              fs.chmodSync(tmpOutBin, 0o700);
              fs.renameSync(tmpOutBin, cachedBin);
            } catch (moveErr) {
              if (!fs.existsSync(cachedBin)) {
                reject(moveErr instanceof Error ? moveErr : new Error(String(moveErr)));
                return;
              }
            }
            resolve();
          }
        );
      });
    }

    const stdout = await new Promise<string>((resolve, reject) => {
      execFile(
        cachedBin,
        [contactName, String(pages), useCurrentWindow ? "1" : "0", sessionDir],
        { timeout: 120_000, maxBuffer: 8 * 1024 * 1024 },
        (err, out, stderr) => {
          if (err && !out?.trim()) {
            reject(new Error((stderr || err.message || "执行抓取失败").trim()));
            return;
          }
          resolve(out.trim());
        }
      );
    });

    const lastLine = stdout.split(/\r?\n/).filter(Boolean).pop() || "";
    const parsed = JSON.parse(lastLine) as SwiftRawOutput;
    if (!parsed.ok) {
      return {
        ok: false,
        detectedTitle: parsed.detectedTitle,
        missingPermission: parsed.missingPermission,
        captureProcess: parsed.captureProcess,
        capturePreflight: parsed.capturePreflight,
        captureErrorCode:
          parsed.captureErrorCode || classifyCaptureFailure(parsed.error || "", parsed.capturePreflight !== false),
        error: parsed.error || "桌面微信抓取未成功",
      };
    }

    const turns = Array.isArray(parsed.turns) ? parsed.turns : [];
    const peerLabel = parsed.detectedTitle?.trim() || contactName || "对方";
    let selfTurns = 0;
    let peerTurns = 0;
    const lines: string[] = [];

    for (const t of turns) {
      const red = redactSensitiveChatText(String(t.text || "").trim());
      const clean = red.text.trim();
      if (!clean) continue;
      if (t.isSelf) {
        selfTurns += 1;
        lines.push(`${selfLabel}: ${clean}`);
      } else {
        peerTurns += 1;
        lines.push(`${peerLabel}: ${clean}`);
      }
    }

    if (lines.length === 0) {
      return {
        ok: false,
        detectedTitle: parsed.detectedTitle,
        pagesCaptured: parsed.pagesCaptured || 0,
        error: "已截取窗口但未识别到聊天气泡文字，请确认微信窗口未被其他窗口遮挡且聊天区有文字消息",
      };
    }

    return {
      ok: true,
      detectedTitle: parsed.detectedTitle || peerLabel,
      formattedTranscript: lines.join("\n"),
      totalTurns: selfTurns + peerTurns,
      selfTurns,
      peerTurns,
      pagesCaptured: parsed.pagesCaptured || 1,
    };
  } catch (err) {
    return {
      ok: false,
      error: `自动抓取异常：${err instanceof Error ? err.message : String(err)}`,
    };
  } finally {
    try {
      fs.rmSync(sessionDir, { recursive: true, force: true });
    } catch {
      // ignore temp cleanup failure
    }
  }
}
