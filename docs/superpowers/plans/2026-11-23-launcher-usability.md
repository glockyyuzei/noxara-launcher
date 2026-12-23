# Launcher usability implementation plan

Approved direction: user's “go for it”; execute inline, no commits or delegation.

Goal: a single-card creation flow, original content artwork, light/dark preferences,
visible motion, reliable window controls/loaders, and broader local pack imports.

Architecture: retain React 18/Electron/Rust and existing typed IPC. Add optional
settings and import metadata without changing existing saved instances.

- [ ] Creation: replace steps with name, Minecraft version, loader/build and RAM in one dialog.
  Exercise selection and creation with synthetic IPC, including unavailable builds.
- [ ] Appearance: persist light/dark and motion preference, exempt project artwork,
  slide modal surfaces upward, improve Home artwork. Check both themes.
- [ ] Window controls: inspect drag hit testing and maximize state; verify native actions.
- [ ] Loaders: regression-test Quilt's missing stable field and ordering; improve
  NeoForge metadata network recovery without pinning CDN addresses.
- [ ] Imports: retain mrpack; accept CurseForge manifest ZIP and raw ZIP/folders.
  Preserve pinned metadata, require raw-pack version/loader, reject unsafe paths,
  and clean newly-created instances on failed imports.
- [ ] Verify: typecheck, lint, JS/Rust tests, build and renderer/native smoke.

Review focus: stale loader responses, missing manifest metadata, partial downloads,
reduced-motion overrides, light-theme contrast and original-color artwork.
