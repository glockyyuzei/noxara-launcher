// Builds Noxara Client. Usage: node client/build.mjs [folder with "versions" and "libraries"]
//
// Minecraft 26.3 is not obfuscated, so plain javac is enough: it compiles against the files the
// launcher already downloaded. Start a Fabric 26.3 instance once before the first build. Needs JDK 25.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url)), root = path.dirname(here);
const game = "26.3", fabric = "0.20.1";
const version = JSON.parse(fs.readFileSync(path.join(here, "src/main/resources/fabric.mod.json"), "utf8")).version;
const data = process.argv[2] ?? path.join(process.env.APPDATA ?? path.join(os.homedir(), ".config"), "Noxara Launcher");
const fail = (text) => { console.error(text); process.exit(1); };

const exe = (name) => (process.env.JAVA_HOME ? path.join(process.env.JAVA_HOME, "bin", name) : name);
const quiet = { ...process.env, JAVA_TOOL_OPTIONS: "", _JAVA_OPTIONS: "" };
let java = "";
try { java = execFileSync(exe("javac"), ["-version"], { env: quiet }).toString(); } catch { /* handled below */ }
if (!/javac (2[5-9]|[3-9]\d)/.test(java)) fail(`JDK 25 or newer is needed${java ? `, found ${java.trim()}` : ""}. Install it and set JAVA_HOME to its folder.`);

const walk = (dir, end) => (fs.existsSync(dir) ? fs.readdirSync(dir, { recursive: true }).filter((f) => f.endsWith(end)).map((f) => path.join(dir, f)) : []);
const minecraft = [`${game}/${game}.jar`, `fabric-loader-${fabric}-${game}/fabric-loader-${fabric}-${game}.jar`].map((f) => path.join(data, "versions", f)).find((f) => fs.existsSync(f));
if (!minecraft) fail(`Minecraft ${game} is not in ${data}. Start a Fabric ${game} instance in the launcher once.`);
// The libraries folder holds files of several versions. Only the newest of each is used.
const number = (f) => path.basename(path.dirname(f)).split(/[.+-]/).map((n) => parseInt(n, 10) || 0);
const newest = new Map();
for (const f of walk(path.join(data, "libraries"), ".jar")) {
  if (/natives|forge|spongepowered/.test(f)) continue;
  const key = path.dirname(path.dirname(f)), had = newest.get(key);
  const a = number(f), b = had ? number(had) : []; let newer = !had;
  for (let i = 0; had && i < Math.max(a.length, b.length); i += 1) if ((a[i] ?? 0) !== (b[i] ?? 0)) { newer = (a[i] ?? 0) > (b[i] ?? 0); break; }
  if (newer) newest.set(key, f);
}

const out = path.join(here, "out"), classes = path.join(out, "classes");
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(classes, { recursive: true });
const args = path.join(out, "args.txt"), quote = (f) => `"${f.replaceAll("\\", "/")}"`;
fs.writeFileSync(args, ["--release 25", "-proc:none", "-nowarn", "-encoding UTF-8", `-d ${quote(classes)}`, `-cp ${quote([minecraft, ...newest.values()].join(path.delimiter))}`, ...walk(path.join(here, "src/main/java"), ".java").sort().map(quote)].join("\n"));
try { execFileSync(exe("javac"), [`@${args}`], { stdio: "inherit", env: quiet }); } catch { fail("The client did not compile, see above."); }
fs.cpSync(path.join(here, "src/main/resources"), classes, { recursive: true });

// A fixed date, so the same source always gives the same file and the same hash.
const file = `noxara-${game}.jar`, target = path.join(root, "assets/client", file);
fs.mkdirSync(path.dirname(target), { recursive: true });
execFileSync(exe("jar"), ["--create", `--file=${target}`, "--date=2026-01-01T00:00:00Z", "-C", classes, "."], { env: quiet });
const sha256 = createHash("sha256").update(fs.readFileSync(target)).digest("hex");
fs.writeFileSync(path.join(root, "src/shared/constants/client-build.json"), `${JSON.stringify({ [game]: { version, file, sha256, fabric } }, null, 2)}\n`);
console.log(`Noxara Client ${version} for Minecraft ${game}: ${Math.round(fs.statSync(target).size / 1024)} KB, ${sha256.slice(0, 12)}`);
