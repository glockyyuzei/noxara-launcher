// Redacted audit evidence only: never print or persist matching secret values.
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const git = (args) => execFileSync("git", args, { encoding: "utf8", maxBuffer: 32 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"] });
const pattern = "(-----BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY-----|gh[pousr]_[A-Za-z0-9]{30,}|AKIA[A-Z0-9]{16}|eyJ[A-Za-z0-9_-]{12,}\\.[A-Za-z0-9_-]{12,}\\.[A-Za-z0-9_-]{12,})";
const regex = new RegExp(pattern, "g");
const findings = [];
const files = new Set(git(["ls-files", "--cached", "--others", "--exclude-standard", "-z"]).split("\0").filter(Boolean));
function addTree(dir) {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) addTree(file);
    else if (entry.isFile() && /\.(js|json|html|map)$/.test(file)) files.add(file);
  }
}
addTree("dist/main"); addTree("dist/renderer");
for (const file of files) {
  if (file.startsWith("AUDIT_") || !fs.existsSync(file)) continue;
  const buffer = fs.readFileSync(file);
  if (buffer.includes(0)) continue;
  buffer.toString("utf8").split(/\r?\n/).forEach((line, index) => {
    regex.lastIndex = 0;
    if (regex.test(line)) findings.push({ file, line: index + 1, kind: "credential-signature", value: "[REDACTED]" });
    if (/\b(?:client_secret|refresh_token|access_token|api_key|password)\s*[:=]\s*["'][^"']{16,}["']/i.test(line)) {
      findings.push({ file, line: index + 1, kind: "credential-assignment candidate (manual review required)", value: "[REDACTED]" });
    }
  });
}
const commits = git(["rev-list", "--all"]).trim().split("\n").filter(Boolean);
const historyFindings = [];
for (const commit of commits) {
  let output = "";
  try { output = git(["grep", "-I", "-n", "-E", pattern, commit, "--", ".", ":!scripts/audit-secrets.cjs"]); }
  catch (error) { if (error.status !== 1) throw error; }
  for (const line of output.split("\n").filter(Boolean)) {
    const match = line.match(/^([a-f0-9]+):(.+?):(\d+):/);
    if (match) historyFindings.push({ commit: match[1], file: match[2], line: Number(match[3]), value: "[REDACTED]" });
  }
}
const report = { scannedFiles: files.size, scannedCommits: commits.length, findings, historyFindings,
  limitations: "Pattern-based supplement because gitleaks is unavailable. Does not prove absence of secrets, inspect encrypted/binary archives, dangling/unreachable Git objects or remote provider stores. Public OAuth and Discord IDs are not secrets. Local ignored .env is not bundled or copied into evidence." };
fs.writeFileSync("AUDIT_SECRETS.json", JSON.stringify(report, null, 2) + "\n");
console.log(JSON.stringify({ scannedFiles: files.size, scannedCommits: commits.length, workingCandidates: findings.length, historyCandidates: historyFindings.length }));
