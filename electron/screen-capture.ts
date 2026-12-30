import type { MacPermissionsStatus } from '../shared/types.js';

type Status = MacPermissionsStatus['screenRecording'];
type Kind = 'window' | 'screen';
interface Source {
  id: string;
  display_id: string;
  thumbnail: { isEmpty(): boolean; toPNG(): Buffer };
}
interface Desktop {
  getSources(options: { types: Kind[]; thumbnailSize: { width: number; height: number } }): Promise<Source[]>;
}

export class CaptureError extends Error {
  constructor(message: string, readonly code: 'screen-recording-preflight' | 'window-capture-failed' | 'capture-process') {
    super(message);
  }
}

export function permissionFailure(status: Status) {
  return new CaptureError(
    `当前 Studio 主进程的屏幕录制状态为 ${status}。若系统已勾选，请先核对安装包签名并在任务结束后正常重开，不要反复开关授权。`,
    'screen-recording-preflight',
  );
}

// Called only in the Electron main process. Permission checks and pixel reads must
// refer to the very same running application, including after an upgrade.
export function createScreenCapture(readStatus: () => Status, desktop: Desktop) {
  function status(): Status {
    try { return readStatus(); } catch { return 'unknown'; }
  }

  async function requestIfNeeded() {
    // Explicit Settings button only. No prompting in preflight, scraping or capture.
    if (status() !== 'not-determined') return;
    try {
      await desktop.getSources({ types: ['screen'], thumbnailSize: { width: 1, height: 1 } });
    } catch { /* The system may reject the first request. */ }
  }

  async function capture(kind: Kind, id: number): Promise<Buffer> {
    if (!Number.isSafeInteger(id) || id <= 0 || id > 0xffffffff) {
      throw new CaptureError('无效的窗口或显示器编号', 'window-capture-failed');
    }
    const before = status();
    if (before !== 'granted') throw permissionFailure(before);
    try {
      const sources = await desktop.getSources({
        types: [kind], thumbnailSize: { width: 2560, height: 1600 },
      });
      // Never substitute a similarly named window, first source, or whole screen.
      const source = sources.find(s => kind === 'window'
        ? s.id.startsWith(`window:${id}:`)
        : s.id.startsWith('screen:') && s.display_id === String(id));
      const png = source && !source.thumbnail.isEmpty() ? source.thumbnail.toPNG() : null;
      if (!png?.length) throw new CaptureError(`目标 ${kind}:${id} 不可用或图像为空，请确认目标仍可见且未最小化`, 'window-capture-failed');
      return png;
    } catch (error) {
      const after = status();
      if (after !== 'granted') throw permissionFailure(after);
      if (error instanceof CaptureError) throw error;
      throw new CaptureError(`Studio 截图失败：${error instanceof Error ? error.message : error}`, 'capture-process');
    }
  }
  return { status, requestIfNeeded, capture };
}
