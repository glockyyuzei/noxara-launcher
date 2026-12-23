/** The game and its mods inherit this, so keys and tokens are left out. */
export function childEnv(env: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const out: NodeJS.ProcessEnv = {};
  for (const [name, value] of Object.entries(env)) {
    if (/TOKEN|SECRET|PASSWORD|PASSWD|API_?KEY|PRIVATE_?KEY|CREDENTIAL|^CSC_|^NODE_OPTIONS$|^ELECTRON_|CLIENT_ID/i.test(name)) continue;
    out[name] = value;
  }
  return out;
}
