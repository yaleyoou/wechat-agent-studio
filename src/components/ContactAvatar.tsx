import React, { useEffect, useRef, useState } from "react";
import { Users } from "lucide-react";

const SKIP_IDS = new Set([
  "filehelper",
  "weixin",
  "fmessage",
  "medianote",
  "newsapp",
  "mphelper",
  "qmessage",
  "tmessage",
  "floatbottle",
  "shakeapp",
  "lbsapp",
  "weibo",
  "qqmail",
  "qqsync",
  "tucao",
  "voiceinputapp",
  "voicevoipapp",
]);

const NEGATIVE_TTL_MS = 5 * 60 * 1000;

interface CacheEntry {
  url: string | null;
  ts: number;
}

const avatarCache = new Map<string, CacheEntry>();
const inFlightRequests = new Map<string, Promise<string | null>>();
const subscribers = new Map<string, Set<(url: string | null) => void>>();

export function isAvatarEligible(contactId?: string | null, kind?: string): boolean {
  if (kind === "group" || kind === "system") return false;
  const id = (contactId || "").trim();
  if (!id || id.endsWith("@chatroom")) return false;
  if (SKIP_IDS.has(id.toLowerCase())) return false;
  return true;
}

function notifySubscribers(contactId: string, url: string | null): void {
  const subs = subscribers.get(contactId);
  if (!subs) return;
  for (const cb of subs) {
    try {
      cb(url);
    } catch {
      // ignore listener errors
    }
  }
}

export function getCachedContactAvatar(contactId?: string | null): string | null {
  const id = (contactId || "").trim();
  if (!id) return null;
  const entry = avatarCache.get(id);
  if (!entry) return null;
  if (entry.url === null && Date.now() - entry.ts > NEGATIVE_TTL_MS) {
    avatarCache.delete(id);
    return null;
  }
  return entry.url;
}

async function fetchContactAvatar(contactId: string, refresh = false): Promise<string | null> {
  const id = contactId.trim();
  if (!isAvatarEligible(id)) return null;
  if (typeof window === "undefined" || typeof window.studio?.getContactAvatar !== "function") {
    return null;
  }

  if (!refresh) {
    const cached = avatarCache.get(id);
    if (cached) {
      if (cached.url !== null || Date.now() - cached.ts <= NEGATIVE_TTL_MS) {
        return cached.url;
      }
      avatarCache.delete(id);
    }
  }

  const flightKey = refresh ? `${id}:refresh` : id;
  const existing = inFlightRequests.get(flightKey);
  if (existing) return existing;

  const task = window.studio
    .getContactAvatar(id, refresh ? { refresh: true } : undefined)
    .then((res) => {
      if (res?.ok && res.dataUrl) {
        avatarCache.set(id, { url: res.dataUrl, ts: Date.now() });
        notifySubscribers(id, res.dataUrl);
        return res.dataUrl;
      }
      // Do not poison cache if Hub is still booting up
      if (res?.error !== "hub_unavailable") {
        const prev = avatarCache.get(id);
        if (!refresh || !prev?.url) {
          avatarCache.set(id, { url: null, ts: Date.now() });
        }
      }
      return avatarCache.get(id)?.url ?? null;
    })
    .catch(() => avatarCache.get(id)?.url ?? null)
    .finally(() => {
      inFlightRequests.delete(flightKey);
    });

  inFlightRequests.set(flightKey, task);
  return task;
}

export async function refreshContactAvatar(contactId: string): Promise<boolean> {
  const id = (contactId || "").trim();
  if (!isAvatarEligible(id)) return false;
  const url = await fetchContactAvatar(id, true);
  return Boolean(url);
}

function getInitials(name: string, singleChar = false): string {
  const clean = (name || "").trim();
  if (!clean) return "?";
  const chars = Array.from(clean);
  if (singleChar) return (chars[0] || "?").toUpperCase();
  if (/[\u4e00-\u9fff]/.test(chars[0])) {
    return chars[0];
  }
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }
  return clean.slice(0, 2).toUpperCase();
}

