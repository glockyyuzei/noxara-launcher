/**
 * The ONLY bridge between the sandboxed renderer and privileged main process.
 * Exposes a narrow, typed API via contextBridge — no ipcRenderer, no Node globals,
 * no raw channel strings ever reach the renderer (spec section 2: secure IPC).
 */
import { contextBridge, ipcRenderer } from "electron";
import { IPC_CHANNELS } from "../shared/types/ipc";
import type {
  ActivityListPayload,
  ActivityUpdatedPayload,
  ActivityRemovedPayload,
  ContentCategory,
  ContentDownloadCompletePayload,
  ContentDownloadProgressPayload,
  CreateInstanceInput,
  UpdateInstanceInput,
  DownloadCompletePayload,
  DownloadProgressPayload,
  DownloadTaskInfo,
  DownloadTasksChangedPayload,
  ForgeInstallProgressPayload,
  GameExitPayload,
  GameOutputPayload,
  GameStartedPayload,
  InstanceHealthReport,
  ModDependenciesResult,
  ModDownloadCompletePayload,
  ModDownloadProgressPayload,
  ModLoader,
  ModSearchQuery,
  MicrosoftDeviceCodeInfo,
  ModpackImportInput,
  SecurityEvent,
  ServerInput,
  ServerPingResult,
} from "../shared/types/ipc";

/** Electron puts "Error invoking remote method '...'" in front of every error. The pages
 * show these messages, so only the real text is passed on. */
