# Yuzei Launcher — redesign and rebrand

> Historical report for the initial redesign. The subsequent flat-control/privacy/security
> changes are documented in `AUDIT_CURRENT.md`; references below to raised controls describe
> the superseded design, not the current UI.

## Result

The desktop UI now uses near-black panels, off-white text, square corners, hard-offset
controls, a geometric Y placeholder, bordered feature tiles, segmented progress bars,
and short route/modal transitions. The existing sidebar sections and launcher actions
are preserved. Play remains the largest action in the continue-playing/detail panels.

`src/renderer/styles/theme.css` is the design-token source for colors, shadows, radius,
typography, motion, and shared component dimensions. Existing Tailwind classes resolve
through these tokens, so pages sharing components inherit the redesign without copies
of the styling. Data-dependent widths (progress), avatar sizes, and 3D model geometry
remain runtime values rather than theme constants.

The product is **Yuzei Launcher**; package/executable is **yuzei-launcher**; application
ID is **dev.yuzei.launcher**; the Rust sidecar is **yuzei-core**. Windows full/web installers
have distinct Yuzei filenames. PNG, ICO and ICNS placeholders are reproducibly generated.

## Match-by-match inventory

See [REBRAND_MATCHES.json](REBRAND_MATCHES.json) for every edited old-brand-containing
source line with its before/after diff, and every retained occurrence with file, line,
column and reason. Visual edits to lines containing a retained CSS/API namespace are
included, and are distinguishable from actual word replacements in the before/after data.
Regenerate with `node scripts/branding-audit.cjs` before committing; its baseline is HEAD.

### Intentional exceptions

| Retained item | Reason |
| --- | --- |
| `window.noxara`, `NoxaraApi`, `noxara:*` IPC/events | Private interface identifiers retained to avoid changing communication behavior. Not displayed as the product name. |
| `noxara-*` Tailwind/appearance classes | Existing internal namespace now backed entirely by the new theme. Includes reduced-motion handling in the skin viewer. |
| Legacy directory, database and credential names in migration code/tests | Required to locate old data and test upgrades. |
| `Noxara Launcher` single-instance-lock directory | Coordinates with the installed predecessor while moving data. Actual settings, instances, Chromium session data and SQLite are under `yuzei-launcher`. |
| `NOXARA_MSA_CLIENT_ID`, `NOXARA_DISCORD_APP_ID`, `NOXARA_LOG` | Fallback aliases for existing environments; corresponding `YUZEI_*` values take precedence. The local ignored `.env` is preserved. |
| `noxara-skin.png` / `noxara-skin.json` | Compatibility copies alongside the new Yuzei files so installed skin integrations continue to work. |
| `.noxara` modpack-export exclusion / backup metadata conversion | Old/restored launcher metadata must not leak into exported packs. Pre-rebrand backups remain restorable. |
| GitHub `glockyyuzei/noxara-launcher` release repository | Existing configured publishing destination. No new repository or update endpoint was supplied; inventing one would break publishing. HTTP user agents now identify Yuzei and use this contact URL. |
| Original `assets/icons/icon.ico`, `noxara-icon*.png`, `noxara.icns`, and public `noxara_banner.png` | Unused historical artwork preserved as reference. Packaging includes only new Yuzei icons and explicitly excludes the old public banner. |
| Workspace directory and Git history/remotes | Repository location/history are not product branding and were not renamed or rewritten. |

Ignored build trees (`dist`, `dist-fresh`, Rust `target`), dependencies (`node_modules`),
Git internals, and local environment values are excluded from the owned-source inventory.
Existing generated files may still contain old strings; new production builds use the
rebranded sources. The binary `(stdin)` file was left intact. The MIT license already
credits Glocky Yuzei and contains no old-brand match, so its legal text was preserved.

No custom URL protocol handler, separate splash implementation, or runtime updater was
present to rename. The existing release-publishing configuration was reviewed. An About
section in Settings now shows Yuzei Launcher, the package version, author and license.

## Migration and recovery

Migration runs before SQLite application services or the window-state store opens.

1. Identify one legacy profile (`Noxara Launcher`, `noxara-launcher`, or `NoxaraLauncher`).
2. Record an immutable `.yuzei-brand-migration.json` move plan in the OS app-data directory.
3. Move profile entries, rename `noxara.db` to `yuzei.db`, and move managed Java/cache roots.
4. Rename launcher-owned `.noxara` metadata in instances and the runtime completion markers.
5. Preserve a consistent SQLite snapshot as `yuzei.pre-rebrand.db`; update path columns and
   launcher directory settings in one transaction. Instance names and external game paths
   are not string-replaced. Account records and IDs are preserved.
