import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';

export type OwnerCapture = (target: string) => Promise<{ ok: boolean; path?: string; error?: string }>;

// No TCP listener, app-wide command-line switch, or renderer-accessible capture IPC.
// A short-lived capability goes only to a verified full-access Owner turn.
export async function withOwnerCapture<T>(
  capture: OwnerCapture, signal: AbortSignal | undefined,
  run: (env: Record<string, string>) => Promise<T>,
): Promise<T> {
  if (signal?.aborted) throw new Error('ABORTED_BY_USER');
  // A socket setup error must not break ordinary messages. Empty variables
  // also prevent a nested shell from inheriting a previous turn's capability.
  const unavailable = () => run({ STUDIO_CAPTURE_SOCKET: '', STUDIO_CAPTURE_URL: '' });
  let dir: string;
  try { dir = mkdtempSync(join(tmpdir(), 'was-')); }
  catch { return unavailable(); }
  const socket = join(dir, 'capture.sock');
  const route = `/${randomUUID()}/`;
  let busy = false;
  let closed = false;
  const server = createServer(async (req, res) => {
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Connection', 'close');
    const target = req.url?.startsWith(route) ? req.url.slice(route.length) : '';
    if (closed || req.method !== 'POST' || !/^(?:(?:window|screen)\/[1-9]\d{0,9}|main|desktopPet|petBoard)$/.test(target)) {
      res.writeHead(403).end();
      return;
    }
    if (busy) { res.writeHead(409).end(); return; }
    busy = true;
    try {
      res.end(JSON.stringify(await capture(target)));
    } catch (e) {
      res.end(JSON.stringify({ ok: false, error: e instanceof Error ? e.message : '截图失败' }));
    } finally {
      busy = false;
    }
  });
  const close = () => {
    if (closed) return;
    closed = true;
    server.close();
    server.closeAllConnections();
    try { rmSync(dir, { recursive: true, force: true }); } catch { /* Already closed. */ }
  };
  try {
    try {
      server.listen(socket);
      await once(server, 'listening');
    } catch {
      close();
      return unavailable();
    }
    if (signal?.aborted) throw new Error('ABORTED_BY_USER');
    signal?.addEventListener('abort', close, { once: true });
    return await run({ STUDIO_CAPTURE_SOCKET: socket, STUDIO_CAPTURE_URL: `http://localhost${route}` });
  } finally {
    signal?.removeEventListener('abort', close);
    close();
  }
}
