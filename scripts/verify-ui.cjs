// Run after build:renderer: electron scripts/verify-ui.cjs
const { app, BrowserWindow } = require("electron");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const assert = require("node:assert/strict");
const temporary = fs.mkdtempSync(path.join(os.tmpdir(), "noxara-ui-check-"));
app.setPath("userData", temporary);
const output = path.resolve("dist/visual-checks");
fs.mkdirSync(output, { recursive: true });
const errors = [];
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

app.whenReady().then(async () => {
  const win = new BrowserWindow({ width: 1280, height: 900, show: true, frame: false, webPreferences: { preload: path.join(__dirname, "ui-fixture-preload.cjs"), contextIsolation: true, sandbox: false, backgroundThrottling: false } });
  win.webContents.on("console-message", (_event, level, message) => { if (level >= 3) errors.push(message); });
  await win.loadFile(path.resolve("dist/renderer/index.html"));
  await delay(350);
  const evaluate = (script) => win.webContents.executeJavaScript(script);
  const paint = () => evaluate("new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))");
  const capture = async (name) => { await paint(); fs.writeFileSync(path.join(output, `${name}.png`), (await win.webContents.capturePage()).toPNG()); };
  const route = async (name) => { await evaluate(`location.hash = ${JSON.stringify(`#${name}`)}`); await delay(250); await paint(); };

  const home = await evaluate(`(() => {
    const primary = document.querySelector('.yz-play');
    const css = getComputedStyle(primary);
    return { title: document.title, radius: css.borderRadius, shadow: css.boxShadow, background: css.backgroundColor,
      activeBackground: getComputedStyle(document.querySelector('[aria-current="page"]')).backgroundColor,
      text: document.body.innerText, font: css.fontFamily };
  })()`);
  assert.equal(home.title, "Noxara Launcher");
  assert.equal(home.radius, "0px");
  assert.equal(home.shadow, "none");
  assert.equal(home.background, "rgb(242, 242, 242)");
  assert.equal(home.activeBackground, "rgb(242, 242, 242)");
  assert.match(home.text, /Noxara Launcher/);
  await capture("home");
  win.webContents.debugger.attach("1.3");
  console.log("Host reduced-motion preference:", await evaluate("matchMedia('(prefers-reduced-motion: reduce)').matches"));
  // Exercise both modes explicitly; the host may have Windows animations disabled.
  await win.webContents.debugger.sendCommand("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "no-preference" }] });
  await win.webContents.debugger.sendCommand("DOM.enable");
  await win.webContents.debugger.sendCommand("CSS.enable");
  const forcePlayState = async (states) => {
    const { root } = await win.webContents.debugger.sendCommand("DOM.getDocument");
    const { nodeId } = await win.webContents.debugger.sendCommand("DOM.querySelector", { nodeId: root.nodeId, selector: ".yz-play" });
    await win.webContents.debugger.sendCommand("CSS.forcePseudoState", { nodeId, forcedPseudoClasses: states });
    await delay(240);
    return evaluate("(() => {const button = document.querySelector('.yz-play'); const css = getComputedStyle(button); return {transform: css.transform, shadow: css.boxShadow, background: css.backgroundColor, iconTransform: getComputedStyle(button.querySelector('.lucide-play')).transform};})()");
  };
  const hover = await forcePlayState(["hover"]);
  assert.equal(hover.transform, "none");
  assert.equal(hover.shadow, "none");
  assert.equal(hover.background, "rgb(255, 255, 255)");
  assert.equal(hover.iconTransform, "matrix(1.1, 0, 0, 1.1, 0, 0)");
  const pressed = await forcePlayState(["hover", "active"]);
  assert.equal(pressed.transform, "none");
  assert.equal(pressed.shadow, "none");
  assert.equal(pressed.background, "rgb(230, 230, 230)");
  await forcePlayState([]);

  for (const name of ["/instances", "/instances/survival", "/mods", "/modpacks", "/resourcepacks", "/shaders", "/servers", "/accounts", "/java", "/downloads", "/storage", "/settings", "/skins"]) {
    await route(name);
    assert.ok(await evaluate("Boolean(document.querySelector('main h1'))"), `${name} rendered`);
    assert.equal(await evaluate("document.documentElement.scrollWidth > innerWidth"), false, `${name} has no viewport overflow`);
    assert.equal(await evaluate("Array.from(document.querySelectorAll('*')).some(el => getComputedStyle(el).boxShadow !== 'none')"), false, `${name} has no shadows`);
  }
  await route("/settings");
  const disabled = await evaluate(`(() => { const el = document.querySelector('button:disabled'); const css = getComputedStyle(el); return { opacity: css.opacity, shadow: css.boxShadow, cursor: css.cursor }; })()`);
  assert.equal(disabled.opacity, "0.4");
  assert.equal(disabled.cursor, "not-allowed");
  assert.equal(disabled.shadow, "none");
  assert.equal(await evaluate("document.querySelector('[aria-label=\"Hide server address in Discord status\"]').value"), "domain");
  await capture("settings");

  await route("/instances");
  await evaluate("document.querySelector('main button').click()");
  await delay(200);
  assert.equal(await evaluate("Boolean(document.querySelector('dialog:modal'))"), true);
  assert.equal(await evaluate("document.querySelector('dialog').contains(document.activeElement)"), true);
  // Real keyboard input verifies focus containment and Escape dismissal.
  for (let i = 0; i < 8; i++) {
    win.webContents.sendInputEvent({ type: "keyDown", keyCode: "Tab" });
    win.webContents.sendInputEvent({ type: "keyUp", keyCode: "Tab" });
    await delay(20);
    assert.equal(await evaluate("document.querySelector('dialog').contains(document.activeElement) || document.activeElement === document.body"), true);
  }
  await capture("create-instance");
  win.webContents.sendInputEvent({ type: "keyDown", keyCode: "Escape" });
  win.webContents.sendInputEvent({ type: "keyUp", keyCode: "Escape" });
  await delay(100);
  assert.equal(await evaluate("Boolean(document.querySelector('dialog'))"), false);

  await win.webContents.debugger.sendCommand("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  assert.equal(await evaluate("getComputedStyle(document.querySelector('.yz-route')).animationName"), "none");
  await route("/");
  const reduced = await forcePlayState(["hover"]);
  assert.equal(reduced.transform, "none");
  assert.equal(reduced.iconTransform, "none");
  await forcePlayState([]);
  win.webContents.sendInputEvent({ type: "keyDown", keyCode: "Tab" });
  win.webContents.sendInputEvent({ type: "keyUp", keyCode: "Tab" });
  await delay(50);
  await evaluate("document.querySelector('.yz-play').focus()");
  assert.equal(await evaluate("getComputedStyle(document.querySelector('.yz-play')).outlineWidth"), "2px");
  win.setSize(960, 600);
  await delay(200);
  await capture("home-minimum-size");
  assert.equal(await evaluate("document.documentElement.scrollWidth > innerWidth"), false);
  assert.deepEqual(errors, []);
  console.log("UI checks passed: all 14 routes, zero shadows, flat controls, icon hover, privacy setting, square corners, disabled/focus states, modal keyboard access, reduced motion and minimum window size.");
  console.log(`Screenshots: ${output}`);
  win.destroy();
  app.quit();
}).catch((error) => { console.error(error); app.exit(1); });
app.on("will-quit", () => { try { fs.rmSync(temporary, { recursive: true, force: true }); } catch { /* Chromium can hold cache files until process exit. */ } });