6. Write the journal's `.complete` companion after the files and SQL references agree.
7. Copy credentials through the OS credential API into `YuzeiLauncher`; read back to verify
   each new token before deleting its old entry. Existing newer Yuzei tokens win. A separate
   `.yuzei-credentials-migrated` marker records completion. Tokens are never written to a
   journal, report or database.

| Data | New location |
| --- | --- |
| Profile / settings / instances / skins | OS app-data directory `/yuzei-launcher` |
| Database | Profile `/yuzei.db` |
| Backups / import-export scratch | Profile `/.yuzei/…` |
| Per-instance modpack metadata | Instance `/.yuzei/modpacks` |
| Windows managed Java | `%APPDATA%/.yuzei/java` |
| Linux managed Java | `~/.yuzei/java` |
| macOS managed Java | `~/Library/Application Support/YuzeiLauncher/java` |
| Native metadata cache | OS cache directory `/YuzeiLauncher/meta` |
| Credentials | OS credential service `YuzeiLauncher` |
| Log | Profile `/logs/main.log` (the filename was already brand-neutral) |

Interrupted renames resume from the journal; completed renames are recognized by their
destinations. Path rewrites are idempotent. An existing destination or multiple legacy
profiles stops migration with a visible error instead of overwriting or merging data.
Close the predecessor before upgrading. Cross-volume/custom symlink arrangements that
cannot be atomically renamed fail visibly and preserve the source.

For recovery, stop both launchers and preserve the current profile, journal and snapshot
first. Prefer restarting Yuzei to resume an interrupted migration. A manual rollback must
restore the pre-rebrand database snapshot and reverse the journaled moves in reverse order;
credentials must also be moved back using the OS keychain. Do not blindly restore the
snapshot after using Yuzei: it predates any new worlds/settings/account changes. No automatic
destructive rollback or silent fresh-profile fallback is used by the branding migration.

## Per-file changes

Paths below are relative to the directory named in each table.

### Repository root and packaging

| File | Change |
| --- | --- |
| `package.json` | Yuzei package/product/app ID/executable/artifact/icon paths; renamed sidecar resources; asset generation and Electron-ABI test commands; exclude old banner. |
| `package-lock.json` | Root package identity renamed; dependency versions preserved. |
| `tailwind.config.js` | Theme values reference CSS tokens; square radii, hard shadows, single font, bounded transitions; CommonJS config syntax. |
| `postcss.config.js` | CommonJS export, compatible with Electron's supported Node runtime. |
| `eslint.config.js` | Allow CommonJS imports specifically in Electron/build scripts. |
| `.env.example` | New Yuzei variable names and Discord asset instructions. |
| `build-win.bat` | Resolve repository from the script location instead of a personal old-brand path; invoke the Windows builder wrapper. |
| `build/installer.nsh` | Rename installer variables/functions; shortcut follows the Yuzei product configuration. |
| `README.md` | Product/core/environment/docs refresh, migration instructions, real current UI description. |
| `AUDIT_REPORT.md` | Branding references updated; historical audit results preserved. |
| `REBRAND_REPORT.md` | This per-file summary, exceptions and migration/release notes. |
| `REBRAND_MATCHES.json` | Generated detailed changed/retained match inventory. |

### `scripts/` and assets

| File | Change |
| --- | --- |
| `scripts/build-assets.cjs` | Generate monochrome Y PNG/ICO/ICNS placeholders using the theme palette. |
| `scripts/test.cjs` | Run Vitest under Electron's Node ABI so real SQLite migration tests work with installed native dependencies. |
| `scripts/verify-ui.cjs` | Fixture-based Electron checks and screenshots of routes, controls, keyboard/focus, motion and window sizing. |
| `scripts/ui-fixture-preload.cjs` | Isolated visual-test data; excluded from application packaging. |
| `scripts/branding-audit.cjs` | Reproducible match-by-match branding inventory. |
| `assets/icons/ASSETS.md` | Clearly identify provisional artwork and final-asset replacement points. |
| `assets/icons/yuzei-icon.png` | 512px placeholder app/tray/Linux icon. |
| `assets/icons/yuzei-icon-1024.png` | 1024px placeholder / Discord upload source. |
| `assets/icons/yuzei-icon.ico` | Multiresolution Windows placeholder. |
| `assets/icons/yuzei-icon.icns` | Multiresolution macOS placeholder. |
| `src/renderer/public/yuzei-mark.svg` | Square Y favicon placeholder. |

### `src/main/`

