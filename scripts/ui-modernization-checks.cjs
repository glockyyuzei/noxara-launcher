// Exercises the built renderer with synthetic IPC only. No launcher data is touched.
const fs = require("node:fs");
const path = require("node:path");

module.exports = async function checkModernization(win, output) {
  win.webContents.debugger.attach("1.3");
  await win.webContents.debugger.sendCommand("Emulation.setEmulatedMedia", {
    features: [{ name: "prefers-reduced-motion", value: "no-preference" }],
  });
  const evaluate = (code) => win.webContents.executeJavaScript(code);
  const wait = (ms = 350) => new Promise((resolve) => setTimeout(resolve, ms));
  const assert = (value, message) => { if (!value) throw new Error(message); };
  const screenshot = async (name) => {
    await evaluate(`new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))`);
    fs.writeFileSync(path.join(output, `${name}.png`), (await win.webContents.capturePage()).toPNG());
  };
  const palette = async () => {
    await evaluate(`document.querySelector(".yz-titlebar-search").focus(); window.dispatchEvent(new KeyboardEvent("keydown", { key: "k", ctrlKey: true, bubbles: true }));`);
    await wait();
  };
  const close = async () => {
    await evaluate(`document.querySelector("dialog[open]")?.dispatchEvent(new Event("cancel", { cancelable: true }));`);
    await wait();
  };
  const report = { routes: [], palette: {}, monochrome: true };
  await palette();
  assert(await evaluate(`!!document.querySelector('dialog[aria-label="Search launcher"]')`), "Ctrl+K must open command palette");
  assert(await evaluate(`document.activeElement?.getAttribute("role") === "combobox"`), "Palette must focus search");
  assert(await evaluate(`![...document.querySelectorAll('[role="option"]')].some(el => /servers/i.test(el.textContent))`), "Servers must not appear in palette");
  await screenshot("command-palette");
  const exiting = await evaluate(`(async () => {
    document.querySelector('[aria-label="Close search"]').click();
    await new Promise(resolve => setTimeout(resolve, 40));
    return { retained: !!document.querySelector('dialog[data-visible="false"]'), classes: document.documentElement.className,
      dialog: document.querySelector("dialog")?.outerHTML.slice(0, 250), reduced: matchMedia("(prefers-reduced-motion: reduce)").matches };
  })()`);
  assert(exiting.retained, "Closing dialog must remain mounted for exit: " + JSON.stringify(exiting));
  await wait();
  assert(await evaluate(`!document.querySelector("dialog[open]") && document.activeElement?.classList.contains("yz-titlebar-search")`), "Closing must restore search-button focus");
  report.palette.exitAndFocus = true;
  await palette();
  const reopened = await evaluate(`(async () => {
    document.querySelector('[aria-label="Close search"]').click();
    await new Promise(resolve => setTimeout(resolve, 40));
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "k", ctrlKey: true, bubbles: true }));
    await new Promise(resolve => setTimeout(resolve, 300));
    return document.querySelectorAll('dialog[open][data-visible="true"]').length === 1;
  })()`);
  assert(reopened, "Rapid reopen must cancel pending removal");
  await close();
  report.palette.rapidReopen = true;

  await palette();
  await evaluate(`[...document.querySelectorAll('[role="option"]')].find(el => el.textContent.includes("Create an instance")).click()`);
  await wait(500);
  assert(await evaluate(`!!document.querySelector('dialog[aria-label="Create instance"]') && !location.hash.includes("create=1")`), "Create command must open wizard and consume URL flag");
  await screenshot("create-instance");
  await close();
  report.palette.create = true;
  await palette();
  await evaluate(`[...document.querySelectorAll('[role="option"]')].find(el => el.textContent.includes("Launch Vanilla Survival")).click()`);
  await wait();
  assert(await evaluate(`document.body.innerText.includes("Preview fixture: game launch intentionally unavailable")`), "Launch command must call existing IPC and show its failure");
  report.palette.launchError = true;

  const routes = ["/", "/instances", "/instances/preview-0", "/modpacks", "/mods", "/resourcepacks", "/shaders", "/accounts", "/skins", "/java", "/downloads", "/storage", "/settings"];
  for (const width of [1586, 1000]) {
    win.setSize(width, width === 1586 ? 992 : 720);
    for (const route of routes) {
      await evaluate(`location.hash = ${JSON.stringify(`#${route}`)}`);
      await wait(550);
      const state = await evaluate(`(() => {
        const main = document.querySelector("main");
        const chroma = (value) => {
          const matches = String(value).match(/rgba?\\([^)]+\\)/g) ?? [];
          return matches.some((match) => {
            const values = match.match(/[\\d.]+/g)?.map(Number) ?? [];
            const [r, g, b, a = 1] = values;
            return values.length >= 3 && a > 0 && (r !== g || g !== b);
          });
        };
        const keys = ["color", "backgroundColor", "borderTopColor", "borderRightColor",
          "borderBottomColor", "borderLeftColor", "outlineColor", "fill", "stroke", "stopColor", "floodColor"];
        const colored = [...document.body.querySelectorAll("*")]
          .filter(el => !el.closest(".yz-color-original, .yz-content-logo"))
          .map(el => {
            const style = getComputedStyle(el);
            const hit = keys.find(key => chroma(style[key]));
            if (hit) return el.tagName + "." + el.className + " [" + hit + "=" + style[hit] + "]";
            if (chroma(style.backgroundImage)) return el.tagName + "." + el.className + " [backgroundImage]";
            if (chroma(style.boxShadow)) return el.tagName + "." + el.className + " [boxShadow]";
            return null;
          })
          .filter(Boolean);
        return {
          route: location.hash, title: main.querySelector("h1")?.textContent,
          overflow: main.scrollWidth > main.clientWidth || document.documentElement.scrollWidth > innerWidth,
          colored: colored.slice(0, 5),
          hasContent: main.innerText.trim().length > 0,
        };
      })()`);
      assert(state.hasContent, `Empty route: ${route}`);
      assert(!state.overflow, `Overflow at ${width}: ${route}`);
      assert(state.colored.length === 0, `Colored styles: ${route}: ${state.colored.join(", ")}`);
      report.routes.push({ ...state, width });
      await screenshot(`page-${route === "/" ? "home" : route.slice(1).replaceAll("/", "-")}-${width}`);
    }
  }
  // Appearance contract: dark theme + full motion by default, and light mode stays
  // achromatic. The fixture preload supplies the settings bridge.
  await evaluate(`location.hash = "#/"`);
  await wait(550);
  win.setSize(1586, 992);
  await wait(300);
  const appearance = await evaluate(`({
    theme: document.documentElement.dataset.theme,
    motion: document.documentElement.dataset.motion,
  })`);
  assert(appearance.theme === "dark", "Default theme must be dark: " + JSON.stringify(appearance));
  assert(appearance.motion === "full", "Default motion must be full: " + JSON.stringify(appearance));
  await evaluate(`(async () => {
    await window.noxara.setSettings({ uiTheme: "light" });
    window.dispatchEvent(new Event("noxara:settings-applied"));
    await new Promise(resolve => setTimeout(resolve, 180));
  })()`);
  const light = await evaluate(`(() => {
    const bg = getComputedStyle(document.body).backgroundColor.match(/[\\d.]+/g)?.map(Number) ?? [0, 0, 0];
    const chroma = (value) => {
      const matches = String(value).match(/rgba?\\([^)]+\\)/g) ?? [];
      return matches.some((match) => {
        const values = match.match(/[\\d.]+/g)?.map(Number) ?? [];
        const [r, g, b, a = 1] = values;
        return values.length >= 3 && a > 0 && (r !== g || g !== b);
      });
    };
    const keys = ["color", "backgroundColor", "borderTopColor", "borderRightColor",
      "borderBottomColor", "borderLeftColor", "outlineColor", "fill", "stroke", "stopColor", "floodColor"];
    const colored = [...document.body.querySelectorAll("*")]
      .filter(el => !el.closest(".yz-color-original, .yz-content-logo"))
      .filter(el => {
        const style = getComputedStyle(el);
        return keys.some(key => chroma(style[key])) || chroma(style.backgroundImage) || chroma(style.boxShadow);
      });
    const main = document.querySelector("main");
    return {
      theme: document.documentElement.dataset.theme,
      bg,
      colored: colored.slice(0, 5).map(el => el.tagName + "." + el.className),
      overflow: main.scrollWidth > main.clientWidth || document.documentElement.scrollWidth > innerWidth,
    };
  })()`);
  assert(light.theme === "light", "Light theme must set data-theme=light");
  assert(light.bg[0] > 200 && light.bg[0] === light.bg[1] && light.bg[1] === light.bg[2], "Light theme needs an achromatic light background: " + JSON.stringify(light.bg));
  assert(light.colored.length === 0, "Light theme must stay monochrome: " + light.colored.join(", "));
  assert(!light.overflow, "Light theme must not overflow");
  await screenshot("home-light");
  await evaluate(`(async () => {
    await window.noxara.setSettings({ uiTheme: "dark" });
    window.dispatchEvent(new Event("noxara:settings-applied"));
    await new Promise(resolve => setTimeout(resolve, 180));
  })()`);
  report.appearance = { defaultTheme: appearance.theme, defaultMotion: appearance.motion, lightTheme: true };

  await evaluate(`location.hash = "#/modpacks"`);
  await wait(550);
  assert(await evaluate(`[...document.querySelectorAll(".yz-content-open")].every(el => getComputedStyle(el).borderTopWidth === "0px") && document.querySelectorAll(".yz-content-open").length > 0`), "Content text groups must have no nested border");
  await evaluate(`document.querySelector(".yz-content-open").click()`);
  await wait();
  await screenshot("content-details");
  await close();

  await evaluate(`document.documentElement.classList.add("noxara-no-anim")`);
  await palette();
  await evaluate(`document.querySelector('[aria-label="Close search"]').click()`);
  await wait(40);
  assert(await evaluate(`!document.querySelector("dialog[open]")`), "Disabled motion must bypass exit delay");
  await evaluate(`document.documentElement.classList.remove("noxara-no-anim"); location.hash = "#/servers"`);
  await wait();
  assert(await evaluate(`location.hash === "#/"`), "Old Servers route must redirect safely");
  await evaluate(`document.querySelector('[aria-label="Collapse sidebar"]').click()`);
  await wait();
  await screenshot("sidebar-collapsed");
  const collapsed = await evaluate(`({ width: document.querySelector(".yz-sidebar").getBoundingClientRect().width, state: document.querySelector(".yz-sidebar").dataset.collapsed, dialogs: [...document.querySelectorAll("dialog")].map(el => el.outerHTML.slice(0, 200)), hash: location.hash })`);
  assert(collapsed.width < 80, "Sidebar must collapse: " + JSON.stringify(collapsed));
  await evaluate(`document.documentElement.style.fontSize = "20px"`);
  await wait();
  assert(await evaluate(`document.documentElement.scrollWidth <= innerWidth`), "125% scale must not overflow viewport");
  await screenshot("home-scaled");
  await evaluate(`document.documentElement.style.fontSize = "16px"`);
  await evaluate(`window.noxaraFixture.activity({
    id: "fixture-download", type: "mod", title: "Synthetic download", description: "Downloading",
    status: "downloading", progress: { progress: 0.56, currentBytes: 5600000, totalBytes: 10000000, speedBytesPerSec: 1250000 },
    cancellable: false, retryable: false, createdAt: Date.now(), updatedAt: Date.now()
  })`);
  await wait();
  assert(await evaluate(`!!document.querySelector('[aria-label="Synthetic download progress"][aria-valuenow="56"]') && document.body.innerText.includes("56%")`), "Home downloads must show actual percentage");
  await screenshot("home-active-download");
  await evaluate(`location.hash = "#/downloads"`);
  await wait();
  await screenshot("downloads-active");
  assert(await evaluate(`document.querySelector("main").innerText.includes("56%")`), "Downloads page must show known percentage");
  await evaluate(`window.noxaraFixture.activity({
    id: "fixture-download", type: "mod", title: "Synthetic download", description: "Preparing",
    status: "preparing", progress: {}, cancellable: false, retryable: false,
    createdAt: Date.now(), updatedAt: Date.now()
  })`);
  await wait();
  assert(await evaluate(`document.querySelector('main [role="progressbar"]')?.getAttribute("aria-valuenow") === null`), "Unknown progress must not invent a percentage");
  report.downloadProgress = true;
  // The default launcher motion policy is "full"; switch to "system" so this check
  // exercises the OS reduced-motion contract rather than the explicit override.
  await evaluate(`(async () => {
    await window.noxara.setSettings({ motionPreference: "system" });
    window.dispatchEvent(new Event("noxara:settings-applied"));
    await new Promise(resolve => setTimeout(resolve, 120));
  })()`);
  await win.webContents.debugger.sendCommand("Emulation.setEmulatedMedia", {
    features: [{ name: "prefers-reduced-motion", value: "reduce" }],
  });
  await palette();
  const reducedClosed = await evaluate(`(async () => {
    document.querySelector('[aria-label="Close search"]').click();
    await new Promise(resolve => setTimeout(resolve, 40));
    return !document.querySelector("dialog[open]");
  })()`);
  assert(reducedClosed, "System reduced motion must bypass exit delay");
  report.palette.reducedMotion = true;
  win.webContents.debugger.detach();
  return report;
};
