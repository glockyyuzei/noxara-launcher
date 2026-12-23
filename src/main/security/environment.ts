/**
 * Imported first in main.ts, before anything reads process.env.
 * .env is for development only. In the installed app a .env file in the folder it was
 * started from must not be able to change the sign-in app id or the website.
 */
import { app } from "electron";

if (app.isPackaged) {
  for (const name of ["NOXARA_MSA_CLIENT_ID", "YUZEI_MSA_CLIENT_ID", "NOXARA_DISCORD_APP_ID", "YUZEI_DISCORD_APP_ID", "NOXARA_SITE_URL"]) {
    delete process.env[name];
  }
  // These let another program take control of the window. Nobody needs them in the
  // installed app, so a shortcut that adds one doesn't start it.
  if (["remote-debugging-port", "remote-debugging-pipe", "remote-allow-origins"].some((s) => app.commandLine.hasSwitch(s))) {
    app.exit(1);
    process.exit(1);
  }
} else {
  (require("dotenv") as typeof import("dotenv")).config({ quiet: true });
}
