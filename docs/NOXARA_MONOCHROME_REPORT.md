# Noxara Launcher — Monochrome Modernization Report

Date: 2026-11-22
Branch: `main` (all work uncommitted, as requested)
Scope: renderer UI modernization; no backend or data changes

## 1. Summary

The launcher UI was rebuilt around a single achromatic design system and a calmer
layout. The work preserves the existing architecture — React renderer, typed IPC,
Rust core, auth, stores and instance/mod/download/skin/Java/settings features —
and changes presentation, navigation composition, overlay behaviour and a small
number of correctness issues found during review.

Every page was exercised in a real Electron renderer against a synthetic IPC
fixture at two window sizes. The automated audit confirms zero chromatic computed
styles, zero horizontal overflow and zero renderer errors across 26 route/size
combinations. Full typecheck, lint, JS tests, Rust tests, production build and the
core protocol smoke all pass.

## 2. Delivered scope

### 2.1 Design system

`src/renderer/styles/theme.css` now defines the approved palette:

| Role | Value |
| --- | --- |
| Background | `#080808` |
| Sidebar | `#0B0B0B` |
| Card | `#111111` |
| Elevated | `#171717` |
| Hover | `#202020` |
| Border | `#252525` |
| Text / primary button | `#F5F5F5` |
| Secondary text | `#888888` |
| Muted text | `#555555` |
| Primary-button text | `#080808` |

Semantic aliases (`--success`, `--error`, `--warning`, `--mint`) are mapped to
neutral values so existing components inherit monochrome behaviour without a
global CSS filter. Radii were tightened, decorative gradients/glows removed, and
focus rings made neutral. Panels are flat with a single border; text groups no
longer carry nested borders.

### 2.2 Typography

- Inter variable (UI) and Geist Mono variable (technical metadata) are bundled
  locally in `src/renderer/public/fonts/` with their SIL OFL license files, so the
  app stays offline-safe. System fallbacks remain in the stack.
- Type scale: 26–32 px titles, 14–16 px section titles, 13–14 px body, 11–12 px
  metadata, 12–13 px navigation. Technical values use `--font-mono`.

### 2.3 Navigation and commands

- Servers was removed as a section: sidebar item, icon, Home shortcut, palette
  results and navigation labels are gone. The unreachable `ServersPage.tsx` was
  deleted. `/servers` still redirects to Home, so stale links are safe.
- Server services, SQLite tables and IPC channels are untouched.
- `Ctrl+K` opens a real command palette: launch an instance, create an instance,
  and navigate to pages, with instance/account results. Existing content search is
  preserved. Commands call the same IPC paths as the visible UI; failures surface
  through the existing toast system.

### 2.4 Home

- Hero centred on “Your world. Your way.” with a quiet greeting, one prominent
  **Launch Game** action and an instance selector.
- The existing Three.js island is retained but relit in grayscale, with reduced
  particle noise, instanced leaves and a centred camera.
- The static fallback used for no-3D mode and WebGL context loss is now a fully
  grayscale SVG; it previously reintroduced green, blue and brown.
- Instance cards use original procedural grayscale voxel artwork (no fabricated
  screenshots), compact metadata, and clear hover/press/focus states.

### 2.5 Browsing, profiles and system pages

- Modpacks, mods, resource packs and shaders share flatter result cards with a
  single border, grayscale icons, real author/stat data and consistent install
  actions. Content-detail modals keep functional option borders only.
- Accounts and Skins follow the same card language. Profile previews render in
  grayscale; the dedicated skin editor keeps original colors so customization is
  accurate (approved exception).
- Downloads shows real backend progress, percentage and transfer speed, with an
  indeterminate bar when the backend has not reported a total.
- Storage, Java, Instances and Instance Detail were tightened for compact widths;
  the instance-detail header no longer compresses its actions.
- Settings copy now matches its actual Save Changes behaviour.

### 2.6 Motion and accessibility

- Interactive transitions use 180 ms; overlay enter/exit uses 220 ms.
- A reusable `Presence` boundary keeps closing dialogs/dropdowns/toasts mounted
  for their exit transition and cancels pending removal when reopened.
- Native `<dialog>` focus/inert semantics are preserved; closing the palette
  restores focus to the search control.
- `prefers-reduced-motion` and the in-app animations setting bypass exit delays
  and disable transitions. Both modes are exercised by the smoke test.

## 3. Functional preservation

- No IPC contract, Rust command, database schema, auth flow or store API was
  removed. The only deleted file is the unreachable Servers page.
