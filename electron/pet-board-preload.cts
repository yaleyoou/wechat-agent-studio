import { contextBridge, ipcRenderer } from "electron";
import type { PetBoardOptions } from "../shared/types.js";

contextBridge.exposeInMainWorld("petBoardBridge", {
  getInitialState: () => ipcRenderer.invoke("studio-pet-board:getState"),
  setOptions: (patch: PetBoardOptions) => ipcRenderer.invoke("studio-pet-board:setOptions", patch),
  upsertMemo: (input: Record<string, unknown>) =>
    ipcRenderer.invoke("studio-pet-board:upsertMemo", input),
  toggleMemoDone: (id: string, done?: boolean) =>
    ipcRenderer.invoke("studio-pet-board:toggleMemoDone", id, done),
  snoozeMemo: (id: string, minutes: number) =>
    ipcRenderer.invoke("studio-pet-board:snoozeMemo", id, minutes),
  deleteMemo: (id: string) => ipcRenderer.invoke("studio-pet-board:deleteMemo", id),
  reorderMemos: (orderedIds: string[]) =>
    ipcRenderer.invoke("studio-pet-board:reorderMemos", orderedIds),
  setFocusTimer: (minutes: number, label?: string) =>
    ipcRenderer.invoke("studio-pet-board:setFocusTimer", minutes, label),
  pauseFocusTimer: () => ipcRenderer.invoke("studio-pet-board:pauseFocusTimer"),
  extendFocusTimer: (deltaMinutes: number) =>
    ipcRenderer.invoke("studio-pet-board:extendFocusTimer", deltaMinutes),
  openMainAssistant: () => ipcRenderer.send("studio-pet-board:openMainAssistant"),
  hideBoard: () => ipcRenderer.send("studio-pet-board:hide"),
  onSync: (cb: (payload: unknown) => void) => {
    const listener = (_e: Electron.IpcRendererEvent, data: unknown) => cb(data);
    ipcRenderer.on("studio-pet-board:sync", listener);
    return () => ipcRenderer.removeListener("studio-pet-board:sync", listener);
  },
});