| File | Change |
| --- | --- |
| `main.ts` | Yuzei app/taskbar identity; migration-before-startup sequence; shared predecessor lock; explicit new user/session-data path; visible startup failure. |
| `app-settings.ts` | Yuzei tray icon/text/quit copy and core logging environment name. |
| `windows/main-window.ts` | Defer window store creation until migration completes; correct packaged icon lookup; Yuzei window title. |
| `filesystem/paths.ts` | New managed-runtime paths and branding comments. |
| `filesystem/brand-migration.ts` | Resumable file/SQL migration, snapshot, path-boundary remapping, OS credential transfer, legacy backup metadata conversion. |
| `filesystem/brand-migration.test.ts` | Real SQLite/filesystem regression coverage and mock OS credential failures. |
| `auth/microsoft.ts` | New environment variable with legacy fallback; shared Yuzei user agent; user-facing auth copy. |
| `ipc/handlers.ts` | Core-brand comment only; channel contracts preserved. |
| `services/accounts.ts` | Credential-store service renamed after startup migration. |
| `services/activity.ts` | Product-name comment only. |
| `services/backups.ts` | Yuzei backup/scratch directories; convert launcher metadata when restoring old archives. |
| `services/content.ts` | Yuzei modpack staging and import scratch paths. |
| `services/core-bridge.ts` | New sidecar executable/resource folder; branded diagnostics. |
| `services/database.ts` | Open migrated `yuzei.db`. |
| `services/discord-rpc.ts` | Yuzei environment variable with legacy fallback; comments. |
| `services/fabric.ts` | Core-brand comments only. |
| `services/game-files.ts` | Shared new user agent and native-completion marker name. |
| `services/http.ts` | Shared Yuzei user agent and existing repository contact URL. |
| `services/java.ts` | Core-brand comment only. |
| `services/launch.ts` | Core-brand comments only; game launch orchestration preserved. |
| `services/logger.ts` | New log-level variable with legacy fallback; log filename preserved. |
| `services/modpack-export.ts` | Yuzei scratch path/export attribution; exclude both generations of private metadata. |
| `services/modrinth.ts` | Use the shared new user agent. |
| `services/presence.ts` | Yuzei display text and `yuzei_logo` asset key. |
| `services/presence.test.ts` | Expected display text/asset key updated. |
| `services/quilt.ts` | Core-brand comment only. |
| `services/skins.ts` | New skin-carriage filenames plus legacy compatibility copies. |
| `services/storage.ts` | New metadata-cache and scratch paths. |

### `src/renderer/`

| File | Change |
| --- | --- |
| `styles/theme.css` | Single design-token source and route/modal keyframes. |
| `styles/index.css` | Shared industrial controls/panels, focus, square corners, segmented meters, sidebar/hero, modal and reduced-motion styling. |
| `App.tsx` | Route-entry presentation without resetting route state on parameter changes. |
| `index.html` | Product title and Y favicon. |
| `layouts/TitleBar.tsx` | New wordmark/Y, tactile window controls and titlebar spacing. |
| `layouts/Sidebar.tsx` | Section labels, active off-white block, hover bar/label shift, collapsed labels and account footer. |
| `components/BrandMark.tsx` | Clearly marked provisional geometric Y. |
| `components/ModalFrame.tsx` | Shared native dialog, accessible name, focus containment/return, Escape handling. |
| `components/AccountAvatar.tsx` | Replace colored fallback swatches with neutral square avatar styling. |
| `components/AccountSelector.tsx` | Square raised footer/dropdown and collapsed accessible name. |
| `components/ActivityIndicator.tsx` | Raised square activity control. |
| `components/ActivityOverlay.tsx` | Solid panel; segmented accessible progress; remove glass/inline gradient. |
| `components/CommandPalette.tsx` | Accessible modal frame and named search field. |
| `components/CrashBanner.tsx` | Yuzei copied-diagnostic attribution. |
| `components/CreateInstanceWizard.tsx` | Shared modal and labeled fields/sliders; inherited square control styling. |
| `components/EmptyState.tsx` | Shared dashed-border empty-state panel. |
| `components/InstanceStateBadge.tsx` | Solid bordered status badge, readable size and sentence-case label. |
| `components/MicrosoftLoginModal.tsx` | Shared accessible modal; single-font code presentation. |
| `components/ModCard.tsx` | Tactile tile hover and accessible icon-button name. |
| `components/ModDetailsModal.tsx` | Shared modal, close-button name, field labels and readable version tags. |
| `components/ModpackImportModal.tsx` | Shared modal and named form inputs. |
| `components/PageHeader.tsx` | Bordered page hierarchy, larger title, wrapping action row. |
| `components/ToastContainer.tsx` | Keep notifications above native modal top layers while retaining existing dismissal behavior. |
| `components/ui/badge.tsx` | Square, readable, sentence-case status labels. |
| `components/ui/button.tsx` | Brand comment; control styling comes from shared CSS. |
| `components/skin-viewer/SkinViewer.tsx` | Honor reduced motion/UI-animation settings for automatic skin motion and camera easing. |
| `lib/coreErrors.ts` | Core-brand comment only. |
| `pages/AccountsPage.tsx` | New auth-copy brand, accessible dialogs and sentence-case state. |
| `pages/ComingSoonPage.tsx` | Shared dashed empty-state styling for the existing unused scaffold. |
| `pages/ContentPage.tsx` | Raised selected filters, labeled search/selects and dashed inline empty state. |
| `pages/DownloadsPage.tsx` | Segmented, accessible progress bars. |
| `pages/HomePage.tsx` | Live HTML hero/Y/feature strip, raised quick actions and instance tiles, prominent Play and segmented progress. |
| `pages/InstanceDetailPage.tsx` | Prominent Play, tactile selected tabs, native delete modal, named inputs and dashed empty states. |
| `pages/InstancesPage.tsx` | Hard-shadow instance tiles and solid favorite control. |
| `pages/JavaPage.tsx` | Yuzei copy and named Java-path input. |
| `pages/ModsPage.tsx` | Raised selected filters and named search/select controls. |
| `pages/ServersPage.tsx` | Raised selected filters/Play, accessible editor and named form inputs. |
| `pages/SettingsPage.tsx` | Square tactile switches, new brand copy, named directory fields and About section. |
| `pages/SkinsPage.tsx` | Flat viewer background, tactile library tiles, visible action buttons and keyboard preview access. |
| `pages/StoragePage.tsx` | Segmented disk/category meters and valid monochrome fill token. |

