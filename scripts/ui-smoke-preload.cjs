// Synthetic renderer fixture only. Never loads the launcher's main process or user data.
const { contextBridge } = require("electron");
const skinDataUrl = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAYAAACqaXHeAAAA7UlEQVR42u3ZwQnCMBSA4SwRiqJQ0JsXh3AKp/DuBq7hHA7iyUMdIfcIgqI95NG+ljZ5/w8PEbU0H0WxcU5oXVUxNa70AAAAAAAAAKBgAGmBYw8Acwe4X8/JMQHgvY8hhO+if59zBVgCuBwP7zELYP4KKBKgnV+sYmqkz292+9hlup7f0McDAADrANKCpWmfwLLeJmfo90uvAwDARACn5vb3aBLgMwAAAABfgvwM9gSQ/o1KIwI8nk3UDAC5AxARERERERERaRt7cxUAAADIa8Ha2+rq+/4AAAAAAAAAAAAAcwXIfvdXu70OwMQAL0q9zhSbYzwsAAAAAElFTkSuQmCC";
const createdAt = "2026-01-01T00:00:00.000Z";
const instances = ["Vanilla Survival", "Fabric Modded", "Creative World"].map((name, i) => ({
  id: `preview-${i}`, name, minecraftVersion: i === 2 ? "1.20.6" : "1.21.4",
  loader: i === 1 ? "fabric" : "vanilla", loaderVersion: i === 1 ? "0.16.10" : null,
  instanceDir: "", javaPath: null, minRamMb: 2048, maxRamMb: 4096,
   jvmArgs: "", gameArgs: "", iconPath: null, favorite: false, createdAt, lastPlayedAt: null,
}));
let settings = {
  gameDir: "", defaultJavaPath: "", autoDetectJava: true, defaultMinRamMb: 2048,
  defaultMaxRamMb: 4096, launchWidth: 854, launchHeight: 480, minimizeOnLaunch: false,
  closeOnLaunch: false, startMinimized: false, showSnapshots: false, maxConcurrentDownloads: 8,
  startOnBoot: false, minimizeToTray: false, confirmBeforeCloseRunningInstances: true,
  discordRpc: false, discordServerPrivacy: "hide", uiScale: 1, compactMode: false,
  uiTheme: "dark", motionPreference: "full",
  ui3dEffects: true, downloadRetryCount: 3, downloadTimeoutSec: 120, debugMode: false,
};
const api = {
  listInstances: async () => instances,
  listAccounts: async () => [{ id: "preview-account", kind: "offline", username: "PreviewPlayer", uuid: "00000000-0000-3000-8000-000000000000", isActive: true, avatarUrl: null, createdAt }],
  getSettings: async () => settings,
  setSettings: async (patch) => (settings = { ...settings, ...patch }),
  listRunningInstances: async () => [],
  listInstalledMods: async () => [],
  listActivities: async () => ({ activities: [] }),
  listSkins: async () => [],
  listSecurityEvents: async () => [{ at: createdAt, kind: "blocked-host", message: "Refused to connect to example.com" }],
  onSecurityEvent: () => () => {},
  getAccountSkinTexture: async () => ({ dataUrl: skinDataUrl, model: "classic", source: "library" }),
  getAccountSkin: async () => null,
  listServers: async () => [],
  getSystemInfo: async () => ({ totalRamMb: 16384 }),
  detectJava: async () => [{ path: "C:\\Fixture\\java\\bin\\java.exe", version: "21.0.5", majorVersion: 21, vendor: "Fixture OpenJDK", is64bit: true }],
  getVersionManifest: async () => ({ latest: { release: "1.21.4", snapshot: "1.21.4" }, versions: [{ id: "1.21.4", type: "release", releaseTime: createdAt }] }),
  getModCategories: async () => [],
  listInstalledContent: async () => [],
  checkModpackUpdates: async () => [],
  checkContentUpdates: async () => [],
  checkModUpdates: async () => [],
  listBackups: async () => [],
  checkInstanceHealth: async () => ({ instanceId: "preview-0", checks: [], healthy: true }),
  getStorageBreakdown: async () => ({
    categories: [{ id: "instances", label: "Instances", path: "C:\\Fixture\\instances", sizeBytes: 123456789, clearable: false, hint: "Synthetic instance storage" }],
    totalBytes: 123456789, diskFreeBytes: 150000000000, diskTotalBytes: 500000000000,
  }),
  searchMods: async (query) => ({
    hits: ["Quiet Worlds", "Stonework", "Vanilla Essentials"].map((title, i) => ({
      projectId: `fixture-project-${i}`, slug: `fixture-${i}`, title, description: "Synthetic preview content. A carefully curated Minecraft experience with familiar building blocks and thoughtful details.",
      author: "Fixture Studio", iconUrl: skinDataUrl, downloads: 123450 + i * 1000, follows: 1500, categories: [], loaders: ["fabric"],
      latestVersionId: null, projectType: query.projectType ?? "mod",
    })), totalHits: 3, offset: 0, limit: 20,
  }),
  getModVersions: async () => [],
  updateInstance: async (id, patch) => {
    const instance = instances.find((i) => i.id === id);
    if (!instance) throw new Error("Unknown fixture instance");
    Object.assign(instance, patch);
    return instance;
  },
  launchInstance: async () => { throw new Error("Preview fixture: game launch intentionally unavailable"); },
  openInstanceFolder: async () => {},
  windowMinimize: () => {}, windowMaximize: () => {}, windowClose: () => {},
  windowIsMaximized: async () => false, onWindowStateChanged: () => () => {},
};
for (const name of ["onGameStarted", "onGameOutputBatch", "onGameExit", "onActivityUpdated", "onActivityRemoved"]) {
  api[name] = () => () => {};
}
const activityListeners = new Set();
api.onActivityUpdated = (callback) => { activityListeners.add(callback); return () => activityListeners.delete(callback); };
contextBridge.exposeInMainWorld("noxaraFixture", {
  activity: (record) => {
    for (const callback of activityListeners) callback({ activity: record, terminal: ["completed", "cancelled", "failed"].includes(record.status) });
  },
});
contextBridge.exposeInMainWorld("noxara", api);
