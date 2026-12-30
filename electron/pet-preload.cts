import { contextBridge, ipcRenderer } from "electron";

contextBridge.exposeInMainWorld("petBridge", {
  setHit: (interactive: boolean) => {
    ipcRenderer.send("studio-pet:setHit", Boolean(interactive));
  },
  dragStart: (screenX: number, screenY: number) => {
    ipcRenderer.send("studio-pet:dragStart", Number(screenX) || 0, Number(screenY) || 0);
  },
  dragMove: (screenX: number, screenY: number) => {
    ipcRenderer.send("studio-pet:dragMove", Number(screenX) || 0, Number(screenY) || 0);
  },
  dragEnd: () => {
    ipcRenderer.send("studio-pet:dragEnd");
  },
  action: (kind: string, payload?: unknown) => {
    ipcRenderer.send("studio-pet:action", String(kind || ""), payload);
  },
});
