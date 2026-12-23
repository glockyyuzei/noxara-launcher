# Noxara stability and redesign — verification report

## Scope and preservation
Work began on an extensively modified workspace. Those changes were preserved at
`.git/noxara-rollback-start` (tracked patch, copied modified/untracked files, HEAD and status).
No commits, publishing, credentials, real profile databases, saves or installations were modified by validation.
Changes listed here are session work, not the full pre-existing Git diff.

## Baseline
| Command | Result |
|---|---|
| `npm run typecheck` | Pass |
| `npm test` | 173 passed, 21 files |
| `cargo test --manifest-path native/rust/Cargo.toml` | 18 passed |
| `npm run lint` | 0 errors, 15 warnings |
| `npm run build` | Pass |

Baseline warnings: Vite CJS deprecation, 509.11 kB lazy Three.js chunk, Rust test unused-mut.
Isolated Electron fixture rendered at 1586×992 and 1000×720 with no console errors or viewport overflow.

## Core defects reproduced
- Offline launch argument generation emitted empty tokens. Rust now emits the non-authenticating `"0"` sentinel for supported offline identity; Microsoft sessions remain separate.
- NeoForge installer retrieval used the Forge Maven host.
- Maven coordinates lost explicit extensions such as `@txt`.
- Forge-derived installer tokens retained literal quotes and launch metadata lost inherited arguments; library replacement/cache revision corrected.
- Asset index was fetched on every launch and its digest was not checked. Verified local bytes are reused; corrupt indexes are repaired; mismatched downloads never replace the cache.
- Database initialization treated every failure as corruption and replaced metadata. Failures now preserve the database, include recovery context, and close handles.
- Java selection accepted arbitrary newer runtimes; automatic selection now uses the required major. Explicit paths receive existence/working-runtime checks.
- Account switching during preparation changed launch identity; the account is pinned at request start.
- Duplicate preparations and stop/exit ordering had races; regression coverage added.
- Discord lost concurrent launch metadata and reset timers on repeated events; presence state and reconnection tests added.

## Loader verification boundaries
Public metadata inspection is not installation or gameplay verification.
| Loader | Public metadata inspected | Real processor/game launch |
|---|---|---|
| Vanilla | 1.20.1 and 1.21.1; Java 17 / 21 | Not run |
| Fabric | 1.20.1 / 0.16.14 profile | Not run |
| Quilt | 1.20.1 / 0.28.1 profile | Not run |
| NeoForge | 21.1.1 actual installer structure inspected | Not run |
| Forge | 1.20.1-47.4.0 download attempt returned HTTP 403 | Not run |

Synthetic disposable installer fixtures exercise metadata merging and cache reuse; they do not run Java processors.
No specific failing modpack or crash report was supplied. Reproduced launcher defects are repaired, but the original unspecified pack crash is not confirmed resolved by a real game run.

## Discord
- Browsing: `Browsing Minecraft instances` / `In Launcher`.
- Launching: `Launching Minecraft` / `Preparing <version> • <loader>`.
- Playing: `Playing Minecraft` / `<version> • <loader>`.
- Elapsed timer starts at the real JVM-start event, not download start or world entry.
- Connection attempts do not imply joined multiplayer or singleplayer.
- Public application ID resolves to Noxara Launcher; public assets endpoint returned an empty list.
  A correct uploaded icon asset requires Discord developer-portal configuration; no invented key is sent.
- Desktop Discord rendering and restart behavior remain live manual checks; transport/state behavior is covered by automated tests.

## UI implementation
The reference is `design-references/noxara-ui-reference.png`; design decisions are in
`superpowers/specs/2026-11-20-noxara-visual-design.md`.
- Shared charcoal/mint tokens, rounded panels, sidebar navigation, title-bar search and account menu.
- Home hero with procedural interactive Three.js island, instance selection and existing launch/stop actions.
- Instance cards use actual loader/version/favorite/mod data. Covers use representative icons, not screenshots of users' worlds.
- Profile reuses the existing skin renderer with the account's texture; unavailable textures fall back to the avatar.
- Downloads show actual activity progress and cancellation support; an empty queue remains empty.
- Lazy scene loading, capped pixel ratio, 30 fps ambient rendering, reduced-motion/visibility handling,
  game-running pause, keyboard orbit/reset, static fallback and persisted 3D-effects setting.
