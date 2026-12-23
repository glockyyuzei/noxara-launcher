# Noxara Launcher

A minimalist, monochrome Minecraft launcher by **Glocky Yuzei**. Electron + React + TypeScript +
Tailwind renderer, talking over a secure typed IPC bridge to a privileged Electron main
process, which drives a Rust native core (`noxara-core`) for all Minecraft-specific work
(version resolution, Java detection/installation, downloading, and launching).

Licensed under the MIT License — see [LICENSE](LICENSE).

Current code-quality/security findings and outstanding approvals: [AUDIT_CURRENT.md](AUDIT_CURRENT.md).

## Overview

Noxara is a full-featured Minecraft launcher built around real, working flows — there are no
mockups or fake "coming soon" placeholders. It manages instances, mods, modpacks, resource
packs, shaders, servers, and Microsoft accounts, installs its own Java runtime, diagnoses
crashes, and even shows what you're playing on your Discord profile.

Three processes cooperate:

1. **Renderer** (React, sandboxed) — the UI, speaking only through `window.noxara`
2. **Main** (Electron, privileged) — IPC handlers, settings, auth, filesystem, Discord presence
3. **`noxara-core`** (Rust) — Mojang metadata, Java detection/install, downloads, and JVM
   spawning, spoken over line-delimited JSON-RPC on stdio

## Features

### Instances

- Create instances for **Vanilla, Fabric, Forge, NeoForge, and Quilt** with isolated
  directories (mods, configs, saves, screenshots live per-instance); all loader builds
  come from the live registries (with a Retry on version-load failures)
- Live Mojang version manifest (cached, no hardcoded version lists) with snapshot toggle
- Real launch pipeline: downloads client jar + libraries + assets with **sha1
  verification**, resolves a compatible Java runtime, builds JVM args, spawns Java
  directly (no shell), streams live console output, and detects crashes by exit code
- **Crash diagnosis**: when the game exits unexpectedly, the launcher analyzes the log
  tail (OOM, missing deps, duplicate mods, JVM init failure, …) and shows an actionable
  banner with View log / Copy error / Restart / Repair
- **Instance Health check & one-click Repair** (client files, Java runtime, mods, deps)
- Duplicate, export as a modpack, open folder, favorite, delete
- **Per-instance console**: colored, live output with stderr/error highlighting, search,
  timestamps, Copy / Clear / Follow controls — launch failures are logged right into it
- Every instance shows its real lifecycle state (Launching → Running → Stopping →
  Crashed) everywhere it appears

### Launch experience

- **Industrial monochrome interface**: square panels, flat bordered controls,
  segmented progress bars, and a prominent Play button. Route/modal transitions respect
  reduced-motion preferences. All design tokens live in `src/renderer/styles/theme.css`.
- Launch in singleplayer or straight onto a server from the server list
- Noxara Client for Minecraft 26.3: pick it next to the Launch button. See `client/README.md`

### Content

- **Mods**: search & install from Modrinth with version/dependency resolution, update
  checks, and uninstall
- **Modpacks**: import/export Modrinth `.mrpack` archives; downloading a pack from the
  Modrinth tab installs it as its own instance
- **Resource Packs** and **Shaders**: browse, install, enable/disable per instance
- Per-mod dependency resolution (required/optional/incompatible)

### Accounts

- **Noxara account**: connect the account from the Noxara website with a code. Astrals and cosmetics
  are the same in both, and opening the launcher collects the Astrals of the day
- While developing, the launcher uses the website at `http://localhost:3000`. Set `NOXARA_SITE_URL`
  in `.env` to use another address. The installed app always uses the real website
- **Microsoft**: full OAuth 2.0 **device-code** flow → Xbox Live → XSTS → Minecraft
  Services, with refresh-token rotation persisted in the OS credential store. No
  password ever touches the app
- **Offline** profiles with vanilla-compatible offline UUID derivation
- Account avatars embedded from the real skin; profile refresh

### Skins

- Local skin library (64×64 and legacy 64×32 PNG uploads, classic/slim model detection,
  rename/delete)
- **3D skin viewer** on every account: drag to rotate, scroll to zoom, classic/slim body
  swap, idle/walk animation, second-layer (hat/jacket/sleeves) rendering and legacy
  64×32 support
- **Apply to Mojang** — uploads the skin to your real Mojang profile so it shows in
  vanilla Minecraft and any other launcher, not just Noxara
- Offline accounts carry their selected skin into the instance on every launch

### Java

- Automatic detection across PATH, common install locations, and managed directories
- **Automatic Java installation**: if no compatible Java exists, Noxara downloads
  Mojang's own bundled official runtime (sha1-verified) on first launch — no manual
  setup required. The Java manager also offers one-click installs of Java 8/17/21
