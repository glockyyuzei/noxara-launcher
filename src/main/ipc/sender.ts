import path from "node:path";
import { pathToFileURL } from "node:url";
import { app, type BrowserWindow, type IpcMainEvent, type IpcMainInvokeEvent } from "electron";

export function trustedRendererUrl(value: string, packaged: boolean): boolean {
  try {
    const url = new URL(value);
    url.hash = "";
    if (!packaged) return url.href === "http://localhost:5173/";
    return url.href === pathToFileURL(path.join(__dirname, "../../renderer/index.html")).href;
  } catch { return false; }
}

export function trustedSender(value: unknown, window: BrowserWindow | null): boolean {
  if (!window || window.isDestroyed() || !value || typeof value !== "object") return false;
  const event = value as IpcMainEvent | IpcMainInvokeEvent;
  return event.sender === window.webContents && event.senderFrame === window.webContents.mainFrame
    && trustedRendererUrl(event.senderFrame?.url ?? "", app.isPackaged);
}