- Existing instance, modpack, mod, download, skin, Java and settings actions are
  wired to their original handlers.
- No new runtime dependency was added. Fonts are static assets.
- No commit, push, publish or worktree operation was performed.

## 4. Verification evidence

Commands run from the repository root on native Windows:

| Check | Command | Result |
| --- | --- | --- |
| Types | `npm run typecheck` | Pass |
| Lint | `npm run lint` | 0 errors, 15 pre-existing warnings |
| JS tests | `npm test` | 216 passed / 25 files |
| Rust tests | `cargo test --manifest-path native/rust/Cargo.toml` | 28 passed |
| Production build | `npm run build` | Pass |
| Core protocol | `node scripts/core-smoke.cjs` | Pass |
| Renderer smoke | `node scripts/ui-smoke.cjs` | Pass |

Renderer smoke result (`results.json`):

- 26 route/size combinations: Home, Instances, Instance Detail, Modpacks, Mods,
  Resource Packs, Shaders, Accounts, Skins, Java, Downloads, Storage, Settings at
  1586×992 and 1000×720.
- 0 elements with chromatic `color`, background, border, outline, shadow, SVG
  `fill`/`stroke`/`stop-color`, or gradient colors (skin-editor originals excluded).
- 0 horizontal overflows; 0 renderer console errors.
- `serversRemoved: true`; old `/servers` redirects to Home.
- Command palette: opens on Ctrl+K, focuses search, omits Servers, runs create,
  runs launch and surfaces its real failure, retains the closing dialog, restores
  focus, survives rapid reopen, and respects reduced motion.
- 3D: context loss releases the WebGL context and shows the fallback; disabling 3D
  removes all canvases and stores `ui3dEffects: false`.
- Downloads: known progress renders 56%; unknown progress renders no invented
  value; sidebar collapse and 125% text scaling do not overflow.

43 screenshots (wide/compact pages, palette, wizard, content details, no-3D,
active download, collapsed sidebar, scaled text) are written to
`.git/noxara-ui-smoke/` by the smoke run. They are synthetic fixture data and are
not part of the repository.

### Defects found and fixed during verification

1. **Invented progress** — the downloads view showed a hard-coded 90% when the
   backend had not reported a total. It now renders an indeterminate bar and no
   `aria-valuenow`.
2. **Backend telemetry overwritten** — the activity store replaced real
   `speedBytesPerSec`/`etaSeconds` with its local estimator (undefined on the
   first event). Backend values now win; the estimator only fills gaps. Covered
   by `src/renderer/stores/useActivityStore.test.ts` (watched red, then green).
3. **Colored no-3D fallback** — the static island still used chromatic greens,
   blues and browns. Rewritten in grayscale and added to the whole-document audit.
4. **Cramped instance-detail header** and misleading Settings subtitle — fixed.

## 5. Known limitations / not verified

These are honest gaps, not claims of completion:

- **Microsoft sign-in** was not performed; no real credentials were used. The UI
  was exercised with an offline fixture account.
- **Real game and modpack launches** were not executed. The palette launch path
  was verified by its real IPC failure message, not by starting Minecraft.
- **Discord Rich Presence artwork** cannot be validated: the public application ID
  resolves, but its `/assets` endpoint is empty and icon upload requires the
  external Discord developer portal.
- **Cross-platform rendering** was not validated. Evidence is from Windows only.
- **Native OS surfaces** — `<select>` popup menus, file pickers and window frame
  controls — are OS-rendered and outside CSS control; they are not covered by the
  computed-style audit.
- **No hardware without WebGL** was available. The fallback was verified through
  context loss and the 3D-off setting, not on a GPU-less machine.
- **No independent reviewer** was delegated, per repository preference. Review
  was performed inline.
- 15 pre-existing lint warnings (mostly `no-explicit-any` and two skin-viewer
  ref warnings) remain untouched.
- The renderer bundle still emits Vite’s >500 kB chunk warning for the Three.js
  chunk. It is lazy-loaded and unchanged in nature.

## 6. Reproduction

```powershell
npm run build:renderer
node scripts/ui-smoke.cjs
```

`scripts/ui-smoke.cjs` loads the built renderer with
`scripts/ui-smoke-preload.cjs` (synthetic IPC only), writes screenshots and
`results.json` to `.git/noxara-ui-smoke/`, and exits non-zero on any regression.
No launcher profile or user data is touched; the fixture uses its own Electron
`userData` directory.
