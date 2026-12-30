import { contextBridge, ipcRenderer } from "electron";

contextBridge.exposeInMainWorld("petBoardBridge", {
  getInitialState: () => ipcRenderer.invoke("studio-pet-board:getState"),
  setOptions: (patch: {
    pinned?: boolean;
    alwaysOnTop?: boolean;
    visible?: boolean;
    tab?: "memos" | "assistant" | "timer";
  }) => ipcRenderer.invoke("studio-pet-board:setOptions", patch),
  upsertMemo: (input: Record<string, unknown>) =>
    ipcRenderer.invoke("studio-pet-board:upsertMemo", input),
  toggleMemoDone: (id: string, done?: boolean) =>
    ipcRenderer.invoke("studio-pet-board:toggleMemoDone", id, done),
  snoozeMemo: (id: string, minutes: number) =>
    ipcRenderer.invoke("studio-pet-board:snoozeMemo", id, minutes),
  deleteMemo: (id: string) => ipcRenderer.invoke("studio-pet-board:deleteMemo", id),
  sendAssistant: (text: string) =>
    ipcRenderer.invoke("studio-pet-board:sendAssistant", text),
  abortAssistant: () => ipcRenderer.invoke("studio-pet-board:abortAssistant"),
  setFocusTimer: (minutes: number, label?: string) =>
    ipcRenderer.invoke("studio-pet-board:setFocusTimer", minutes, label),
  openMainAssistant: () => ipcRenderer.send("studio-pet-board:openMainAssistant"),
  hideBoard: () => ipcRenderer.send("studio-pet-board:hide"),
  onSync: (cb: (payload: unknown) => void) => {
    const listener = (_e: Electron.IpcRendererEvent, data: unknown) => cb(data);
    ipcRenderer.on("studio-pet-board:sync", listener);
    return () => ipcRenderer.removeListener("studio-pet-board:sync", listener);
  },
});
