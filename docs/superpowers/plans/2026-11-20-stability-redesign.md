# Noxara Stability and Redesign Implementation Plan

**Goal:** Repair evidenced launcher defects, then modernize the existing interface against `design-references/noxara-ui-reference.png`.
**Architecture:** Preserve Electron/preload/React boundaries, SQLite, credential store and Rust process execution. Target existing modules; keep core fixes separate from renderer changes.
**Tech stack:** Electron 32, React 18, TypeScript, Tailwind, Three.js, Rust.
**Spec:** User's detailed stability-first specification and local reference image.

## Constraints
- No commits, publishing, user-data modifications or destructive migrations.
- Preserve pre-existing dirty work; snapshot at `.git/noxara-rollback-start`.
- Real lifecycle/data only. Real Minecraft/Discord verification must be reported separately from unit tests.
- Complete core verification before implementing visual changes.

## Progress and tasks
- [x] Inspect dirty tree, scripts, reference and baseline.
- [x] Preserve tracked and untracked working files in local rollback snapshot.
- [ ] Trace offline sessions through TS IPC to Rust arguments; reproduce argument defects with regression tests before targeted fixes.
- [ ] Audit Rust loader discovery, installers, merging, libraries and launch arguments; test representative metadata and identify unverified game launches.
- [ ] Test Discord browsing/launching/playing/exit/reconnect/privacy behavior, then repair confirmed state/format defects.
- [ ] Review database failure recovery and launch orchestration for reproducible high-impact defects; regression-test changes.
- [ ] Run typecheck, npm tests, cargo tests, lint, build; snapshot verified core changes.
- [ ] Implement reference-led shared theme, home layout and interactive lightweight island, using real account/instance/download stores.
- [ ] Preserve skin renderer controls and add rendering safeguards: reduced motion, visibility, game-running, disposal, fallback and user preference.
- [ ] Validate renderer wiring and run final automated checks; independent review of changes.
- [ ] Write evidence-based report with changed files, compatibility matrix and remaining manual checks.

## Review focus
- Empty offline token must remain a complete argument, including legacy argument formats.
- Failed database migration must never reset a healthy database.
- Multiple game instances must preserve correct presence and start times.
- Hidden/reduced-motion/disabled-3D states must stop unnecessary rendering.
- Cached installed content and missing/corrupt dependencies must be distinguished from offline identity.

## Baseline evidence
- `npm run typecheck`: pass.
- `npm test`: 21 files, 173 tests pass.
- `cargo test --manifest-path native/rust/Cargo.toml`: 18 tests pass, one unused-mut warning.
- `npm run lint`: 0 errors, 15 warnings.
- `npm run build`: pass; existing Vite CJS deprecation and 509.11 kB Three.js chunk warning.

## Validation scope
Automated tests use disposable data/mocks. No supplied failing modpack or crash log identifies a particular pack; fixes must be described as reproduced launcher defects rather than proof that every reported crash is resolved. Microsoft login, actual Minecraft rendering and Discord asset display require controlled live validation.

## Execution ledger
- Existing workspace edits are preserved separately from this session. No commits or worktree changes.
- Asset-index regression: disconnected cached preparation and mismatched response both failed before change; all 3 new tests then passed.
- Database agent: 4 real disposable-SQLite tests demonstrate migration rollback/read errors/lock/corruption preservation.
- Launch agent: 16 regressions cover Java selection, account pinning, duplicate preparation and stop-event races, plus no inferred connection.
- Presence agent: 42 tests; exact browsing/launching/playing formatting, multiple sessions, reconnect and privacy. Discord public assets list is empty; real icon upload is external configuration.
- Rust agent: 25 tests after offline argument, installer URL, Maven extension, quoted tokens and inherited metadata fixes. Public metadata inspected; no real game launch claim.
- Remaining installed-offline metadata caching work is underway before core gate.
- Isolated Electron baseline: synthetic account/instances, 1586×992 and 1000×720, no console errors or viewport overflow; screenshots in `.git/noxara-ui-smoke/baseline-*.png`.
- Ruling: keep existing Three.js renderer rather than adding React Three Fiber solely for wrapping one canvas. React 18 and current Three.js are compatible; avoiding a new dependency reduces integration risk. Costs: scene lifecycle remains explicitly managed.
- Ruling: use the supplied detailed spec as authorization to execute without another design approval round; retain the requested stability-first gate.

## Final execution status — 2026-11-21
- Core gate completed before UI work: 214 JS / 28 Rust tests and full build passed; snapshot at `.git/noxara-rollback-core-verified`.
- Reference-led home, shared theme, account title bar, live downloads/profile panels and 3D preference implemented.
- Final verification: 215 JS tests, 28 Rust tests, typecheck and full build pass; lint has 0 errors / 15 existing warnings.
- Rust protocol and isolated Electron fixture smoke pass. Context-loss cleanup regression demonstrated red then green.
- Final local review completed; no independent final reviewer was dispatched.
- Detailed evidence, changed-file guide and remaining live/manual validation are recorded in `docs/NOXARA_STABILITY_REDESIGN_REPORT.md`.
- Real game/modpack, Microsoft login, Discord desktop and cross-platform verification remain outstanding; automated checks do not substitute for them.
