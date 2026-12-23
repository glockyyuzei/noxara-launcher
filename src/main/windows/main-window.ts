import { BrowserWindow, app, screen } from "electron";
import path from "node:path";
import Store from "electron-store";
import { getSettings } from "../services/settings";
import { trustedRendererUrl } from "../ipc/sender";
import { IPC_CHANNELS } from "../../shared/types/ipc";

interface WindowState {
  width: number;
  height: number;
  x?: number;
  y?: number;
  isMaximized: boolean;
}


function getSafeBounds(state: WindowState): WindowState {
  const displays = screen.getAllDisplays();
  const visible = displays.some((d) => {
    if (state.x === undefined || state.y === undefined) return false;
    return (
      state.x >= d.bounds.x &&
      state.y >= d.bounds.y &&
      state.x < d.bounds.x + d.bounds.width &&
      state.y < d.bounds.y + d.bounds.height
    );
  });
  return visible ? state : { ...state, x: undefined, y: undefined };
}

export function createMainWindow(): BrowserWindow {
  // Construct only after the branding migration has set the final userData path.
  const store = new Store<{ windowState: WindowState }>({ name: "window-state", cwd: app.getPath("userData") });
  const saved = store.get("windowState", { width: 1280, height: 800, isMaximized: false });
  const bounds = getSafeBounds(saved);

  const settings = getSettings();
  const win = new BrowserWindow({
    width: bounds.width,
    height: bounds.height,
    x: bounds.x,
    y: bounds.y,
    minWidth: 960,
    minHeight: 600,
    frame: false, // custom titlebar — spec section 4
    backgroundColor: settings.uiTheme === "light" ? "#f3f3f3" : "#080808",
    title: "Noxara Launcher",
    icon: path.join(app.getAppPath(), "assets", "icons", "noxara-icon.png"),
    show: false,
    webPreferences: {
      preload: path.join(__dirname, "../preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webviewTag: false,
      spellcheck: false,
      devTools: !app.isPackaged,
    },
  });

  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  win.webContents.on("will-navigate", (event, url) => {
    if (!trustedRendererUrl(url, app.isPackaged)) event.preventDefault();
  });
  win.webContents.on("will-attach-webview", (event) => event.preventDefault());
  // Copy buttons require sanitized clipboard writes. No other renderer permission
  // is needed; in particular clipboard reads, camera and microphone remain denied.
  win.webContents.session.setPermissionRequestHandler((contents, permission, callback) => callback(
    permission === "clipboard-sanitized-write" && contents === win.webContents && trustedRendererUrl(contents.getURL(), app.isPackaged)
  ));
  win.webContents.session.setPermissionCheckHandler((contents, permission) =>
    permission === "clipboard-sanitized-write" && contents === win.webContents && trustedRendererUrl(contents.getURL(), app.isPackaged)
  );

  if (bounds.isMaximized) win.maximize();

  const persist = () => {
    if (win.isDestroyed()) return;
    const isMaximized = win.isMaximized();
    const normalBounds = win.getNormalBounds();
    store.set("windowState", { ...normalBounds, isMaximized });
  };
  win.on("resize", persist);
  win.on("move", persist);
  win.on("close", persist);
  // Keep the custom titlebar's maximize affordance in sync with native state
  // (maximize button, Win+Up, snap layouts, double-click).
  const sendState = () => {
    if (!win.isDestroyed()) win.webContents.send(IPC_CHANNELS.eventWindowStateChanged, win.isMaximized());
  };
  win.on("maximize", sendState);
  win.on("unmaximize", sendState);
  win.on("enter-full-screen", sendState);
  win.on("leave-full-screen", sendState);

  // Start minimized when the user asked for it (Settings → Launcher behavior). The
  // window is still created on the right monitor; it just never takes focus.
  const startMinimized = getSettings().startMinimized;
  win.once("ready-to-show", () => {
    if (startMinimized && !win.isDestroyed()) {
      win.minimize();
    }
    win.show();
  });

  if (!app.isPackaged) {
    win.loadURL("http://localhost:5173");
    win.webContents.openDevTools({ mode: "detach" });
  } else {
    win.loadFile(path.join(__dirname, "../../renderer/index.html"));
  }

  return win;
}