- Final review corrected context-loss resource cleanup, stale account skin display and silent favorite failures.
  Context-loss regression failed with `released: false` before the fix and passed afterward.

The island is a lightweight procedural interpretation, not a pixel-identical reproduction of the reference's detailed artwork.
Other pages inherit shared theme changes; they were not all individually screenshot-tested.

## Final verification (2026-11-21, Windows)
| Command | Result |
|---|---|
| `npm run typecheck` | Pass |
| `npm test` | 215 passed, 24 files |
| `cargo test --manifest-path native/rust/Cargo.toml` | 28 passed |
| `npm run lint` | 0 errors, 15 existing warnings |
| `npm run build` | Pass: renderer, main/preload and release Rust |
| `node scripts/core-smoke.cjs` | Real Rust process answered running-state request and structured unknown-method error |
| `node scripts/ui-smoke.cjs` | Pass: fixture home, wide/compact overflow checks, context-loss fallback and renderer release, persisted 3D-off path |

UI evidence is in `.git/noxara-ui-smoke/`: `home-wide.png`, `home-compact.png`,
`home-no3d.png` and `results.json`. Browser windows were 1586×992 and 1000×720.
There were no captured renderer console errors; disabling 3D removed both canvases.
The smoke test uses isolated synthetic accounts/instances/skin and mocked IPC.
It is not an end-to-end installation or credentials test.

Remaining build warnings: Vite CJS deprecation and the lazy shared Three.js chunk
(523.80 kB uncompressed / 130.86 kB gzip). Rust tests retain one unused-mut warning.
No sustained CPU/GPU benchmark, hardware compatibility matrix, screen-reader audit,
macOS/Linux build or real gameplay validation was performed.

## Offline limitations
An offline profile does not mean the computer is disconnected. Cached metadata/assets
are reused where verified, but missing game files, libraries, loader processors or Java
still require installation/downloads. Offline profiles cannot authenticate to online-mode
servers or replace Microsoft ownership/session validation. Disconnected modpack gameplay
was not tested with a real pack.

## Changed-file guide
This is a functional guide to session changes, not an attribution of every pre-existing dirty file.
- Core TypeScript: `src/main/services/{launch,game-files,database,presence,discord-rpc,settings}.ts`
  and associated regression tests.
- Core Rust: `native/rust/src/{launch,forge,maven,neoforge,mojang}.rs` and embedded regression tests.
- Theme/layout: `src/renderer/styles/{theme,index}.css`, `tailwind.config.js`,
  `src/renderer/layouts/{Sidebar,TitleBar}.tsx`.
- Home: `src/renderer/pages/HomePage.tsx`, `src/renderer/pages/home/{ProfileCard,DownloadsPanel}.tsx`.
- Scene: `src/renderer/components/island/{islandScene.ts,IslandHero.tsx,IslandFallback.tsx}`.
- Shared UI: `src/renderer/components/{AccountSelector,InstanceCover}.tsx`,
  `src/renderer/components/skin-viewer/SkinViewer.tsx`.
- Appearance/settings: `src/renderer/lib/use3dEnabled.ts`, appearance application,
  Settings page and `src/shared/types/ipc.ts`.
- Validation: `scripts/{core-smoke,ui-smoke,ui-smoke-preload}.cjs`; this report and design/plan documents.

## Outstanding live checks
Real Microsoft login, loader processor execution, specific modpack reproduction, Minecraft
gameplay and Discord desktop rendering/assets remain unverified. Discord presence is driven
by preparation/JVM lifecycle events; no world-entry or multiplayer-join inference was added.
The original unspecified modpack crash therefore remains an open reproduction request.
