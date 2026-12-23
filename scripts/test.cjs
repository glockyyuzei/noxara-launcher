// The app runs in Electron, so the tests do too.
const { spawnSync } = require("node:child_process");
const path = require("node:path");
const result = spawnSync(require("electron"), [path.resolve("node_modules/vitest/vitest.mjs"), "run", ...process.argv.slice(2)], {
  stdio: "inherit",
  env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" },
});
if (result.error) throw result.error;
process.exit(result.status ?? 1);
