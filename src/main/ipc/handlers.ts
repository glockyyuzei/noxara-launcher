import { ipcMain, BrowserWindow, shell, dialog } from "electron";
import { IPC_CHANNELS } from "../../shared/types/ipc";
import { redactLogText, rememberServerAddress } from "../../shared/privacy";
import { trustedSender } from "./sender";
import * as check from "../security/input";
import { blocked, listSecurityEvents, noteChange, reportBlocked, securityEvents } from "../security/log";
import type { CreateInstanceInput, UpdateInstanceInput } from "../../shared/types/ipc";
import { coreBridge } from "../services/core-bridge";
import { rootDir } from "../filesystem/paths";
import * as mojangService from "../services/mojang";
import * as javaService from "../services/java";
import * as instancesService from "../services/instances";
import * as accountsService from "../services/accounts";
import * as adminService from "../services/noxara-admin";
import * as noxaraService from "../services/noxara-account";
import * as wardrobeService from "../services/noxara-wardrobe";
import * as launchService from "../services/launch";
import * as modrinthService from "../services/modrinth";
import * as modsService from "../services/mods";
import * as forgeService from "../services/forge";
import * as fabricService from "../services/fabric";
import * as quiltService from "../services/quilt";
import * as neoforgeService from "../services/neoforge";
import * as skinsService from "../services/skins";
import * as contentService from "../services/content";
import * as serversService from "../services/servers";
import * as settingsService from "../services/settings";
import * as modpackExportService from "../services/modpack-export";
import * as microsoftLoginService from "../services/microsoft-login";
import * as backupsService from "../services/backups";
import * as storageService from "../services/storage";
import { pingServer } from "../services/server-ping";
import { cancelDownload, retryDownload, listDownloadTasks, downloadControlEvents } from "../services/download-control";
import {
  activityEvents,
  listActivities,
  cancelActivity,
  retryActivity,
  clearCompletedActivities,
  progressActivity,
  succeedActivity,
  syncDownloadControls,
  syncControlsNow,
} from "../services/activity";
import { checkInstanceHealth, repairInstance } from "../services/health";
import { getModDependencies } from "../services/mods";
import { applyStartOnBoot, applyTrayPreference, applyDiscordPresence } from "../app-settings";
import { logger } from "../services/logger";
import type {
  ContentCategory,
  GameOutputPayload,
  LauncherSettings,
  ModLoader,
  ModSearchQuery,
  ModpackImportInput,
  ServerInput,
} from "../../shared/types/ipc";

/** Wraps a handler so unexpected errors become clean, non-leaking IPC rejections
 * (spec section 57: never dump raw exceptions into the UI). Full detail still logs
 * to the main-process console for diagnostics. */
let ipcWindow: () => BrowserWindow | null = () => null;

function safe<T extends unknown[], R>(fn: (...args: T) => Promise<R> | R) {
  return async (...args: T): Promise<R> => {
    try {
      if (!trustedSender(args[0], ipcWindow())) throw blocked("bad-input", "Refused a request that did not come from the launcher window");
      return await fn(...args);
    } catch (err) {
      logger.error("[ipc] handler error", { error: err instanceof Error ? err.message : String(err) });
      throw new Error(err instanceof Error ? redactLogText(err.message) : "An unexpected error occurred.");
    }
  };
}

/** Remembers a path from a Windows dialog, so the window may use it afterwards. */
function picked(path: string | undefined): string | null {
  if (!path) return null;
  check.approvePath(path);
  return path;
}

function checkInstanceInput(input: CreateInstanceInput): CreateInstanceInput {
  const v = check.object<CreateInstanceInput>(input, "instance");
  return {
    ...v,
    name: check.text(v.name, "instance name", 100),
    minecraftVersion: check.version(v.minecraftVersion),
    loader: check.oneOf(v.loader, check.LOADERS, "loader"),
    loaderVersion: check.optionalVersion(v.loaderVersion),
    minRamMb: check.number(v.minRamMb, "memory", 0, 1_048_576),
    maxRamMb: check.number(v.maxRamMb, "memory", 0, 1_048_576),
    iconPath: null, // covers are drawn by the launcher
  };
}

