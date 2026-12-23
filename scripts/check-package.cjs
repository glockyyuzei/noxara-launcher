// electron-builder runs this after packing and before making the installer. It stops the
// build when something private got in, or when the core doesn't match its hash.
const path = require("node:path");
const fs = require("node:fs");
const { createHash } = require("node:crypto");
const asar = require("@electron/asar");

const MAX_ASAR_BYTES = 120 * 1024 * 1024;

module.exports = async function checkPackage(context) {
  const resources = context.packager.getResourcesDir(context.appOutDir);
  const file = path.join(resources, "app.asar");
  const problems = [];

  const own = asar.listPackage(file).map((f) => f.replace(/\\/g, "/")).filter((f) => !f.startsWith("/node_modules/"));
  for (const f of own) {
    if (/(^|\/)\.env/.test(f) || /\.(pem|key|pfx|p12|db|log)$/i.test(f) || /\.test\.js$/.test(f)) problems.push(`${f} must not be shipped`);
    if (!/^\/(dist|assets|database|node_modules|package\.json)(\/|$)/.test(f)) problems.push(`${f} is not part of the app`);
  }
  const size = fs.statSync(file).size;
  if (size > MAX_ASAR_BYTES) problems.push(`app.asar is ${Math.round(size / 1048576)} MB, so something extra was packed`);

  const name = context.electronPlatformName === "win32" ? "noxara-core.exe" : "noxara-core";
  const core = path.join(resources, "noxara-core", name);
  if (!fs.existsSync(core)) {
    problems.push(`${name} is missing. Run npm run build:rust.`);
  } else {
    let hashes = {};
    try {
      hashes = JSON.parse(asar.extractFile(file, path.join("dist", "main", "core-hash.json")).toString("utf8"));
    } catch {
      // reported below
    }
    const actual = createHash("sha256").update(fs.readFileSync(core)).digest("hex");
    if (hashes[name] !== actual) problems.push("The core hash is missing or old. Run npm run build:hash after building the core.");
  }

  if (problems.length) throw new Error(`Package check failed:\n- ${problems.slice(0, 15).join("\n- ")}`);
  console.log(`  • package check passed  files=${own.length} size=${(size / 1048576).toFixed(1)}MB`);
};
