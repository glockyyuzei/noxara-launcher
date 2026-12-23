# Noxara Monochrome Modernization Implementation Plan

> **For agentic workers:** Use executing-plans to implement this plan inline, task-by-task.

**Goal:** Deliver the user's premium monochrome launcher specification across existing pages and controls.

**Architecture:** Retain Electron/React/Vite/Tailwind, existing stores/IPC and Rust services.
Change shared tokens/components first, then page composition. Use native CSS transitions
and a small reusable presence hook for components that currently unmount immediately.

**Tech Stack:** Existing React 18, TypeScript, Tailwind, Three.js, Electron 32 and Rust.

**Spec:** `docs/superpowers/specs/2026-11-21-monochrome-modernization.md`

## Global constraints
- Exact palette: #080808, #0B0B0B, #111111, #171717, #202020, #252525,
  #F5F5F5, #888888, #555555. No colorful UI accents.
- Preserve backend integrations, credentials, state and user data. No unnecessary dependencies.
- No commits, worktrees or delegation without user authorization; preserve existing dirty work.
- Use existing UI-scale, compact, animations and 3D preferences.
- No global grayscale filter over the application: use monochrome tokens and purposeful media treatment.
- UI style changes need visual smoke coverage, not tests that mirror CSS literals.

## Review focus
- Small window / larger UI scale: no clipped launch controls, sidebar or modal content.
- Keyboard-only use: focus remains visible, palette selection scrolls into view and restores focus.
- Rapid close/reopen and reduced motion: no stale timers, double commands or blocked dialog background.
- Missing assets/data: usable empty/error states; failed requests never invent counts/progress.
- Server removal: no dead navigation, while existing server storage/APIs remain intact.

### Task 1: Shared monochrome foundations
**Files:** `src/renderer/styles/{theme,index}.css`, `tailwind.config.js`,
`src/renderer/components/ui/{button,badge}.tsx`, `src/renderer/public/fonts/`.
**Interface:** Keep existing `yz-*` classes; semantic status tokens become grayscale.
- [ ] Bundle licensed Inter/Geist Mono fonts if obtainable, retaining offline-safe fallbacks.
- [ ] Apply exact surface/text palette and typography scale; use 8px controls / 12px cards.
- [ ] Replace generic button border/fill with a neutral reset; explicitly style actual controls.
- [ ] Remove decorative glow/gradient rules; distinguish primary, secondary, ghost and destructive controls.
- [ ] Standardize transitions, press feedback and disabled/focus states with reduced-motion overrides.
- [ ] Build renderer and inspect representative controls, including flat clickable content text.

### Task 2: Navigation and real command actions
**Files:** `src/renderer/layouts/{Sidebar,TitleBar}.tsx`, `src/renderer/App.tsx`,
`src/renderer/components/CommandPalette.tsx`, `src/renderer/pages/{HomePage,InstancesPage}.tsx`,
`scripts/{ui-smoke,ui-smoke-preload}.cjs`.
**Interfaces:** Existing `launchInstance(id)` handles launch; `/instances?create=1`
opens the existing CreateInstanceWizard once, then consumes the query parameter.
- [ ] Extend fixture smoke to fail when any Servers navigation/result remains.
- [ ] Remove Servers imports/items/group/palette fetch and results; redirect old route to Home.
- [ ] Refine sidebar rhythm, collapsed tooltips, active state and title-bar search.
- [ ] Add palette launch/create commands with visible errors and busy-state protection.
- [ ] Preserve account/instance/page search; close palette consistently on selection.
- [ ] Exercise Ctrl+K, arrow/Enter/Escape, no-result query, create wizard and launch IPC fixture.

