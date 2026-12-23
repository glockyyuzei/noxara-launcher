// Gets keytar's ready-made file (it talks to Windows Credential Manager) and compares it
// with the hash below, because it is not part of the npm package itself.
// Runs before dev, build and test. Does nothing when the file is already there.
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { createHash } = require("node:crypto");

// keytar 7.9.0, github.com/atom/node-keytar releases
const HASHES = {
  "win32-x64": "90e35de89ab5e5f9290e4ff1bbadcf221a82b2aa0d9b922187dc980adff3c831",
  "linux-x64": "0700016bcd761cbe02d275f2046c7cc42f39f730a50d66e3d3307aa9d413373a",
  "darwin-x64": "62a94162e3108f55f287764ebcdec0c735988487b79f45da4172826f0decbc96",
  "darwin-arm64": "6c32c41c0e5a9e546616607b0383eada5bb646d0164324f20baab59d5b7963fa",
};

const dir = path.dirname(require.resolve("keytar/package.json"));
const file = path.join(dir, "build", "Release", "keytar.node");
const expected = HASHES[`${process.platform}-${process.arch}`];
const matches = () => fs.existsSync(file) && createHash("sha256").update(fs.readFileSync(file)).digest("hex") === expected;

if (!expected) {
  console.error(`No keytar file is known for ${process.platform}-${process.arch}.`);
  process.exit(1);
}
if (!matches()) {
  const tool = require.resolve("prebuild-install/bin.js", { paths: [dir] });
  spawnSync(process.execPath, [tool, "-r", "napi", "-t", "3"], { cwd: dir, stdio: "inherit" });
  if (!matches()) {
    fs.rmSync(file, { force: true });
    console.error("keytar could not be downloaded, or the file was not the expected one. Check your internet and try again.");
    process.exit(1);
  }
}
