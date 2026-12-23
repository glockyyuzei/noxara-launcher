// Writes the core's hash into dist/main, which gets packed into app.asar.
// Runs after build:rust. If you sign noxara-core.exe, sign it before this step,
// because signing changes the file.
const fs = require("node:fs");
const path = require("node:path");
const { createHash } = require("node:crypto");

const release = path.resolve(__dirname, "../native/rust/target/release");
const hashes = {};
for (const name of ["noxara-core.exe", "noxara-core"]) {
  const file = path.join(release, name);
  if (fs.existsSync(file)) hashes[name] = createHash("sha256").update(fs.readFileSync(file)).digest("hex");
}
if (!Object.keys(hashes).length) {
  console.error("noxara-core was not built. Run npm run build:rust first.");
  process.exit(1);
}
fs.writeFileSync(path.resolve(__dirname, "../dist/main/core-hash.json"), JSON.stringify(hashes, null, 2) + "\n");
console.log("core hash written");
