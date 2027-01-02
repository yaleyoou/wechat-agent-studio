interface ShatterParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  gravity: number;
  drag: number;
  size: number;
  rot: number;
  vrot: number;
  tumble: number;
  vtumble: number;
  color: string;
  shape: 0 | 1 | 2;
  maxAlpha: number;
  startAt: number;
  life: number;
}

let sharedCanvas: HTMLCanvasElement | null = null;
let sharedCtx: CanvasRenderingContext2D | null = null;
let sharedRafId = 0;
let lastFrameTs = 0;
const activeParticles: ShatterParticle[] = [];

function ensureShatterCanvas(): CanvasRenderingContext2D | null {
  if (typeof document === "undefined") return null;
  if (!sharedCanvas || !sharedCanvas.isConnected) {
    sharedCanvas = document.createElement("canvas");
    sharedCanvas.id = "studioMemoShatterCanvas";
    sharedCanvas.style.cssText =
      "position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:9999;";
    document.body.appendChild(sharedCanvas);
    sharedCtx = sharedCanvas.getContext("2d");
  }
  const dpr = Math.max(1, Math.min(2.5, window.devicePixelRatio || 1));
  const w = Math.max(1, Math.floor(window.innerWidth));
  const h = Math.max(1, Math.floor(window.innerHeight));
  const targetW = Math.floor(w * dpr);
  const targetH = Math.floor(h * dpr);
  if (sharedCanvas.width !== targetW || sharedCanvas.height !== targetH) {
    sharedCanvas.width = targetW;
    sharedCanvas.height = targetH;
  }
  if (sharedCtx) {
    sharedCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  return sharedCtx;
}

function tickShatter(ts: number): void {
  if (!sharedCtx || activeParticles.length === 0) {
    if (sharedCtx) {
      sharedCtx.clearRect(0, 0, window.innerWidth, window.innerHeight);
    }
    sharedRafId = 0;
    lastFrameTs = 0;
    return;
  }
  const dt = lastFrameTs ? Math.min(32, ts - lastFrameTs) / 16.667 : 1;
  lastFrameTs = ts;
  sharedCtx.clearRect(0, 0, window.innerWidth, window.innerHeight);

  for (let i = activeParticles.length - 1; i >= 0; i -= 1) {
    const p = activeParticles[i];
    if (ts < p.startAt) continue;
    const age = (ts - p.startAt) / p.life;
    if (age >= 1) {
      activeParticles.splice(i, 1);
      continue;
    }
    const dragPow = Math.pow(p.drag, dt);
    p.vx *= dragPow;
    p.vy = p.vy * dragPow + p.gravity * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.rot += p.vrot * dt;
    p.tumble += p.vtumble * dt;

    const alpha = Math.max(0, 1 - Math.pow(age, 1.55)) * p.maxAlpha;
    const scale = Math.max(0.15, 1 - age * 0.62);
    const flipY = 0.35 + 0.65 * Math.abs(Math.cos(p.tumble));

    sharedCtx.save();
    sharedCtx.globalAlpha = alpha;
    sharedCtx.translate(p.x, p.y);
    sharedCtx.rotate(p.rot);
    sharedCtx.scale(scale, scale * flipY);
    sharedCtx.fillStyle = p.color;

    if (p.shape === 0) {
      sharedCtx.beginPath();
      sharedCtx.moveTo(-p.size, -p.size * 0.55);
      sharedCtx.lineTo(p.size * 1.1, -p.size * 0.15);
      sharedCtx.lineTo(-p.size * 0.25, p.size * 0.95);
      sharedCtx.closePath();
      sharedCtx.fill();
    } else if (p.shape === 1) {
      sharedCtx.beginPath();
      sharedCtx.moveTo(0, -p.size * 0.9);
      sharedCtx.lineTo(p.size * 0.85, 0);
      sharedCtx.lineTo(0, p.size * 0.9);
      sharedCtx.lineTo(-p.size * 0.7, 0.15 * p.size);
      sharedCtx.closePath();
      sharedCtx.fill();
    } else {
      sharedCtx.fillRect(-p.size * 0.65, -p.size * 0.45, p.size * 1.3, p.size * 0.9);
    }
    sharedCtx.restore();
  }

  if (activeParticles.length > 0) {
    sharedRafId = requestAnimationFrame(tickShatter);
  } else {
    sharedCtx.clearRect(0, 0, window.innerWidth, window.innerHeight);
    sharedRafId = 0;
    lastFrameTs = 0;
  }
}

export function spawnMemoShatterEffect(
  rowEl: HTMLElement | null,
  checkEl: HTMLElement | null,
  opts: { accentHex?: string | null; pinned?: boolean }
): void {
  if (!rowEl) return;
  if (
    typeof window !== "undefined" &&
    window.matchMedia &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  ) {
    return;
  }
  const ctx = ensureShatterCanvas();
  if (!ctx) return;

  const rowRect = rowEl.getBoundingClientRect();
  if (rowRect.width <= 0 || rowRect.height <= 0) return;
  const checkRect = checkEl ? checkEl.getBoundingClientRect() : rowRect;

  const isDark = document.documentElement.classList.contains("dark");
  const accent = opts.accentHex || (opts.pinned ? "#fbbf24" : "#34d399");
  const palette = isDark
    ? [accent, "#34d399", "#6ee7b7", "#f1f2f5", "#c4c8d1"]
    : [accent, "#10b981", "#3f3f46", "#71717a", "#f59e0b"];

  const now = performance.now();

  // 1) Crisp spark burst around completion circle
  const cx = checkRect.left + checkRect.width * 0.5;
  const cy = checkRect.top + checkRect.height * 0.5;
  for (let i = 0; i < 11; i += 1) {
    const angle = (Math.PI * 2 * i) / 11 + (Math.random() - 0.5) * 0.42;
    const speed = 1.15 + Math.random() * 2.1;
    activeParticles.push({
      x: cx + Math.cos(angle) * 3,
      y: cy + Math.sin(angle) * 3,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 0.55,
      gravity: 0.055,
      drag: 0.96,
      size: 1.9 + Math.random() * 2.1,
      rot: Math.random() * Math.PI * 2,
      vrot: (Math.random() - 0.5) * 0.24,
      tumble: Math.random() * Math.PI,
      vtumble: 0.12 + Math.random() * 0.16,
      color: i % 2 === 0 ? "#34d399" : accent,
      shape: (i % 3) as 0 | 1 | 2,
      maxAlpha: 0.95,
      startAt: now + Math.random() * 28,
      life: 360 + Math.random() * 190,
    });
  }

  // 2) Left-to-right crumbling shards across the row width
  const spanLeft = Math.max(rowRect.left + 28, checkRect.right + 6);
  const spanRight = Math.max(spanLeft + 80, rowRect.right - 14);
  const spanW = Math.max(40, spanRight - spanLeft);
  const shardCount = Math.min(44, Math.max(26, Math.round(spanW / 5)));
  const midY = rowRect.top + rowRect.height * 0.48;

  for (let i = 0; i < shardCount; i += 1) {
    const progress = shardCount > 1 ? i / (shardCount - 1) : 0;
    const x = spanLeft + progress * spanW + (Math.random() - 0.5) * 8;
    const y = midY + (Math.random() - 0.5) * (rowRect.height * 0.52);
    const delay = 52 + progress * 120 + Math.random() * 28;
    activeParticles.push({
      x,
      y,
      vx: 0.35 + progress * 1.1 + (Math.random() - 0.32) * 2.5,
      vy: -(0.45 + Math.random() * 1.95),
      gravity: 0.068 + Math.random() * 0.025,
      drag: 0.984,
      size: 2.0 + Math.random() * 3.1,
      rot: Math.random() * Math.PI * 2,
      vrot: (Math.random() - 0.5) * 0.28,
      tumble: Math.random() * Math.PI,
      vtumble: 0.1 + Math.random() * 0.2,
      color: palette[Math.floor(Math.random() * palette.length)],
      shape: Math.floor(Math.random() * 3) as 0 | 1 | 2,
      maxAlpha: 0.92,
      startAt: now + delay,
      life: 390 + Math.random() * 230,
    });
  }

  if (!sharedRafId) {
    sharedRafId = requestAnimationFrame(tickShatter);
  }
}