- Custom per-instance or default Java path, verified by probing the binary

### Multiplayer

- Server list with icons, favorites, per-instance scoping, and live Minecraft
  Server List Ping (latency, version, player count, MOTD, favicon)

### General

- Global **Downloads/Activity manager**: real progress, cancel/retry, clearable history —
  launches, loader installs, repairs, and Java runtime downloads are also cancellable
- First-class settings: game directory, memory per instance, window size, close-on-
  launch behavior, concurrent download limit, download retries + per-request timeout,
  **start on boot, minimize to tray, close-with-running-instances confirmation**,
  **UI scale / compact mode / animations**, **Discord Rich Presence**, debug logging,
  open-data-directory
- **Global search (Ctrl+K)**: jump to pages, instances, accounts, and servers
- SQLite persistence with a real migration runner

## Supported Minecraft Versions

All official **release** and **snapshot** versions from the live Mojang version manifest.
There is no hardcoded version list — the launcher reads the manifest on demand and caches
it, so new Minecraft versions are supported automatically once Mojang publishes them.

## Mod Loaders

| Loader   | Supported | Install source        |
| -------- | --------- | --------------------- |
| Vanilla  | ✓         | Mojang manifest       |
| Fabric   | ✓         | Fabric meta           |
| Forge    | ✓         | Forge maven           |
| NeoForge | ✓         | NeoForge maven        |
| Quilt    | ✓         | Quilt meta            |

Loader builds are fetched from the live registries, with a Retry action on version-load
failures. Mods, modpacks, resource packs, and shaders come from the Modrinth API.

## Discord Rich Presence

When Discord is running, Noxara can show what you're doing on your profile:

- **Idle in the launcher** → "Managing Minecraft instances · Minecraft Launcher"
- **Launching a game** → "Launching Minecraft · <instance name>"
- **In a singleplayer world** → "Playing Minecraft · Singleplayer" (with a session timer
  that starts when the JVM actually comes up)
- **Joined a server from the server list** → "Playing Minecraft · Playing on
  <server address>"

Configure it in **Settings → Privacy** (domain-only by default). Raw IP addresses,
localhost and malformed addresses always become “Playing multiplayer.” Choose **Hide
completely** to omit domains too, or **Disable Discord presence** to disconnect. No join
secrets, party data, buttons or arbitrary metadata are sent. It's best-effort and silent —
if Discord isn't running or the connection drops, Noxara just keeps going. When several
instances run at once, the most recently started one is shown.

