import type { WeChatChat } from "@shared/types";

export function formatLastMessagePreview(last?: WeChatChat["lastMessage"]): string {
  if (!last) return "暂无消息";
  const text = (last.text || "").trim();
  if (text) {
    const lower = text.toLowerCase();
    if (lower === "sticker" || lower === "[sticker]") return "[表情包]";
    if (lower === "image" || lower === "[image]") return "[图片]";
    if (lower === "voice" || lower === "[voice]") return "[语音]";
    if (lower === "video" || lower === "[video]") return "[视频]";
    if (lower === "file" || lower === "[file]") return "[文件]";
    return text;
  }
  switch (last.type) {
    case 3:
      return "[图片]";
    case 34:
      return "[语音]";
    case 43:
    case 62:
      return "[视频]";
    case 47:
      return "[表情包]";
    case 49:
      return "[链接 / 文件]";
    case 10000:
      return "[系统提示]";
    default:
      return "[消息]";
  }
}
