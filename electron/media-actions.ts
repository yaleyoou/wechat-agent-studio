import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export interface DecodedDataUrl {
  mime: string;
  ext: string;
  buffer: Buffer;
}

const MIME_TO_EXT: Record<string, string> = {
  "image/png": ".png",
  "image/jpeg": ".jpg",
  "image/jpg": ".jpg",
  "image/gif": ".gif",
  "image/webp": ".webp",
  "image/bmp": ".bmp",
  "image/tiff": ".tiff",
  "image/heic": ".heic",
  "image/heif": ".heif",
  "image/svg+xml": ".svg",
  "video/mp4": ".mp4",
  "video/quicktime": ".mov",
  "application/pdf": ".pdf",
  "application/zip": ".zip",
};

export function detectExtFromMagicBytes(buf: Buffer | null | undefined): string {
  if (!buf || buf.length < 4) return "";
  if (buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return ".png";
  }
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return ".jpg";
  }
  if (
    buf.length >= 6 &&
    buf[0] === 0x47 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x38
  ) {
    return ".gif";
  }
  if (
    buf.length >= 12 &&
    buf.subarray(0, 4).toString("ascii") === "RIFF" &&
    buf.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return ".webp";
  }
  if (buf[0] === 0x42 && buf[1] === 0x4d) {
    return ".bmp";
  }
  if (buf.subarray(0, 4).toString("ascii") === "%PDF") {
    return ".pdf";
  }
  if (buf[0] === 0x50 && buf[1] === 0x4b && (buf[2] === 0x03 || buf[2] === 0x05)) {
    return ".zip";
  }
  if (buf.length >= 12 && buf.subarray(4, 8).toString("ascii") === "ftyp") {
    const brand = buf.subarray(8, 12).toString("ascii").toLowerCase();
    if (brand.startsWith("heic") || brand.startsWith("heix") || brand.startsWith("mif1")) {
      return ".heic";
    }
    return ".mp4";
  }
  return "";
}

export function decodeDataUrl(dataUrl: string): DecodedDataUrl | null {
  const raw = String(dataUrl || "").trim();
  const match = /^data:([^;,]+);base64,(.+)$/s.exec(raw);
  if (!match) return null;
  const mime = match[1].trim().toLowerCase();
  const b64 = match[2].replace(/\s+/g, "");
  if (!b64) return null;
  try {
    const buffer = Buffer.from(b64, "base64");
    if (buffer.length === 0) return null;
    const ext = MIME_TO_EXT[mime] || detectExtFromMagicBytes(buffer) || ".png";
    return { mime, ext, buffer };
  } catch {
    return null;
  }
}

export function sanitizeAttachmentFilename(
  rawName?: string | null,
  contentType?: string | null,
  kind?: string | null,
  magicSample?: Buffer | null
): string {
  const base = path
    .basename(String(rawName || "").trim())
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, "_")
    .trim();

  const ct = (contentType || "").toLowerCase().split(";")[0].trim();
  const k = (kind || "").toLowerCase();
  const inferredExt =
    MIME_TO_EXT[ct] ||
    detectExtFromMagicBytes(magicSample) ||
    (ct.includes("pdf")
      ? ".pdf"
      : ct.includes("mp4") || k.includes("video")
        ? ".mp4"
        : ct.includes("zip")
          ? ".zip"
          : ct.includes("word") || ct.includes("document")
            ? ".docx"
            : ct.includes("sheet") || ct.includes("excel")
              ? ".xlsx"
              : ct.includes("presentation") || ct.includes("powerpoint")
                ? ".pptx"
                : ct.includes("image") || k.includes("image") || k.includes("sticker")
                  ? ".png"
                  : "");

  if (base && base !== "." && base !== "..") {
    const existingExt = path.extname(base).toLowerCase();
    if (!existingExt && inferredExt) {
      return `${base}${inferredExt}`;
    }
    if (existingExt === ".bin" && inferredExt && inferredExt !== ".bin") {
      return `${base.slice(0, -4)}${inferredExt}`;
    }
    return base;
  }

  const isImg =
    inferredExt === ".png" ||
    inferredExt === ".jpg" ||
    inferredExt === ".gif" ||
    inferredExt === ".webp" ||
    inferredExt === ".heic" ||
    k.includes("image") ||
    k.includes("sticker");
  const prefix = isImg ? "wechat-image" : k.includes("video") ? "wechat-video" : "wechat-file";
  return `${prefix}${inferredExt || ".bin"}`;
}

export function readMagicSample(filePath: string, bytes = 32): Buffer | null {
  try {
    const fd = fs.openSync(filePath, "r");
    try {
      const buf = Buffer.alloc(bytes);
      const n = fs.readSync(fd, buf, 0, bytes, 0);
      return n > 0 ? buf.subarray(0, n) : null;
    } finally {
      fs.closeSync(fd);
    }
  } catch {
    return null;
  }
}

export async function copyFilePathToMacClipboard(
  filePath: string,
  runExecFile: (file: string, args: string[], opts?: { timeout?: number }) => Promise<unknown> = (
    file,
    args,
    opts
  ) => execFileAsync(file, args, opts)
): Promise<{ ok: boolean; error?: string }> {
  const clean = path.resolve(String(filePath || "").trim());
  if (!clean || !fs.existsSync(clean)) {
    return { ok: false, error: "文件不存在或已被移除" };
  }
  try {
    await runExecFile(
      "/usr/bin/osascript",
      [
        "-e",
        "on run argv",
        "-e",
        "set the clipboard to (POSIX file (item 1 of argv))",
        "-e",
        "end run",
        "--",
        clean,
      ],
      { timeout: 3000 }
    );
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: `复制文件失败：${err instanceof Error ? err.message : String(err)}`,
    };
  }
}
