import "./security/environment";
import { app, BrowserWindow, dialog, Menu, session } from "electron";
import path from "node:path";
import fs from "node:fs";
import * as keytar from "keytar";
import { migrateBrandData, migrateCredentials } from "./filesystem/brand-migration";
import { createMainWindow } from "./windows/main-window";
import { registerIpcHandlers } from "./ipc/handlers";
import { coreBridge } from "./services/core-bridge";
import { getDb, closeDb } from "./services/database";
import { getSettings } from "./services/settings";
import { startNoxaraService } from "./services/noxara-account";
import { logger } from "./services/logger";
import { findEarlierGames } from "./services/running-games";
import {
  applyDebugLogLevel,
  applyDiscordPresence,
  applyStartOnBoot,
  applyTrayPreference,
  installWindowBehavior,
} from "./app-settings";

let mainWindow: BrowserWindow | null = null;

// Windows taskbar/desktop grouping key. Must match appId so the pinned icon and
// the taskbar show the Noxara logo instead of Electron's default.
app.setName("Noxara Launcher");
// While developing it gets its own, or Windows shows the icon of the installed version.
app.setAppUserModelId(app.isPackaged ? "dev.noxara.launcher" : "dev.noxara.launcher.test");

// With Settings → "Close on launch" the launcher window closes as soon as the game
// starts, but the app process (and the noxara-core sidecar that supervises the game)
// must stay alive — quitting would tear the running Minecraft session down with it.
// We defer the quit until the game's exit event, then shut the app down cleanly.
let closeOnLaunchPending = false;

// Single instance lock — a second launch focuses the existing window instead of
// spawning a duplicate app (and a duplicate noxara-core process).
// Share the installed predecessor's lock so it cannot write to a profile while it
// is being moved. This directory name is a compatibility identifier, not data storage.
app.setPath("userData", path.join(app.getPath("appData"), "Noxara Launcher"));
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(async () => {
    const home = app.getPath("home");
    const appData = app.getPath("appData");
    const cache = process.platform === "win32"
      ? process.env.LOCALAPPDATA || path.join(appData, "..", "Local")
      : process.platform === "darwin" ? path.join(home, "Library", "Caches")
      : process.env.XDG_CACHE_HOME || path.join(home, ".cache");
    const root = await migrateBrandData({ appData, home, cache, platform: process.platform });
    app.setPath("userData", root);
    app.setPath("sessionData", root);
    const credentialsMarker = path.join(root, ".noxara-return-credentials-migrated");
    if (!fs.existsSync(credentialsMarker)) {
      await migrateCredentials(keytar);
      fs.writeFileSync(credentialsMarker, "1\n");
    }
    getDb(); // run migrations before anything else touches the DB
    logger.info("noxara-launcher starting", {
      version: app.getVersion(),
      packaged: app.isPackaged,
      debugMode: getSettings().debugMode,
    });
    applyDebugLogLevel(); // before coreBridge.start() so the core inherits the level
    coreBridge.start();
    if (coreBridge.refused) dialog.showErrorBox("Noxara was changed", coreBridge.refused);
    session.defaultSession.setSpellCheckerEnabled(false); // it downloads word lists from Google
    registerIpcHandlers(() => mainWindow);
    // Without this the hidden default menu still has reload and zoom shortcuts.
    if (app.isPackaged && process.platform !== "darwin") Menu.setApplicationMenu(null);

    // Window behavior tied to Settings → Launch. Read per-launch so changes apply
    // without a restart. Handlers.ts separately forwards game.started to the renderer.
    coreBridge.on("game.started", () => {
      const s = getSettings();
      if (s.minimizeOnLaunch && mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.minimize();
      }
      if (s.closeOnLaunch) {
        closeOnLaunchPending = true;
        mainWindow?.close();
      }
    });
    coreBridge.on("game.exit", () => {
      if (!closeOnLaunchPending) return;
      closeOnLaunchPending = false;
      // The launcher was closed behind a running game — now that the game is done,
      // finish the quits.
      if (BrowserWindow.getAllWindows().length === 0) app.quit();
    });

    await findEarlierGames();
    mainWindow = createMainWindow();
    mainWindow.on("closed", () => {
      mainWindow = null;
    });

    // Window behavior + tray follow Settings (and re-apply when settings change via
    // the IPC handler). isClosingForLaunch exempts the automatic "close on launch" path.
    installWindowBehavior(() => mainWindow, () => closeOnLaunchPending);
    applyTrayPreference(() => mainWindow);
    applyStartOnBoot();
    // Discord Rich Presence: launcher activity immediately; game events switch it to
    // gameplay and back (see presence service + launch.ts). No-op without Discord.
    applyDiscordPresence();
    startNoxaraService();

    app.on("activate", () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        mainWindow = createMainWindow();
      }
    });
  }).catch((error: unknown) => {
    dialog.showErrorBox("Noxara Launcher could not start", error instanceof Error ? error.message : "Data migration failed. Your files have been preserved; restart to retry.");
    app.quit();
  });

  app.on("window-all-closed", () => {
    // Don't quit if the window closed because the game launched ("close on launch") —
    // the app stays alive to supervise the game and quits on its exit (see above).
    if (process.platform !== "darwin" && !closeOnLaunchPending) app.quit();
  });

  app.on("before-quit", () => {
    coreBridge.stop();
    closeDb();
  });
}
