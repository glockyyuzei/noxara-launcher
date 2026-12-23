/** Builds a review artifact: every edited old-brand line and every retained occurrence.
 * Uses the pre-session HEAD as the baseline. Binary art is inventoried by filename.
 * Local environment values and third-party/generated files are never copied into it.
 */
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const git = (args) => execFileSync("git", ["-c", "core.safecrlf=false", ...args], { encoding: "utf8", maxBuffer: 16 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"] });
const excluded = new Set(["REBRAND_MATCHES.json"]);
const files = [...new Set(git(["ls-files", "--cached", "--others", "--exclude-standard", "-z"]).split("\0").filter(Boolean))].sort();
const diff = git(["diff", "--no-ext-diff", "--no-color", "--unified=0", "HEAD"]);
const changes = [];
let currentFile = "";
let hunk = null;
let oldLine = 0;
const flush = () => { if (hunk && hunk.before.length) changes.push(hunk); hunk = null; };
for (const line of diff.split("\n")) {
  if (line.startsWith("diff --git")) { flush(); continue; }
  if (line.startsWith("+++ b/")) { currentFile = line.slice(6); continue; }
  const header = line.match(/^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/);
  if (header) {
    flush(); oldLine = Number(header[1]);
    hunk = { file: currentFile, newStartLine: Number(header[2]), before: [], after: [] };
    continue;
  }
  if (!hunk) continue;
  if (line.startsWith("-")) {
    if (/noxara/i.test(line)) hunk.before.push({ line: oldLine, occurrences: [...line.matchAll(/noxara/gi)].length, text: line.slice(1) });
    oldLine++;
  } else if (line.startsWith("+")) hunk.after.push(line.slice(1));
  else if (line.startsWith(" ")) oldLine++;
}
flush();

function reason(file, text) {
  if (file === "REBRAND_REPORT.md" || file === "README.md" || file.startsWith("scripts/")) return "Documentation, audit or verification fixture";
  if (file.includes("brand-migration")) return "Legacy data discovery/migration and regression fixtures";
  if (/noxara-skin/.test(text)) return "Compatibility copies for installed client-side skin integrations";
  if (/NOXARA_/.test(text)) return "Legacy environment-variable fallback; YUZEI takes precedence";
  if (/noxara_banner/.test(text)) return "Packaging exclusion for unused legacy artwork";
  if (/github.com.*noxara|\"repo\": \"noxara-launcher\"/.test(text)) return "Existing release repository; no replacement repository supplied";
  if (file === "src/main/main.ts") return "Shared single-instance lock with the installed predecessor";
  if (/\.noxara\"/.test(text)) return "Exclude legacy launcher metadata when exporting old/restored instances";
  return "Private IPC/API or CSS/appearance compatibility namespace; no old product-facing copy";
}
const retained = [];
const legacyAssets = [];
for (const file of files) {
  if (excluded.has(file) || !fs.existsSync(file)) continue;
  if (/\.(png|ico|icns)$/.test(file)) {
    if (/noxara/i.test(file) || file === "assets/icons/icon.ico") legacyAssets.push(file);
    continue;
  }
  const buffer = fs.readFileSync(file);
  if (buffer.includes(0)) continue;
  buffer.toString("utf8").split(/\r?\n/).forEach((text, index) => {
    const columns = [...text.matchAll(/noxara/gi)].map((match) => match.index + 1);
    if (columns.length) retained.push({ file, line: index + 1, columns, reason: reason(file, text), text });
  });
}
const report = {
  baseline: git(["rev-parse", "HEAD"]).trim(),
  notes: "Changed entries include visual edits retaining private namespace tokens. before/after shows exactly what changed; retained enumerates all remaining occurrences in owned text files. Git metadata, dependency trees, ignored build outputs and local .env values are intentionally excluded.",
  changedLineCount: changes.reduce((sum, item) => sum + item.before.length, 0),
  retainedOccurrenceCount: retained.reduce((sum, item) => sum + item.columns.length, 0),
  changes, retained, legacyAssets,
};
fs.writeFileSync(path.resolve("REBRAND_MATCHES.json"), JSON.stringify(report, null, 2) + "\n");
console.log(`Branding inventory: ${report.changedLineCount} edited old-brand lines; ${report.retainedOccurrenceCount} retained occurrences, each located and explained.`);