### Task 3: Home and instance presentation
**Files:** `src/renderer/pages/HomePage.tsx`, `src/renderer/pages/InstancesPage.tsx`,
`src/renderer/pages/home/{ProfileCard,DownloadsPanel}.tsx`,
`src/renderer/components/{InstanceCover,InstanceStateBadge}.tsx`,
`src/renderer/components/island/{islandScene.ts,IslandHero.tsx,IslandFallback.tsx}`.
**Interfaces:** Keep existing launch/kill/favorite/folder callbacks and scene lifecycle handle.
- [ ] Recompose hero with 32px heading, quiet greeting, clear launch/select controls and grayscale scene.
- [ ] Replace scene colors/lights/fallback with grayscale; reduce particles/glow and visual noise.
- [ ] Replace oversized cover space with shallow grayscale voxel illustration; keep actual loader/version visible.
- [ ] Ensure card navigation and action buttons are separate interactive targets (no nested buttons/links).
- [ ] Improve profile stage and account labels; use presentation-only grayscale on dashboard skin.
- [ ] Make downloads percentage visible even without byte totals; distinguish unknown progress.
- [ ] Remove Servers shortcut and balance remaining shortcuts.
- [ ] Capture wide/compact home and instances; verify 3D-off/context-loss fallback still passes.

### Task 4: Browsing and remaining page consistency
**Files:** `src/renderer/components/{ModCard,ModDetailsModal,PageHeader,EmptyState}.tsx`,
`src/renderer/pages/{ContentPage,ModsPage,InstanceDetailPage,AccountsPage,JavaPage,DownloadsPage,StoragePage,SettingsPage,SkinsPage}.tsx`.
**Interface:** Preserve current content search/results/install handlers and API data shape.
- [ ] Flatten content title/description groups; use one card boundary and consistent install controls.
- [ ] Add author only where present in existing API records; retain real statistics and fallback thumbnails.
- [ ] Apply grayscale presentation to browse media without changing downloaded content.
- [ ] Normalize headers, tabs, input groups, empty/loading/error states and table/list density.
- [ ] Audit each page for hardcoded colored styles, excessive nested boundaries and clipping.
- [ ] Expand fixture IPC as necessary and screenshot every reachable route, including instance details.

### Task 5: Overlay and navigation motion
**Files:** `src/renderer/lib/usePresence.ts` (new),
`src/renderer/components/{ModalFrame,CommandPalette,AccountSelector,Tooltip,ToastContainer,ActivityOverlay,MicrosoftLoginModal,ModDetailsModal,ModpackImportModal,CreateInstanceWizard}.tsx`,
modal callers in pages, `src/renderer/App.tsx`, shared CSS.
**Interface:** `usePresence(open: boolean, durationMs?: number): { mounted: boolean; visible: boolean }`.
`ModalFrame` gains an `open` lifecycle input; callers retain it through closing.
- [ ] Add meaningful lifecycle coverage for close/reopen and reduced-motion immediate dismissal.
- [ ] Implement retained mount state with timer cleanup; apply 220ms fade/4px slide or 0.98 scale.
- [ ] Migrate callers that conditionally unmount before exit can run; keep native dialog focus/inert semantics.
- [ ] Apply dropdown/tooltip/notification exit feedback and sidebar width transitions.
- [ ] Preserve route state; use lightweight route entry transition rather than duplicate mounted pages.
- [ ] Verify focus restoration, Escape/backdrop dismissal, rapid reopen and animations disabled.

### Task 6: Final visual and functional gate
**Files:** `scripts/{ui-smoke,ui-smoke-preload}.cjs`,
`docs/NOXARA_MONOCHROME_REPORT.md` (new).
- [ ] Inspect screenshots for every route at 1586×992 and 1000×720; test larger UI scale and collapse.
- [ ] Inspect grayscale computed styles/media, card boundaries and each shared interactive state.
- [ ] Run `npm run typecheck`, `npm run lint`, `npm test`,
  `cargo test --manifest-path native/rust/Cargo.toml`, `npm run build`.
- [ ] Run `node scripts/core-smoke.cjs` and `node scripts/ui-smoke.cjs`.
- [ ] Review diffs against this specification; fix regressions and re-run relevant checks.
- [ ] Record changed files, screenshots, test evidence and unresolved live-only checks.

## Inspection findings
- Global `button` styling currently outlines title/description buttons: root cause of nested text borders.
- Servers entry points exist in Sidebar, Home shortcuts, CommandPalette page/results and App route.
- Modpacks/resource packs/shaders share ContentPage; ModCard is reusable for consistent content layout.
- ModalFrame mounts a native dialog, but conditional callers currently prevent exit animations.
- No local fonts found; current UI uses Segoe/system fonts.
- Workspace already contains extensive modified/untracked files; no blanket resets/deletions.
