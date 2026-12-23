// Advisory evidence only; this command does not install or modify dependencies.
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
function audit(extra = []) {
  const npmCli = process.env.npm_execpath || path.join(path.dirname(process.execPath), "node_modules/npm/bin/npm-cli.js");
  const windows = process.platform === "win32";
  const result = spawnSync(windows ? process.execPath : "npm", [...(windows ? [npmCli] : []), "audit", "--json", ...extra], {
    encoding: "utf8", maxBuffer: 16 * 1024 * 1024,
  });
  if (result.error) throw result.error;
  const report = JSON.parse(result.stdout);
  if (!report.metadata) throw new Error("npm audit did not return an advisory report");
  return report;
}
const all = audit();
const production = audit(["--omit=dev"]);
const lock = JSON.parse(fs.readFileSync("package-lock.json", "utf8"));
const packages = Object.values(all.vulnerabilities).map((item) => ({
  name: item.name, severity: item.severity, direct: item.isDirect,
  installed: item.nodes.map((node) => ({ path: node, version: lock.packages[node]?.version ?? "unknown" })),
  fixAvailable: item.fixAvailable,
}));
fs.writeFileSync("AUDIT_DEPENDENCIES.json", JSON.stringify({ all, production, packages }, null, 2) + "\n");
console.log(JSON.stringify({ all: all.metadata.vulnerabilities, production: production.metadata.vulnerabilities, packages }, null, 2));
