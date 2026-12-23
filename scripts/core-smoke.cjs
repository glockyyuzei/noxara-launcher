// Real native protocol smoke test. Does not inspect profiles or install/launch games.
const { spawn } = require("node:child_process");
const path = require("node:path");
const readline = require("node:readline");
const executable = path.resolve("native/rust/target/release", process.platform === "win32" ? "noxara-core.exe" : "noxara-core");
const child = spawn(executable, [], { stdio: ["pipe", "pipe", "pipe"], windowsHide: true });
const send = (id, method) => child.stdin.write(JSON.stringify({ id, method, params: {} }) + "\n");
setImmediate(() => { send("running", "launch.running"); send("invalid", "smoke.unknownMethod"); });
const replies = new Map();
const timer = setTimeout(() => { child.kill(); console.error("Native RPC smoke timed out"); process.exitCode = 1; }, 10000);
child.on("error", (error) => { clearTimeout(timer); console.error(error.message); process.exitCode = 1; });
child.stderr.resume();
readline.createInterface({ input: child.stdout }).on("line", (line) => {
  try {
    const value = JSON.parse(line);
    if (value.id) replies.set(value.id, value);
    if (replies.size !== 2) return;
    const running = replies.get("running");
    const invalid = replies.get("invalid");
    if (!running?.ok || !Array.isArray(running.result?.running) || running.result.running.length ||
        invalid?.ok !== false || !invalid.error?.message) throw new Error("Unexpected native protocol reply");
    clearTimeout(timer);
    console.log("PASS: real Rust process answered launch.running and a structured unknown-method error.");
    child.stdin.end();
  } catch (error) {
    clearTimeout(timer); child.kill(); console.error(error.message); process.exitCode = 1;
  }
});