function checkPackInput(input: ModpackImportInput): ModpackImportInput {
  const v = check.object<ModpackImportInput>(input, "modpack");
  return {
    ...v,
    name: check.text(v.name ?? "", "instance name", 100),
    minecraftVersion: v.minecraftVersion ? check.version(v.minecraftVersion) : v.minecraftVersion,
    loader: v.loader ? check.oneOf(v.loader, check.LOADERS, "loader") : v.loader,
    loaderVersion: check.optionalVersion(v.loaderVersion),
    minRamMb: check.number(v.minRamMb, "memory", 0, 1_048_576),
    maxRamMb: check.number(v.maxRamMb, "memory", 0, 1_048_576),
  };
}

export function registerIpcHandlers(getWindow: () => BrowserWindow | null): void {
  ipcWindow = getWindow;
  ipcMain.handle(IPC_CHANNELS.getVersionManifest, safe((_e, forceRefresh?: boolean) => mojangService.getVersionManifest(forceRefresh)));

  ipcMain.handle(IPC_CHANNELS.detectJava, safe(async () => {
    const found = await javaService.detectJava();
    found.forEach((j) => check.approvePath(j.path));
    return found;
  }));
  ipcMain.handle(IPC_CHANNELS.testJavaPath, safe(async (_e, path: string) => {
    const java = await check.javaPath(path, getWindow());
    return java ? javaService.testJavaPath(java) : null;
  }));
  ipcMain.handle(
    IPC_CHANNELS.ensureJavaRuntime,
    safe(async (_e, majorVersion: number) => {
      const installed = await javaService.installJavaRuntime(check.number(majorVersion, "Java version", 8, 99));
      check.approvePath(installed.path);
      return installed;
    })
  );

  ipcMain.handle(IPC_CHANNELS.listInstances, safe(() => instancesService.listInstances()));
  ipcMain.handle(IPC_CHANNELS.createInstance, safe(async (_e, input: CreateInstanceInput) => {
    const checked = checkInstanceInput(input);
    const javaPath = checked.javaPath ? await check.javaPath(checked.javaPath, getWindow()) : null;
    return instancesService.createInstance({ ...checked, javaPath });
  }));
  ipcMain.handle(
    IPC_CHANNELS.updateInstance,
    safe(async (_e, id: string, patch: UpdateInstanceInput) => {
      const p = check.object<UpdateInstanceInput>(patch, "instance");
      const next: UpdateInstanceInput = {};
      if (p.name !== undefined) next.name = check.text(p.name, "instance name", 100);
      if (p.minRamMb !== undefined) next.minRamMb = check.number(p.minRamMb, "memory", 0, 1_048_576);
      if (p.maxRamMb !== undefined) next.maxRamMb = check.number(p.maxRamMb, "memory", 0, 1_048_576);
      if (p.favorite !== undefined) next.favorite = p.favorite === true;
      if (p.launchMode !== undefined) next.launchMode = p.launchMode === "client" ? "client" : "standard";
      if (p.javaPath !== undefined) {
        const current = instancesService.listInstances().find((i) => i.id === id)?.javaPath;
        next.javaPath = p.javaPath ? await check.javaPath(p.javaPath, getWindow(), current) : null;
        if (next.javaPath && next.javaPath !== current) noteChange("The Java program of an instance was changed");
      }
      return instancesService.updateInstance(check.id(id), next);
    })
  );
  ipcMain.handle(IPC_CHANNELS.deleteInstance, safe((_e, id: string) => instancesService.deleteInstance(check.id(id))));
  ipcMain.handle(IPC_CHANNELS.duplicateInstance, safe((_e, id: string, name: string) => instancesService.duplicateInstance(check.id(id), check.text(name, "instance name", 100))));
  ipcMain.handle(IPC_CHANNELS.openInstanceFolder, safe((_e, id: string) => instancesService.openInstanceFolder(check.id(id))));

  ipcMain.handle(IPC_CHANNELS.listBackups, safe((_e, instanceId: string) => backupsService.listBackups(check.id(instanceId))));
  ipcMain.handle(
    IPC_CHANNELS.createBackup,
    safe((_e, instanceId: string, label: string) => backupsService.createBackup(check.id(instanceId), check.text(label, "label", 100)))
  );
  ipcMain.handle(IPC_CHANNELS.restoreBackup, safe((_e, backupId: string) => backupsService.restoreBackup(check.id(backupId))));
  ipcMain.handle(IPC_CHANNELS.deleteBackup, safe((_e, backupId: string) => backupsService.deleteBackup(check.id(backupId))));

  ipcMain.handle(IPC_CHANNELS.getStorageBreakdown, safe(() => storageService.getStorageBreakdown()));
  ipcMain.handle(
    IPC_CHANNELS.clearStorageCache,
    safe((_e, categoryId: string) => storageService.clearStorageCache(categoryId))
  );

  ipcMain.handle(IPC_CHANNELS.listAccounts, safe(() => accountsService.listAccounts()));
  ipcMain.handle(IPC_CHANNELS.createOfflineProfile, safe((_e, username: string) => accountsService.createOfflineProfile(check.text(username, "username", 32))));
  ipcMain.handle(IPC_CHANNELS.setActiveAccount, safe((_e, id: string) => accountsService.setActiveAccount(check.id(id))));
  ipcMain.handle(IPC_CHANNELS.removeAccount, safe((_e, id: string) => accountsService.removeAccount(check.id(id))));
  ipcMain.handle(IPC_CHANNELS.startMicrosoftLogin, safe(() => microsoftLoginService.startMicrosoftLogin()));
  ipcMain.handle(
    IPC_CHANNELS.completeMicrosoftLogin,
    safe((_e, loginId: string) => microsoftLoginService.completeMicrosoftLogin(check.id(loginId)))
  );
  ipcMain.handle(IPC_CHANNELS.cancelMicrosoftLogin, safe(() => microsoftLoginService.cancelMicrosoftLogin()));
  ipcMain.handle(IPC_CHANNELS.getNoxaraAccount, safe(() => noxaraService.getNoxaraAccount()));
  ipcMain.handle(IPC_CHANNELS.startNoxaraLogin, safe(() => noxaraService.startNoxaraLogin()));
  ipcMain.handle(IPC_CHANNELS.openNoxaraLogin, safe((_e, id: string) => noxaraService.openNoxaraLogin(check.id(id))));
  ipcMain.handle(IPC_CHANNELS.completeNoxaraLogin, safe((_e, id: string) => noxaraService.completeNoxaraLogin(check.id(id))));
  ipcMain.handle(IPC_CHANNELS.cancelNoxaraLogin, safe(() => noxaraService.cancelNoxaraLogin()));
  ipcMain.handle(IPC_CHANNELS.disconnectNoxara, safe(() => noxaraService.disconnectNoxara()));
  ipcMain.handle(IPC_CHANNELS.openNoxaraWebsite, safe(() => noxaraService.openNoxaraWebsite()));
  ipcMain.handle(IPC_CHANNELS.linkMinecraft, safe(() => noxaraService.linkMinecraft()));
  ipcMain.handle(IPC_CHANNELS.adminDoor, safe(() => adminService.adminDoor()));
  ipcMain.handle(IPC_CHANNELS.openAdmin, safe((_e, password: string) => adminService.openAdmin(check.text(password, "password", 128))));
  ipcMain.handle(IPC_CHANNELS.closeAdmin, safe(() => adminService.closeAdmin()));
  ipcMain.handle(IPC_CHANNELS.adminCall, safe((_e, page: string, query?: Record<string, string>, body?: object) =>
    adminService.adminCall(check.text(page, "admin page", 20), check.object<Record<string, string>>(query ?? {}, "admin search"), body === undefined ? undefined : check.object(body, "admin change"))));
  ipcMain.handle(IPC_CHANNELS.sitePicture, safe((_e, address: string) => noxaraService.sitePicture(check.text(address, "picture", 100))));
  ipcMain.handle(IPC_CHANNELS.getWardrobe, safe(() => wardrobeService.getWardrobe()));
  ipcMain.handle(IPC_CHANNELS.wearCloak, safe((_e, id: string, on: boolean) => wardrobeService.wearCloak(check.text(id, "cloak", 40), on === true)));
  ipcMain.handle(IPC_CHANNELS.buyCloak, safe((_e, id: string) => wardrobeService.buyCloak(check.text(id, "cloak", 40))));
  ipcMain.handle(
    IPC_CHANNELS.openExternal,
    safe(async (_e, url: string) => {
      // Only ever open the exact Microsoft verification URL flow hands us — never an
      // arbitrary renderer-supplied string without validation.
      const parsed = new URL(url);
      const allowedHost = parsed.hostname === "microsoft.com" || parsed.hostname.endsWith(".microsoft.com") || parsed.hostname.endsWith(".microsoftonline.com");
      if (parsed.protocol !== "https:" || parsed.username || parsed.password || !allowedHost) {
        throw blocked("blocked-host", "Refused to open a page that is not Microsoft's");
      }
      await shell.openExternal(parsed.href);
    })
  );

  ipcMain.handle(
    IPC_CHANNELS.refreshAccountProfile,
    safe((_e, accountId: string) => accountsService.refreshAccountProfile(check.id(accountId)))
  );

  ipcMain.handle(IPC_CHANNELS.launchInstance, safe((_e, id: string, extraGameArgs?: string[]) => launchService.launchInstance(check.id(id), check.gameArgs(extraGameArgs))));
  ipcMain.handle(IPC_CHANNELS.listRunningInstances, safe(() => launchService.listRunningInstances()));
  ipcMain.handle(IPC_CHANNELS.killInstance, safe((_e, instanceId: string) => launchService.killInstance(check.id(instanceId))));

  ipcMain.handle(IPC_CHANNELS.getForgeVersions, safe((_e, mcVersion: string) => forgeService.getForgeVersions(check.version(mcVersion))));

  ipcMain.handle(
    IPC_CHANNELS.getNeoForgeVersions,
    safe((_e, mcVersion: string) => neoforgeService.getNeoForgeVersions(check.version(mcVersion)))
  );

  ipcMain.handle(
    IPC_CHANNELS.getFabricLoaderVersions,
    safe((_e, mcVersion: string, forceRefresh?: boolean) => fabricService.getFabricLoaderVersions(check.version(mcVersion), { forceRefresh }))
  );

  ipcMain.handle(
    IPC_CHANNELS.getQuiltLoaderVersions,
    safe((_e, mcVersion: string, forceRefresh?: boolean) => quiltService.getQuiltLoaderVersions(check.version(mcVersion), { forceRefresh }))
  );

  ipcMain.handle(
    IPC_CHANNELS.searchMods,
    safe((_e, query: ModSearchQuery) => modrinthService.searchMods(check.object<ModSearchQuery>(query, "search")))
  );
  ipcMain.handle(IPC_CHANNELS.getModCategories, safe(() => modrinthService.getModCategories()));
  ipcMain.handle(
    IPC_CHANNELS.getModVersions,
    safe((_e, projectId: string, loader?: ModLoader, gameVersion?: string) =>
      modrinthService.getProjectVersions(check.id(projectId), loader, gameVersion)
    )
  );
  ipcMain.handle(
    IPC_CHANNELS.installMod,
    safe((_e, instanceId: string, projectId: string, versionId: string) =>
      modsService.installMod(check.id(instanceId), check.id(projectId), check.id(versionId))
    )
  );
  ipcMain.handle(
    IPC_CHANNELS.listInstalledMods,
    safe((_e, instanceId: string) => modsService.listInstalledMods(check.id(instanceId)))
  );
  ipcMain.handle(
    IPC_CHANNELS.removeMod,
    safe((_e, instanceId: string, modId: string) => modsService.removeMod(check.id(instanceId), check.id(modId)))
  );
  ipcMain.handle(
    IPC_CHANNELS.checkModUpdates,
    safe((_e, instanceId: string) => modsService.checkModUpdates(check.id(instanceId)))
  );
  ipcMain.handle(
    IPC_CHANNELS.getModDependencies,
    safe((_e, instanceId: string, versionId: string) => getModDependencies(check.id(instanceId), check.id(versionId)))
  );

  // Content (resource packs / shaders / modpacks via Modrinth)
  ipcMain.handle(
    IPC_CHANNELS.installContent,
    safe((_e, instanceId: string, versionId: string, category: ContentCategory) =>
      contentService.installContent(check.id(instanceId), check.id(versionId), check.oneOf(category, check.CATEGORIES, "content type"))
    )
  );
  ipcMain.handle(
    IPC_CHANNELS.listInstalledContent,
    safe((_e, instanceId: string, category: ContentCategory) =>
      contentService.listInstalledContent(check.id(instanceId), check.oneOf(category, check.CATEGORIES, "content type"))
    )
  );
  ipcMain.handle(
    IPC_CHANNELS.removeContent,
    safe((_e, instanceId: string, itemId: string, category: ContentCategory) =>
      contentService.removeContent(check.id(instanceId), check.id(itemId), check.oneOf(category, check.CATEGORIES, "content type"))
    )
  );
  ipcMain.handle(
    IPC_CHANNELS.setContentEnabled,
    safe((_e, instanceId: string, itemId: string, category: ContentCategory, enabled: boolean) =>
      contentService.setContentEnabled(check.id(instanceId), check.id(itemId), check.oneOf(category, check.CATEGORIES, "content type"), enabled === true)
    )
  );
  ipcMain.handle(
    IPC_CHANNELS.checkModpackUpdates,
    safe((_e, instanceId: string) => contentService.checkModpackUpdates(check.id(instanceId)))
  );
  ipcMain.handle(
    IPC_CHANNELS.checkContentUpdates,
    safe((_e, instanceId: string, category: ContentCategory) =>
      contentService.checkContentUpdates(check.id(instanceId), check.oneOf(category, ["resourcepack", "shader"] as const, "content type"))
    )
  );

  // Local modpack import (Modrinth .mrpack, CurseForge ZIP, or raw ZIP/folder).
  ipcMain.handle(
    IPC_CHANNELS.pickModpackFile,
    safe(async (): Promise<string | null> => {
      const win = getWindow();
      const result = await dialog.showOpenDialog(win!, {
        title: "Import Modpack",
        properties: ["openFile"],
        filters: [
          { name: "Modpacks", extensions: ["mrpack", "zip"] },
          { name: "All files", extensions: ["*"] },
        ],
      });
      return picked(result.canceled ? undefined : result.filePaths[0]);
    })
  );
  ipcMain.handle(
    IPC_CHANNELS.pickModpackFolder,
    safe(async (): Promise<string | null> => {
      const win = getWindow();
      const result = await dialog.showOpenDialog(win!, {
        title: "Import Modpack Folder",
        properties: ["openDirectory"],
      });
      return picked(result.canceled ? undefined : result.filePaths[0]);
    })
  );
  ipcMain.handle(
    IPC_CHANNELS.probeModpack,
    safe((_e, packPath: string) => contentService.probeModpack(check.pickedPath(packPath)))
  );
  ipcMain.handle(
    IPC_CHANNELS.importModpackFromFile,
    safe((_e, packPath: string, input: ModpackImportInput) =>
      contentService.importModpackFromFile(check.pickedPath(packPath), checkPackInput(input))
    )
  );
  ipcMain.handle(
    IPC_CHANNELS.installModpackNewInstance,
    safe((_e, versionId: string, input: ModpackImportInput) =>
      contentService.installModpackNewInstance(check.id(versionId), checkPackInput(input))
    )
  );
  ipcMain.handle(
    IPC_CHANNELS.pickModpackSavePath,
    safe(async (_e, defaultFileName: string): Promise<string | null> => {
      const win = getWindow();
      const safeName = (String(defaultFileName || "modpack").replace(/[^\w .-]/g, "").slice(0, 64).trim() || "modpack") + ".mrpack";
      const result = await dialog.showSaveDialog(win!, {
        title: "Export Modpack",
        defaultPath: safeName,
        filters: [{ name: "Modrinth Modpack", extensions: ["mrpack"] }],
      });
      return picked(result.canceled ? undefined : result.filePath);
    })
  );
  ipcMain.handle(
    IPC_CHANNELS.exportModpack,
    safe((_e, instanceId: string, destPath: string) =>
      modpackExportService.exportModpack(check.id(instanceId), check.pickedPath(destPath))
    )
  );

  // Download control (Cancel/Retry for single-file mod/content downloads)
  ipcMain.handle(IPC_CHANNELS.listDownloadTasks, safe(() => listDownloadTasks()));
  ipcMain.handle(IPC_CHANNELS.cancelDownload, safe((_e, taskId: string) => cancelDownload(check.id(taskId))));
  ipcMain.handle(IPC_CHANNELS.retryDownload, safe((_e, taskId: string) => retryDownload(check.id(taskId))));

  // Global activity system (progress/status for every long-running operation)
  ipcMain.handle(IPC_CHANNELS.listActivities, safe(() => listActivities()));
  ipcMain.handle(IPC_CHANNELS.cancelActivity, safe((_e, activityId: string) => cancelActivity(check.id(activityId))));
  ipcMain.handle(IPC_CHANNELS.retryActivity, safe((_e, activityId: string) => retryActivity(check.id(activityId))));
  ipcMain.handle(IPC_CHANNELS.clearCompletedActivities, safe(() => clearCompletedActivities()));

  // Instance health / repair
  ipcMain.handle(IPC_CHANNELS.checkInstanceHealth, safe((_e, instanceId: string) => checkInstanceHealth(check.id(instanceId))));
  ipcMain.handle(IPC_CHANNELS.repairInstance, safe((_e, instanceId: string) => repairInstance(check.id(instanceId))));

  // Servers
  ipcMain.handle(
    IPC_CHANNELS.listServers,
    safe((_e, instanceId?: string | null) => serversService.listServers(check.optionalId(instanceId)))
  );
  ipcMain.handle(IPC_CHANNELS.addServer, safe((_e, input: ServerInput) => serversService.addServer(check.object<ServerInput>(input, "server"))));
  ipcMain.handle(
    IPC_CHANNELS.updateServer,
    safe((_e, id: string, input: Partial<ServerInput>) => serversService.updateServer(check.id(id), check.object<Partial<ServerInput>>(input, "server")))
  );
  ipcMain.handle(IPC_CHANNELS.removeServer, safe((_e, id: string) => serversService.removeServer(check.id(id))));
  ipcMain.handle(
    IPC_CHANNELS.pingServer,
    safe((_e, address: string, port: number) => {
      rememberServerAddress(check.text(address, "server address", 260));
      return pingServer(address, check.number(port, "port", 1, 65535));
    })
  );

  // Settings
  ipcMain.handle(IPC_CHANNELS.getSettings, safe(() => settingsService.getSettings()));
  ipcMain.handle(
    IPC_CHANNELS.getSystemInfo,
    safe(() => ({
      totalRamMb: Math.round(require("node:os").totalmem() / (1024 * 1024)),
    }))
  );
  ipcMain.handle(
    IPC_CHANNELS.setSettings,
    safe(async (_e, partial: Partial<LauncherSettings>) => {
      const next = { ...check.object<Partial<LauncherSettings>>(partial, "settings") };
      const current = settingsService.getSettings();
      if (next.gameDir && next.gameDir !== current.gameDir) next.gameDir = check.pickedPath(next.gameDir);
      if (next.defaultJavaPath) {
        next.defaultJavaPath = await check.javaPath(next.defaultJavaPath, getWindow(), current.defaultJavaPath);
      }
      const updated = settingsService.setSettings(next);
      if (updated.gameDir !== current.gameDir) noteChange("The folder for new instances was changed");
      if (updated.defaultJavaPath !== current.defaultJavaPath) noteChange("The default Java program was changed");
      // Re-apply app-level effects the moment a preference changes (no restart needed).
      applyStartOnBoot();
      applyTrayPreference(getWindow);
      applyDiscordPresence();
      return updated;
    })
  );
  ipcMain.handle(
    IPC_CHANNELS.pickFolder,
    safe(async (_e, title: string) => {
      const win = getWindow();
      const result = await dialog.showOpenDialog(win!, {
        title: check.text(title, "title", 80),
        properties: ["openDirectory", "createDirectory"],
      });
      return picked(result.canceled ? undefined : result.filePaths[0]);
    })
  );
  ipcMain.handle(
    IPC_CHANNELS.pickJavaExecutable,
    safe(async () => {
      const win = getWindow();
      const result = await dialog.showOpenDialog(win!, {
        title: "Select a Java executable",
        properties: ["openFile"],
        filters: process.platform === "win32" ? [{ name: "Java", extensions: ["exe"] }] : [],
      });
      return picked(result.canceled ? undefined : result.filePaths[0]);
    })
  );
  ipcMain.handle(IPC_CHANNELS.openDataDirectory, safe(() => shell.openPath(rootDir())));

  ipcMain.handle(IPC_CHANNELS.listSkins, safe(() => skinsService.listSkins()));
  ipcMain.handle(
    IPC_CHANNELS.uploadSkin,
    safe((_e, name: string, base64Png: string, model: "classic" | "slim") =>
      skinsService.uploadSkin(check.text(name, "skin name", 100), check.text(base64Png, "skin", 1_000_000), check.oneOf(model, ["classic", "slim"] as const, "skin type"))
    )
  );
  ipcMain.handle(IPC_CHANNELS.deleteSkin, safe((_e, id: string) => skinsService.deleteSkin(check.id(id))));
  ipcMain.handle(
    IPC_CHANNELS.renameSkin,
    safe((_e, id: string, name: string) => skinsService.renameSkin(check.id(id), check.text(name, "skin name", 100)))
  );
  ipcMain.handle(
    IPC_CHANNELS.getAccountSkin,
    safe((_e, accountId: string) => skinsService.getAccountSkin(check.id(accountId)))
  );
  ipcMain.handle(
    IPC_CHANNELS.applySkin,
    safe((_e, accountId: string, skinId: string) => skinsService.applySkin(check.id(accountId), check.id(skinId)))
  );
  ipcMain.handle(
    IPC_CHANNELS.getAccountSkinTexture,
    safe((_e, accountId: string) => skinsService.getAccountSkinTexture(check.id(accountId)))
  );

  ipcMain.on(IPC_CHANNELS.windowMinimize, (event) => {
    if (!trustedSender(event, getWindow())) return;
    const win = getWindow();
    if (!win) return;
    // Settings → General → Minimize to tray: hide instead of minimizing.
    if (settingsService.getSettings().minimizeToTray) {
      win.hide();
    } else {
      win.minimize();
    }
  });
  ipcMain.on(IPC_CHANNELS.windowMaximize, (event) => {
    if (!trustedSender(event, getWindow())) return;
    const win = getWindow();
    if (!win) return;
    if (win.isMaximized()) {
      win.unmaximize();
    } else {
      win.maximize();
    }
  });
  ipcMain.handle(IPC_CHANNELS.windowIsMaximized, (event) => {
    if (!trustedSender(event, getWindow())) return false;
    return getWindow()?.isMaximized() ?? false;
  });
  ipcMain.on(IPC_CHANNELS.windowClose, (event) => {
    if (trustedSender(event, getWindow())) getWindow()?.close();
  });

  // Security log
  ipcMain.handle(IPC_CHANNELS.listSecurityEvents, safe(() => listSecurityEvents()));
  securityEvents.on("event", (event) => {
    if (event.kind !== "change") getWindow()?.webContents.send(IPC_CHANNELS.eventSecurity, event);
  });
  coreBridge.on("security.blocked", (p: { kind: string; message: string }) => {
    const kind = p?.kind === "bad-checksum" || p?.kind === "blocked-path" ? p.kind : "blocked-host";
    reportBlocked(kind, String(p?.message ?? ""));
  });

  // Forward noxara-core events straight through to the renderer.
  const forward = (channel: string) => (data: unknown) => getWindow()?.webContents.send(channel, data);
  coreBridge.on("download.progress", forward(IPC_CHANNELS.eventDownloadProgress));
  coreBridge.on("download.complete", forward(IPC_CHANNELS.eventDownloadComplete));
  coreBridge.on("game.started", forward(IPC_CHANNELS.eventGameStarted));

  // Coalesce game console output so a log-flooding game can't saturate IPC and the
  // renderer with one message per line (a real cause of freezes/crashes a few minutes
  // into a verbose modpack session — combined with the core-side rate limit in
  // launch.rs). Lines are buffered and delivered as a single batch at most every
  // GAME_OUTPUT_FLUSH_MS, or immediately when the batch cap is hit. The batch is
  // flushed synchronously inside the game.exit handler so the console always shows the
  // complete log tail before the exit/crash state lands.
  const GAME_OUTPUT_FLUSH_MS = 100;
  const GAME_OUTPUT_MAX_BATCH = 500;
  const pendingGameOutput: GameOutputPayload[] = [];
  let gameOutputFlushTimer: NodeJS.Timeout | null = null;
  const flushGameOutput = () => {
    gameOutputFlushTimer = null;
    if (pendingGameOutput.length === 0) return;
    const batch = pendingGameOutput.splice(0, pendingGameOutput.length);
    getWindow()?.webContents.send(IPC_CHANNELS.eventGameOutputBatch, batch);
  };
  coreBridge.on("game.output", (payload: GameOutputPayload) => {
    pendingGameOutput.push({ ...payload, line: redactLogText(payload.line) });
    if (pendingGameOutput.length >= GAME_OUTPUT_MAX_BATCH) {
      flushGameOutput();
      return;
    }
    if (gameOutputFlushTimer === null) {
      gameOutputFlushTimer = setTimeout(flushGameOutput, GAME_OUTPUT_FLUSH_MS);
    }
  });

  // A user-requested stop (launchService.killInstance) makes the core report the
  // process as exited non-zero -> `crashed: true`. Normalize that to a normal exit so
  // the renderer never shows a crash banner for a stop the user initiated. Only a
  // genuinely crashed/launch-failed instance should surface as crashed.
  coreBridge.on("game.exit", (p: { instanceId: string; code: number | null; crashed: boolean }) => {
    const userStopped = launchService.takeUserStopped(p.instanceId);
    // Flush any buffered console lines BEFORE the exit event so the renderer's crash
    // diagnosis (which reads the log tail) sees the final output.
    flushGameOutput();
    getWindow()?.webContents.send(IPC_CHANNELS.eventGameExit, {
      ...p,
      crashed: userStopped ? false : p.crashed,
    });
  });
  coreBridge.on("forge.install.progress", forward(IPC_CHANNELS.eventForgeInstallProgress));

  // Global activity events -> renderer overlay.
  activityEvents.on("updated", (payload) => getWindow()?.webContents.send(IPC_CHANNELS.eventActivityUpdated, payload));
  activityEvents.on("removed", (payload) => getWindow()?.webContents.send(IPC_CHANNELS.eventActivityRemoved, payload));

  // Aggregate real progress from every source into the activity registry. Services own
  // the lifecycle (terminal states / status transitions); this layer only feeds bytes,
  // file counts, and stage messages through so the overlay always shows backend truth.
  coreBridge.on("download.progress", (p: { taskId: string; label: string; bytesDownloaded: number; totalBytes: number; fileIndex: number; fileCount: number }) => {
    progressActivity(
      p.taskId,
      {
        currentBytes: p.bytesDownloaded,
        totalBytes: p.totalBytes,
        currentFile: p.label,
        completedFiles: p.fileIndex,
        totalFiles: p.fileCount,
        progress: p.totalBytes > 0 ? p.bytesDownloaded / p.totalBytes : undefined,
      },
      "downloading"
    );
  });

  coreBridge.on("forge.install.progress", (p: { taskId: string; stage: string; message: string }) => {
    if (p.stage === "complete") {
      succeedActivity(p.taskId, { description: p.message });
    } else {
      progressActivity(p.taskId, {}, "installing", { description: p.message });
    }
  });

  // Mod downloads run in Node (not the Rust sidecar), so forward their events directly
  // AND feed the bytes into the activity registry (progressActivity is a no-op when no
  // activity carries the taskId, so repair's shared taskId also benefits).
  modsService.modDownloadEvents.on("progress", forward(IPC_CHANNELS.eventModDownloadProgress));
  modsService.modDownloadEvents.on("complete", forward(IPC_CHANNELS.eventModDownloadComplete));
  modsService.modDownloadEvents.on(
    "progress",
    (p: { taskId: string; bytesDownloaded: number; totalBytes: number }) => {
      progressActivity(
        p.taskId,
        {
          currentBytes: p.bytesDownloaded,
          totalBytes: p.totalBytes,
          progress: p.totalBytes > 0 ? p.bytesDownloaded / p.totalBytes : undefined,
        },
        "downloading"
      );
    }
  );

  // Content downloads (resource packs / shaders / modpacks) also run in Node.
  contentService.contentDownloadEvents.on("progress", forward(IPC_CHANNELS.eventContentDownloadProgress));
  contentService.contentDownloadEvents.on("complete", forward(IPC_CHANNELS.eventContentDownloadComplete));
  contentService.contentDownloadEvents.on(
    "progress",
    (p: { taskId: string; bytesDownloaded: number; totalBytes: number }) => {
      progressActivity(
        p.taskId,
        {
          currentBytes: p.bytesDownloaded,
          totalBytes: p.totalBytes,
          progress: p.totalBytes > 0 ? p.bytesDownloaded / p.totalBytes : undefined,
        },
        "downloading"
      );
    }
  );

  // Keep the renderer's Downloads page in sync with which tasks can be cancelled/retried.
  const forwardTasks = () =>
    getWindow()?.webContents.send(IPC_CHANNELS.eventDownloadTasksChanged, { tasks: listDownloadTasks() });
  downloadControlEvents.on("changed", forwardTasks);

  // Keep the activity registry's cancel/retry flags in sync with the same registry.
  const syncActivityControls = () => syncDownloadControls(listDownloadTasks());
  downloadControlEvents.on("changed", syncActivityControls);
  // Seed both once in case work was active before this handler registered.
  forwardTasks();
  syncControlsNow();
}