The launcher ships with a Discord application ID baked in, so Rich Presence works out of
the box in packaged builds (no `.env` needed). Forks can point the app at their own
Discord application by setting the `NOXARA_DISCORD_APP_ID` environment variable (see
[Setup](#setup)). The large image uses a Discord asset named `noxara_logo`, which must be
uploaded for the application under **Rich Presence → Art Assets**.

## Requirements

- **Node.js 22.12 or newer**
- Rust 1.89 or newer (`rustup update`) for `noxara-core`
- **Windows**: Visual Studio 2022 Build Tools with **"Desktop development with C++"**. Rust needs
  its linker. `npm install` itself no longer compiles anything.
- **Linux**: `libgtk-3-dev`, `libnss3-dev`, `build-essential`
- **macOS**: Xcode Command Line Tools (`xcode-select --install`)

> Microsoft sign-in requires a registered Azure AD "public client"
> application set via `NOXARA_MSA_CLIENT_ID` or the existing public-client constant — without it, Microsoft sign-in is disabled
> with a clear message (offline profiles still work). There is no way to fake this
> credential.

Packages may not run their own install scripts (see `.npmrc`). `better-sqlite3` ships with its
binary, and `scripts/native-deps.cjs` downloads `keytar`'s and checks its hash before dev, build
and test.

## Setup

Copy `.env.example` to `.env` and fill in the values you need:

```bash
cp .env.example .env
```

Then:

```bash
npm install
npm run build:rust      # builds native/rust/target/release/noxara-core
```

Environment variables:

| Variable                  | Purpose                                             |
| ------------------------- | --------------------------------------------------- |
| `NOXARA_MSA_CLIENT_ID`     | Azure AD application ID enabling Microsoft sign-in  |
| `NOXARA_DISCORD_APP_ID`    | Discord application ID enabling Rich Presence       |
| `NOXARA_LOG=debug`         | Optional; writes debug lines to the main log        |

`.env` is gitignored — never commit real credentials.

## Run in development

```bash
npm run dev
```

This runs the Vite dev server for the renderer and `tsc --watch` + Electron for the main
process concurrently. `noxara-core` is spawned automatically by the main process from
`native/rust/target/release/noxara-core` — make sure you've run `npm run build:rust` first
(there's no dev-mode `cargo watch` wiring yet; rebuild the Rust binary manually after
changes to `native/rust/src/**`).

## Build a distributable

```bash
npm run build            # renderer + main + rust, in that order
npm run package:win      # or package:mac / package:linux
```

Installers land in `dist/`. `scripts/check-package.cjs` stops the build when something private
(like `.env`) got packed or when the core doesn't match its hash.

`noxara-core.exe` is checked by its hash when the launcher starts. If you ever sign it, sign it
before `npm run build:hash`, because signing changes the file.

## Security

- Downloads only come from the servers in `src/main/security/hosts.ts` and
  `native/rust/src/net.rs`. A new mod source has to be added there first.
- Mods and packs need a matching checksum before they are kept.
- Paths, ids and versions from the window are checked in `src/main/security/input.ts`.
- Refused things are written to `logs/security.log` and shown in Settings > Security. Nothing is
  sent anywhere.
- "Count me as online" sends a random number to the Noxara website once a minute. It changes with every
  start and says nothing about the player. The switch is in Settings, under Privacy.
- The `.env` values only work in development, not in the installed app.

## Tests

```bash
npm run typecheck        # TypeScript strict, both processes
npm test                 # Vitest under Electron's Node ABI (includes real SQLite migration tests)
cargo test --manifest-path native/rust/Cargo.toml
```

## Project structure

```
src/main/                 Electron main process (privileged): IPC handlers, services, auth,
                          filesystem, Discord Rich Presence (services/discord-rpc.ts,
                          services/presence.ts)
src/renderer/             React UI (sandboxed, no Node access — talks only through window.noxara)
                          — includes the shared theme and global activity overlay
src/shared/               Types shared between main and renderer (the IPC contract)
native/rust/              noxara-core: Mojang metadata, Java detection + runtime install,
                          downloads, launch, spoken over line-delimited JSON-RPC on stdio
                          (see native/rust/src/protocol.rs)
database/migrations/      Versioned SQL migrations, applied automatically on startup
```

## Architecture

```
┌──────────────┐   window.noxara (typed IPC)   ┌────────────────────┐
│  Renderer    │ ─────────────────────────────▶ │  Electron main     │
│  React UI    │ ◀───────────────────────────── │  (privileged)      │
└──────────────┘                                └────────┬───────────┘
                                                         │ JSON-RPC over stdio
                                                         ▼
                                              ┌────────────────────┐
                                              │ noxara-core (Rust) │
                                              │  downloads/launch  │
                                              └────────────────────┘
```

- The renderer is sandboxed (`contextIsolation: true`, `nodeIntegration: false`) and can
  only reach main-process functionality through the narrow API in `src/main/preload.ts`.
- The **single source of truth** for a running game is the real lifecycle: the renderer's
  launch store and activity overlay are driven by core events
  (`game.started`, `game.output`, `game.exit`).

## Upgrading from the previous brand

Close the old launcher before starting Noxara. On first startup Noxara moves the legacy
profile back into the OS application-data directory's `Noxara Launcher` folder and renames
the database to `noxara.db`. It migrates the managed Java and metadata-cache directories,
updates absolute database paths, and transfers Microsoft credentials through the OS
credential store. Custom game directories and user-assigned instance names are preserved.

An immutable `.noxara-return-migration.json` journal in the application-data directory
allows interrupted moves to resume. A `.complete` companion marks successful completion.
The database snapshot `noxara.pre-return.db` is retained in the new profile for recovery.
Conflicting profiles are never merged or overwritten automatically. Atomic moves are
verified before completion; the old profile folder is retained. Existing Noxara
credentials take priority, and conflicting legacy credentials are preserved.

The private `window.noxara` IPC bridge and `noxara-*` CSS namespace remain compatibility
identifiers. `NOXARA_*` environment overrides take precedence over the previous build's
compatibility aliases. The existing GitHub release repository remains the publishing target.

## Security notes

- The renderer runs with `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`.
  It can only reach main-process functionality through the narrow API in `src/main/preload.ts`.
- Microsoft refresh tokens are stored in the OS credential store via `keytar`, never in SQLite,
  never logged. Access tokens are redacted from any game console output before it's ever
  written to an event or file (see `redact()` in `native/rust/src/launch.rs`).
- The JVM is spawned directly (`Command::new` in Rust / no `child_process` shell mode in Node)
  — arguments are passed as an array, never interpolated into a shell string.
- Every file write, extraction, and deletion derived from user/network input is constrained
  with `assertWithin` / `enclosed_name()` to block path traversal.

## Contributing

Found a bug or want a feature? Open an issue or a pull request. Please keep changes
focused, add tests where reasonable, and make sure `npm run typecheck`, `npm test`, and
`cargo test` pass before submitting.

## License

MIT — see [LICENSE](LICENSE).

## Author

**Glocky Yuzei**
