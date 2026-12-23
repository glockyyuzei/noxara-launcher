// Run: node scripts/ui-smoke.cjs (requires npm run build:renderer first).
// Screenshots contain synthetic fixture data, not real launcher accounts.
const path = require("node:path");
const fs = require("node:fs");
const root = path.resolve(__dirname, "..");
if (!process.versions.electron) {
  const { spawnSync } = require("node:child_process");
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  const result = spawnSync(require("electron"), [__filename], { env, stdio: "inherit" });
  process.exit(result.status ?? 1);
}
const { app, BrowserWindow } = require("electron");
app.commandLine.appendSwitch("disable-backgrounding-occluded-windows");
const output = path.join(root, ".git", "noxara-ui-smoke");
fs.mkdirSync(output, { recursive: true });
app.setPath("userData", path.join(output, "profile"));
app.whenReady().then(async () => {
  const win = new BrowserWindow({
    width: 1586, height: 992, show: false,
    webPreferences: { preload: path.join(__dirname, "ui-smoke-preload.cjs"), contextIsolation: true, sandbox: true, nodeIntegration: false, backgroundThrottling: false },
  });
  // Visible but unfocused: Chromium can otherwise suspend CSS animation timelines.
  win.showInactive();
  const errors = [];
  win.webContents.on("console-message", (_event, level, message) => {
    if (level >= 3) { errors.push(message); console.error("Renderer:", message); }
  });
  await win.loadFile(path.join(root, "dist", "renderer", "index.html"));
  const ready = await win.webContents.executeJavaScript(`new Promise((resolve, reject) => {
    const start = performance.now();
    const check = () => {
      if (document.body.innerText.includes("Vanilla Survival")) return resolve(true);
      if (performance.now() - start > 15000) return reject(new Error("Home fixture did not render"));
      requestAnimationFrame(check);
    }; check();
  })`);
  await win.webContents.executeJavaScript(`document.fonts.ready`);
  // Let the dynamically imported scenes finish their initial paint and skin load.
  await new Promise((resolve) => setTimeout(resolve, 4000));
  fs.writeFileSync(path.join(output, "home-wide.png"), (await win.webContents.capturePage()).toPNG());
  const metrics = await win.webContents.executeJavaScript(`({
    title: document.title, canvasCount: document.querySelectorAll("canvas").length,
    overflow: document.documentElement.scrollWidth > innerWidth,
    links: [...document.querySelectorAll("a")].map(a => a.getAttribute("href")),
    heapBytes: performance.memory?.usedJSHeapSize
  })`);
  win.setSize(1000, 720);
  await new Promise((resolve) => setTimeout(resolve, 250));
  fs.writeFileSync(path.join(output, "home-compact.png"), (await win.webContents.capturePage()).toPNG());
  const compactOverflow = await win.webContents.executeJavaScript("document.documentElement.scrollWidth > innerWidth");
  const serversRemoved = !metrics.links.some((link) => link === "#/servers");
  // The hero is a Canvas 2D scene over a static backdrop. Confirm it mounted rather
  // than leaving the Suspense fallback up.
  const hero = await win.webContents.executeJavaScript(`({
    canvas: !!document.querySelector(".yz-hero-scene canvas"),
    fallback: !!document.querySelector(".yz-island-fallback"),
  })`);
  // Exercise the real settings path: persist ui3dEffects=false, re-apply appearance,
  // and confirm the animated hero canvas is gone and the static fallback is rendered.
  const no3d = await win.webContents.executeJavaScript(`(async () => {
    await window.noxara.setSettings({ ui3dEffects: false });
    window.dispatchEvent(new Event("noxara:settings-applied"));
    await new Promise((resolve) => setTimeout(resolve, 900));
    return {
      canvasCount: document.querySelectorAll("canvas").length,
      fallback: !!document.querySelector(".yz-island-fallback"),
      stored: (await window.noxara.getSettings()).ui3dEffects,
    };
  })()`);
  fs.writeFileSync(path.join(output, "home-no3d.png"), (await win.webContents.capturePage()).toPNG());
  const modernization = await require("./ui-modernization-checks.cjs")(win, output);
  const result = { fixture: true, ready, metrics, compactOverflow, serversRemoved, hero, no3d, modernization, errors };
  fs.writeFileSync(path.join(output, "results.json"), JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result, null, 2));
  win.destroy();
  const no3dFailed = no3d.canvasCount !== 0 || !no3d.fallback || no3d.stored !== false;
  app.exit(errors.length || metrics.overflow || compactOverflow || !serversRemoved || !hero.canvas || hero.fallback || no3dFailed ? 1 : 0);
}).catch((error) => { console.error(error); app.exit(1); });