function invoke(channel: string, ...args: unknown[]) {
  return ipcRenderer.invoke(channel, ...args).catch((err: unknown) => {
    const message = err instanceof Error ? err.message : String(err);
    throw new Error(message.replace(/^Error invoking remote method '[^']*': (?:\w*Error: )?/, ""));
  });
}

const api = {
  getVersionManifest: (forceRefresh?: boolean) => invoke(IPC_CHANNELS.getVersionManifest, forceRefresh),

  detectJava: () => invoke(IPC_CHANNELS.detectJava),
  testJavaPath: (path: string) => invoke(IPC_CHANNELS.testJavaPath, path),
  ensureJavaRuntime: (majorVersion: number) => invoke(IPC_CHANNELS.ensureJavaRuntime, majorVersion),

  listInstances: () => invoke(IPC_CHANNELS.listInstances),
  createInstance: (input: CreateInstanceInput) => invoke(IPC_CHANNELS.createInstance, input),
  updateInstance: (id: string, patch: UpdateInstanceInput) => invoke(IPC_CHANNELS.updateInstance, id, patch),
  deleteInstance: (id: string) => invoke(IPC_CHANNELS.deleteInstance, id),
  duplicateInstance: (id: string, newName: string) => invoke(IPC_CHANNELS.duplicateInstance, id, newName),
  openInstanceFolder: (id: string) => invoke(IPC_CHANNELS.openInstanceFolder, id),

  listBackups: (instanceId: string) => invoke(IPC_CHANNELS.listBackups, instanceId),
  createBackup: (instanceId: string, label: string) =>
    invoke(IPC_CHANNELS.createBackup, instanceId, label),
  restoreBackup: (backupId: string) => invoke(IPC_CHANNELS.restoreBackup, backupId),
  deleteBackup: (backupId: string) => invoke(IPC_CHANNELS.deleteBackup, backupId),

  getStorageBreakdown: () => invoke(IPC_CHANNELS.getStorageBreakdown),
  clearStorageCache: (categoryId: string) => invoke(IPC_CHANNELS.clearStorageCache, categoryId),

  listAccounts: () => invoke(IPC_CHANNELS.listAccounts),
  createOfflineProfile: (username: string) => invoke(IPC_CHANNELS.createOfflineProfile, username),
  setActiveAccount: (id: string) => invoke(IPC_CHANNELS.setActiveAccount, id),
  removeAccount: (id: string) => invoke(IPC_CHANNELS.removeAccount, id),
  startMicrosoftLogin: (): Promise<MicrosoftDeviceCodeInfo> => invoke(IPC_CHANNELS.startMicrosoftLogin),
  completeMicrosoftLogin: (loginId: string) => invoke(IPC_CHANNELS.completeMicrosoftLogin, loginId),
  cancelMicrosoftLogin: () => invoke(IPC_CHANNELS.cancelMicrosoftLogin),
  getNoxaraAccount: () => invoke(IPC_CHANNELS.getNoxaraAccount),
  startNoxaraLogin: () => invoke(IPC_CHANNELS.startNoxaraLogin),
  openNoxaraLogin: (id: string) => invoke(IPC_CHANNELS.openNoxaraLogin, id),
  completeNoxaraLogin: (id: string) => invoke(IPC_CHANNELS.completeNoxaraLogin, id),
  cancelNoxaraLogin: () => invoke(IPC_CHANNELS.cancelNoxaraLogin),
  disconnectNoxara: () => invoke(IPC_CHANNELS.disconnectNoxara),
  openNoxaraWebsite: () => invoke(IPC_CHANNELS.openNoxaraWebsite),
  linkMinecraft: () => invoke(IPC_CHANNELS.linkMinecraft),
  adminDoor: () => invoke(IPC_CHANNELS.adminDoor),
  openAdmin: (password: string) => invoke(IPC_CHANNELS.openAdmin, password),
  closeAdmin: () => invoke(IPC_CHANNELS.closeAdmin),
  adminCall: <T>(page: string, query?: Record<string, string>, body?: object) => invoke(IPC_CHANNELS.adminCall, page, query, body) as Promise<T>,
  sitePicture: (address: string) => invoke(IPC_CHANNELS.sitePicture, address),
  getWardrobe: () => invoke(IPC_CHANNELS.getWardrobe),
  wearCloak: (id: string, on: boolean) => invoke(IPC_CHANNELS.wearCloak, id, on),
  buyCloak: (id: string) => invoke(IPC_CHANNELS.buyCloak, id),

  listSecurityEvents: () => invoke(IPC_CHANNELS.listSecurityEvents),
  onSecurityEvent: (cb: (event: SecurityEvent) => void) => {
    const listener = (_: unknown, data: SecurityEvent) => cb(data);
    ipcRenderer.on(IPC_CHANNELS.eventSecurity, listener);
    return () => ipcRenderer.removeListener(IPC_CHANNELS.eventSecurity, listener);
  },
  openExternal: (url: string) => invoke(IPC_CHANNELS.openExternal, url),
  refreshAccountProfile: (accountId: string) => invoke(IPC_CHANNELS.refreshAccountProfile, accountId),

  launchInstance: (id: string, extraGameArgs?: string[]) =>
    invoke(IPC_CHANNELS.launchInstance, id, extraGameArgs),
  listRunningInstances: () => invoke(IPC_CHANNELS.listRunningInstances),
  killInstance: (instanceId: string) => invoke(IPC_CHANNELS.killInstance, instanceId),

  getForgeVersions: (mcVersion: string) => invoke(IPC_CHANNELS.getForgeVersions, mcVersion),
  getNeoForgeVersions: (mcVersion: string) => invoke(IPC_CHANNELS.getNeoForgeVersions, mcVersion),
  getFabricLoaderVersions: (mcVersion: string, forceRefresh?: boolean) =>
    invoke(IPC_CHANNELS.getFabricLoaderVersions, mcVersion, forceRefresh),
  getQuiltLoaderVersions: (mcVersion: string, forceRefresh?: boolean) =>
    invoke(IPC_CHANNELS.getQuiltLoaderVersions, mcVersion, forceRefresh),

  searchMods: (query: ModSearchQuery) => invoke(IPC_CHANNELS.searchMods, query),
  getModCategories: () => invoke(IPC_CHANNELS.getModCategories),
  getModVersions: (projectId: string, loader?: ModLoader, gameVersion?: string) =>
    invoke(IPC_CHANNELS.getModVersions, projectId, loader, gameVersion),
  installMod: (instanceId: string, projectId: string, versionId: string) =>
    invoke(IPC_CHANNELS.installMod, instanceId, projectId, versionId),
  listInstalledMods: (instanceId: string) => invoke(IPC_CHANNELS.listInstalledMods, instanceId),
  removeMod: (instanceId: string, modId: string) => invoke(IPC_CHANNELS.removeMod, instanceId, modId),
  checkModUpdates: (instanceId: string) => invoke(IPC_CHANNELS.checkModUpdates, instanceId),
  getModDependencies: (instanceId: string, versionId: string): Promise<ModDependenciesResult> =>
    invoke(IPC_CHANNELS.getModDependencies, instanceId, versionId),

  installContent: (instanceId: string, versionId: string, category: ContentCategory) =>
    invoke(IPC_CHANNELS.installContent, instanceId, versionId, category),
  listInstalledContent: (instanceId: string, category: ContentCategory) =>
    invoke(IPC_CHANNELS.listInstalledContent, instanceId, category),
  removeContent: (instanceId: string, itemId: string, category: ContentCategory) =>
    invoke(IPC_CHANNELS.removeContent, instanceId, itemId, category),
  setContentEnabled: (instanceId: string, itemId: string, category: ContentCategory, enabled: boolean) =>
    invoke(IPC_CHANNELS.setContentEnabled, instanceId, itemId, category, enabled),
  checkModpackUpdates: (instanceId: string) => invoke(IPC_CHANNELS.checkModpackUpdates, instanceId),
  checkContentUpdates: (instanceId: string, category: ContentCategory) =>
    invoke(IPC_CHANNELS.checkContentUpdates, instanceId, category),

  pickModpackFile: (): Promise<string | null> => invoke(IPC_CHANNELS.pickModpackFile),
  pickModpackFolder: (): Promise<string | null> => invoke(IPC_CHANNELS.pickModpackFolder),
  probeModpack: (packPath: string) => invoke(IPC_CHANNELS.probeModpack, packPath),
  importModpackFromFile: (packPath: string, input: ModpackImportInput) =>
    invoke(IPC_CHANNELS.importModpackFromFile, packPath, input),
  installModpackNewInstance: (versionId: string, input: ModpackImportInput) =>
    invoke(IPC_CHANNELS.installModpackNewInstance, versionId, input),
  pickModpackSavePath: (defaultFileName: string): Promise<string | null> =>
    invoke(IPC_CHANNELS.pickModpackSavePath, defaultFileName),
  exportModpack: (instanceId: string, destPath: string) =>
    invoke(IPC_CHANNELS.exportModpack, instanceId, destPath),

  listDownloadTasks: (): Promise<DownloadTaskInfo[]> => invoke(IPC_CHANNELS.listDownloadTasks),
  cancelDownload: (taskId: string) => invoke(IPC_CHANNELS.cancelDownload, taskId),
  retryDownload: (taskId: string) => invoke(IPC_CHANNELS.retryDownload, taskId),

  listActivities: (): Promise<ActivityListPayload> => invoke(IPC_CHANNELS.listActivities),
  cancelActivity: (activityId: string) => invoke(IPC_CHANNELS.cancelActivity, activityId),
  retryActivity: (activityId: string) => invoke(IPC_CHANNELS.retryActivity, activityId),
  clearCompletedActivities: () => invoke(IPC_CHANNELS.clearCompletedActivities),

  checkInstanceHealth: (instanceId: string): Promise<InstanceHealthReport> =>
    invoke(IPC_CHANNELS.checkInstanceHealth, instanceId),
  repairInstance: (instanceId: string): Promise<InstanceHealthReport> =>
    invoke(IPC_CHANNELS.repairInstance, instanceId),

  listServers: (instanceId?: string | null) => invoke(IPC_CHANNELS.listServers, instanceId),
  addServer: (input: ServerInput) => invoke(IPC_CHANNELS.addServer, input),
  updateServer: (id: string, input: Partial<ServerInput>) => invoke(IPC_CHANNELS.updateServer, id, input),
  removeServer: (id: string) => invoke(IPC_CHANNELS.removeServer, id),
  pingServer: (address: string, port: number): Promise<ServerPingResult> =>
    invoke(IPC_CHANNELS.pingServer, address, port),

  getSettings: () => invoke(IPC_CHANNELS.getSettings),
  setSettings: (partial: Record<string, unknown>) => invoke(IPC_CHANNELS.setSettings, partial),
  getSystemInfo: () => invoke(IPC_CHANNELS.getSystemInfo),
  pickFolder: (title: string) => invoke(IPC_CHANNELS.pickFolder, title),
  pickJavaExecutable: () => invoke(IPC_CHANNELS.pickJavaExecutable),
  openDataDirectory: () => invoke(IPC_CHANNELS.openDataDirectory),

  listSkins: () => invoke(IPC_CHANNELS.listSkins),
  uploadSkin: (name: string, base64Png: string, model: "classic" | "slim") =>
    invoke(IPC_CHANNELS.uploadSkin, name, base64Png, model),
  deleteSkin: (id: string) => invoke(IPC_CHANNELS.deleteSkin, id),
  renameSkin: (id: string, name: string) => invoke(IPC_CHANNELS.renameSkin, id, name),
  getAccountSkin: (accountId: string) => invoke(IPC_CHANNELS.getAccountSkin, accountId),
  applySkin: (accountId: string, skinId: string) =>
    invoke(IPC_CHANNELS.applySkin, accountId, skinId),
  getAccountSkinTexture: (accountId: string) =>
    invoke(IPC_CHANNELS.getAccountSkinTexture, accountId),

  windowMinimize: () => ipcRenderer.send(IPC_CHANNELS.windowMinimize),
  windowMaximize: () => ipcRenderer.send(IPC_CHANNELS.windowMaximize),
  windowClose: () => ipcRenderer.send(IPC_CHANNELS.windowClose),
  windowIsMaximized: () => invoke(IPC_CHANNELS.windowIsMaximized),
  onWindowStateChanged: (cb: (isMaximized: boolean) => void) => {
    const listener = (_e: unknown, isMaximized: boolean) => cb(isMaximized);
    ipcRenderer.on(IPC_CHANNELS.eventWindowStateChanged, listener);
    return () => ipcRenderer.removeListener(IPC_CHANNELS.eventWindowStateChanged, listener);
  },

  onDownloadProgress: (cb: (payload: DownloadProgressPayload) => void) => {
    const listener = (_e: unknown, payload: DownloadProgressPayload) => cb(payload);
    ipcRenderer.on(IPC_CHANNELS.eventDownloadProgress, listener);
    return () => ipcRenderer.removeListener(IPC_CHANNELS.eventDownloadProgress, listener);
  },
  onDownloadComplete: (cb: (payload: DownloadCompletePayload) => void) => {
    const listener = (_e: unknown, payload: DownloadCompletePayload) => cb(payload);
    ipcRenderer.on(IPC_CHANNELS.eventDownloadComplete, listener);
    return () => ipcRenderer.removeListener(IPC_CHANNELS.eventDownloadComplete, listener);
  },
  onGameOutput: (cb: (payload: GameOutputPayload) => void) => {
    const listener = (_e: unknown, payload: GameOutputPayload) => cb(payload);
    ipcRenderer.on(IPC_CHANNELS.eventGameOutput, listener);
    return () => ipcRenderer.removeListener(IPC_CHANNELS.eventGameOutput, listener);
  },
  onGameOutputBatch: (cb: (payloads: GameOutputPayload[]) => void) => {
    const listener = (_e: unknown, payloads: GameOutputPayload[]) => cb(payloads);
    ipcRenderer.on(IPC_CHANNELS.eventGameOutputBatch, listener);
    return () => ipcRenderer.removeListener(IPC_CHANNELS.eventGameOutputBatch, listener);
  },
  onGameStarted: (cb: (payload: GameStartedPayload) => void) => {
    const listener = (_e: unknown, payload: GameStartedPayload) => cb(payload);
    ipcRenderer.on(IPC_CHANNELS.eventGameStarted, listener);
    return () => ipcRenderer.removeListener(IPC_CHANNELS.eventGameStarted, listener);
  },
  onGameExit: (cb: (payload: GameExitPayload) => void) => {
    const listener = (_e: unknown, payload: GameExitPayload) => cb(payload);
    ipcRenderer.on(IPC_CHANNELS.eventGameExit, listener);
    return () => ipcRenderer.removeListener(IPC_CHANNELS.eventGameExit, listener);
  },
  onModDownloadProgress: (cb: (payload: ModDownloadProgressPayload) => void) => {
    const listener = (_e: unknown, payload: ModDownloadProgressPayload) => cb(payload);
    ipcRenderer.on(IPC_CHANNELS.eventModDownloadProgress, listener);
    return () => ipcRenderer.removeListener(IPC_CHANNELS.eventModDownloadProgress, listener);
  },
  onContentDownloadProgress: (cb: (payload: ContentDownloadProgressPayload) => void) => {
    const listener = (_e: unknown, payload: ContentDownloadProgressPayload) => cb(payload);
    ipcRenderer.on(IPC_CHANNELS.eventContentDownloadProgress, listener);
    return () => ipcRenderer.removeListener(IPC_CHANNELS.eventContentDownloadProgress, listener);
  },
  onContentDownloadComplete: (cb: (payload: ContentDownloadCompletePayload) => void) => {
    const listener = (_e: unknown, payload: ContentDownloadCompletePayload) => cb(payload);
    ipcRenderer.on(IPC_CHANNELS.eventContentDownloadComplete, listener);
    return () => ipcRenderer.removeListener(IPC_CHANNELS.eventContentDownloadComplete, listener);
  },
  onModDownloadComplete: (cb: (payload: ModDownloadCompletePayload) => void) => {
    const listener = (_e: unknown, payload: ModDownloadCompletePayload) => cb(payload);
    ipcRenderer.on(IPC_CHANNELS.eventModDownloadComplete, listener);
    return () => ipcRenderer.removeListener(IPC_CHANNELS.eventModDownloadComplete, listener);
  },
  onForgeInstallProgress: (cb: (payload: ForgeInstallProgressPayload) => void) => {
    const listener = (_e: unknown, payload: ForgeInstallProgressPayload) => cb(payload);
    ipcRenderer.on(IPC_CHANNELS.eventForgeInstallProgress, listener);
    return () => ipcRenderer.removeListener(IPC_CHANNELS.eventForgeInstallProgress, listener);
  },
  onDownloadTasksChanged: (cb: (payload: DownloadTasksChangedPayload) => void) => {
    const listener = (_e: unknown, payload: DownloadTasksChangedPayload) => cb(payload);
    ipcRenderer.on(IPC_CHANNELS.eventDownloadTasksChanged, listener);
    return () => ipcRenderer.removeListener(IPC_CHANNELS.eventDownloadTasksChanged, listener);
  },
  onActivityUpdated: (cb: (payload: ActivityUpdatedPayload) => void) => {
    const listener = (_e: unknown, payload: ActivityUpdatedPayload) => cb(payload);
    ipcRenderer.on(IPC_CHANNELS.eventActivityUpdated, listener);
    return () => ipcRenderer.removeListener(IPC_CHANNELS.eventActivityUpdated, listener);
  },
  onActivityRemoved: (cb: (payload: ActivityRemovedPayload) => void) => {
    const listener = (_e: unknown, payload: ActivityRemovedPayload) => cb(payload);
    ipcRenderer.on(IPC_CHANNELS.eventActivityRemoved, listener);
    return () => ipcRenderer.removeListener(IPC_CHANNELS.eventActivityRemoved, listener);
  },
};

contextBridge.exposeInMainWorld("noxara", api);

export type PreloadApi = typeof api;