Existing shared `Tooltip`, `InstanceCover`, UI card/alert/separator primitives, and the
Modpacks/Resource Packs/Shaders page wrappers inherit the theme without unnecessary
source edits. Their routes and component behavior are preserved.

### Shared types and Rust

| File | Change |
| --- | --- |
| `src/shared/constants/discord.ts` | Document new environment variable; public application ID preserved. |
| `src/shared/constants/msa.ts` | Document new environment variable; public OAuth client ID preserved. |
| `src/shared/types/ipc.ts` | Product/core comments updated; private API names/channels preserved. |
| `native/rust/Cargo.toml` | Package/binary name and description. |
| `native/rust/Cargo.lock` | Workspace package identity; Cargo reorders its entry without dependency upgrades. |
| `native/rust/src/fabric.rs` | Diagnostic comment. |
| `native/rust/src/forge.rs` | User-visible unsupported-installer copy. |
| `native/rust/src/java.rs` | Yuzei cache/runtime lookup and completion marker. |
| `native/rust/src/launch.rs` | Minecraft launcher attribution and test temporary names. |
| `native/rust/src/main.rs` | New log variable with fallback, startup text and HTTP user agent. |
| `native/rust/src/mojang.rs` | Yuzei metadata cache directory. |
| `native/rust/src/protocol.rs` | Core-brand comment; wire protocol preserved. |

## Verification and release follow-up

- `npm run typecheck`: passed (both processes).
- `npm run lint`: passed with 0 errors and 15 existing `any`/React-ref warnings.
- `npm test`: 136 tests passed across 16 files, including 11 migration tests.
- `cargo test --manifest-path native/rust/Cargo.toml`: 18 tests passed.
- `npm run build`: renderer, main/preload and release Rust builds passed. The existing
  Three.js bundle-size warning remains.
- `git diff --check`: passed.
- `electron scripts/verify-ui.cjs`: passed. Both normal and reduced-motion preferences
  are explicitly emulated, independently of the host's Windows animation settings.
- The visual check uses fixtures in an isolated temporary Electron profile, visits all
  14 routes, and checks primary/hover/pressed/disabled styling, visible focus, native
  dialog keyboard behavior, reduced motion and 960×600 layout. Screenshots are written
  to `dist/visual-checks`. It does not sign in to a real account or launch Minecraft.
- Migration tests use actual SQLite files and temporary directories; credential APIs
  are mocked. Windows/macOS/Linux path-layout cases run on the available Windows host.
  This is not a claim of native macOS/Linux installer or keychain verification.
- The mark/icons are clearly labeled placeholders. Replace them with approved assets
  using `assets/icons/ASSETS.md` before a final branded release.
- Update the existing Discord application's display name and upload `yuzei_logo`;
  update the Microsoft application's display name in its portal. Public IDs are preserved
  to keep existing authorization valid. These remote provider changes cannot be made by
  editing this repository.
- Confirm the new GitHub repository/update URL before changing the retained publishing
  destination. No release was published and no commit, push or PR was created.