export interface ContactAvatarProps {
  contactId?: string | null;
  name: string;
  kind?: string;
  sizeClass?: string;
  roundedClass?: string;
  fallbackClassName?: string;
  iconClassName?: string;
  singleChar?: boolean;
  eager?: boolean;
  overrideDataUrl?: string | null;
  badge?: React.ReactNode;
  title?: string;
}

export const ContactAvatar: React.FC<ContactAvatarProps> = ({
  contactId,
  name,
  kind,
  sizeClass = "w-10 h-10",
  roundedClass = "rounded-xl",
  fallbackClassName = "bg-surface-2 text-secondary text-[13px] font-semibold",
  iconClassName = "w-4 h-4",
  singleChar = false,
  eager = false,
  overrideDataUrl,
  badge,
  title,
}) => {
  const id = (contactId || "").trim();
  const eligible = isAvatarEligible(id, kind);

  const [dataUrl, setDataUrl] = useState<string | null>(() => {
    if (overrideDataUrl) return overrideDataUrl;
    if (!eligible) return null;
    return getCachedContactAvatar(id);
  });
  const [imgFailed, setImgFailed] = useState(false);
  const [imgLoaded, setImgLoaded] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setImgFailed(false);
    if (overrideDataUrl) {
      setDataUrl(overrideDataUrl);
      return;
    }
    if (!eligible) {
      setDataUrl(null);
      return;
    }
    const cached = getCachedContactAvatar(id);
    setDataUrl(cached);
    if (cached) {
      setImgLoaded(true);
    } else {
      setImgLoaded(false);
    }
  }, [id, eligible, overrideDataUrl]);

  // Subscribe to broadcasts (e.g. manual "刷新头像" from context menu)
  useEffect(() => {
    if (!eligible || overrideDataUrl) return;
    let set = subscribers.get(id);
    if (!set) {
      set = new Set();
      subscribers.set(id, set);
    }
    const onUpdate = (nextUrl: string | null) => {
      setImgFailed(false);
      setDataUrl(nextUrl);
    };
    set.add(onUpdate);
    return () => {
      set?.delete(onUpdate);
      if (set && set.size === 0) {
        subscribers.delete(id);
      }
    };
  }, [id, eligible, overrideDataUrl]);

  // Lazy-load via IntersectionObserver (or immediately if eager)
  useEffect(() => {
    if (!eligible || overrideDataUrl) return;
    if (getCachedContactAvatar(id)) return;

    let cancelled = false;
    const triggerFetch = () => {
      void fetchContactAvatar(id, false).then((url) => {
        if (!cancelled && url) {
          setImgFailed(false);
          setDataUrl(url);
        }
      });
    };

    if (eager || typeof IntersectionObserver === "undefined") {
      triggerFetch();
      return () => {
        cancelled = true;
      };
    }

    const node = containerRef.current;
    if (!node) {
      triggerFetch();
      return () => {
        cancelled = true;
      };
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          observer.disconnect();
          triggerFetch();
        }
      },
      { rootMargin: "120px" }
    );
    observer.observe(node);

    return () => {
      cancelled = true;
      observer.disconnect();
    };
  }, [id, eligible, eager, overrideDataUrl]);

  const showImage = Boolean(dataUrl && !imgFailed);

  return (
    <div
      ref={containerRef}
      title={title}
      className={`relative ${sizeClass} ${roundedClass} shrink-0 flex items-center justify-center select-none ${
        showImage ? "bg-surface-2" : fallbackClassName
      }`}
    >
      {showImage ? (
        <img
          src={dataUrl!}
          alt={name}
          draggable={false}
          onLoad={() => setImgLoaded(true)}
          onError={() => setImgFailed(true)}
          className={`w-full h-full ${roundedClass} object-cover transition-opacity duration-150 ${
            imgLoaded ? "opacity-100" : "opacity-0"
          }`}
        />
      ) : kind === "group" ? (
        <Users className={iconClassName} />
      ) : (
        <span>{getInitials(name, singleChar)}</span>
      )}
      {badge}
    </div>
  );
};
