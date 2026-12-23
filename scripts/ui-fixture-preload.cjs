// Visual verification only. Never included in packaged application files.
const { contextBridge } = require("electron");
const now = new Date().toISOString();
const account = { id: "preview-account", kind: "offline", username: "Player", uuid: "preview", avatarUrl: null, isActive: true, createdAt: now };
const instances = [
  { id: "survival", name: "Survival", minecraftVersion: "1.21.1", loader: "vanilla", lastPlayedAt: now },
  { id: "create", name: "Create workshop", minecraftVersion: "1.20.1", loader: "forge", lastPlayedAt: null },
  { id: "fabric", name: "Fabric essentials", minecraftVersion: "1.21.1", loader: "fabric", lastPlayedAt: null },
].map((item) => ({ loaderVersion: null, javaPath: null, minRamMb: 2048, maxRamMb: 4096, jvmArgs: "", gameArgs: "", iconPath: null, createdAt: now, favorite: false, ...item }));
const settings = { gameDir: "", defaultJavaPath: "", autoDetectJava: true, defaultMinRamMb: 2048, defaultMaxRamMb: 4096, launchWidth: 854, launchHeight: 480, minimizeOnLaunch: false, closeOnLaunch: false, startMinimized: false, showSnapshots: false, maxConcurrentDownloads: 8, startOnBoot: false, minimizeToTray: false, confirmBeforeCloseRunningInstances: true, discordRpc: true, uiScale: 1, compactMode: false, uiAnimations: true, downloadRetryCount: 3, downloadTimeoutSec: 120, debugMode: false };
const api = {};
for (const name of ["listInstalledMods", "checkModUpdates", "listInstalledContent", "checkModpackUpdates", "checkContentUpdates", "listRunningInstances", "getModCategories", "listSkins", "listBackups", "detectJava", "listSecurityEvents"]) api[name] = async () => [];
for (const name of ["onGameStarted", "onGameOutputBatch", "onGameExit", "onActivityUpdated", "onActivityRemoved", "onSecurityEvent"]) api[name] = () => () => {};
Object.assign(api, {
  listAccounts: async () => [account],
  listInstances: async () => process.env.NOXARA_UI_EMPTY ? [] : instances,
  getSettings: async () => ({ ...settings, discordServerPrivacy: "domain" }),
  listActivities: async () => ({ activities: [] }),
  getVersionManifest: async () => ({ latest: { release: "1.21.1", snapshot: "1.21.1" }, versions: [{ id: "1.21.1", type: "release", releaseTime: now }] }),
  searchMods: async () => ({ hits: [], totalHits: 0, offset: 0, limit: 20 }),
  listServers: async () => [],
  getAccountSkin: async () => null,
  getAccountSkinTexture: async () => null,
  getSystemInfo: async () => ({ totalRamMb: 16384 }),
  getStorageBreakdown: async () => ({ totalBytes: 0, diskFreeBytes: 512e9, diskTotalBytes: 1e12, categories: [] }),
  windowMinimize: () => {}, windowMaximize: () => {}, windowClose: () => {},
  windowIsMaximized: async () => false, onWindowStateChanged: () => () => {},
});
contextBridge.exposeInMainWorld("noxara", api);
