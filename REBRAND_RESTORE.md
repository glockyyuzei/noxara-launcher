# Noxara restoration — Task 1 review record

## Baseline and scope

The starting tree contained 97 modified/deleted tracked files and additional untracked
work. The committed baseline, `673fe7e40cb99c39aa4ac92cfed621e78345fcfa`, was already
Noxara-branded. The product rename was uncommitted; a history search for the renamed
product in package.json returned no matching rename commit. Existing functional,
privacy and UI work was preserved rather than resetting files to HEAD.

Original icons were introduced in `e708b88` and subsequently fixed in history. All
five original artwork files still matched HEAD, so they were reused byte-for-byte.

This records the branding step only. It is not the consolidated security audit,
completed UI redesign, or a signed release verification.

## Match inventory: substitutions applied

Each row covers every occurrence of the listed product identifier in those files.
Case is preserved: `Yuzei` → `Noxara`, `yuzei` → `noxara`, `YUZEI` → `NOXARA`,
except the explicit compatibility and attribution cases below.

| Files | Changed matches |
| --- | --- |
| `package.json` | Package name, product description prefix, `dev.yuzei.launcher`, product name, executable name, default artifact name, NSIS and NSIS-web artifact/shortcut names, sidecar resource directory and both binary filters. Icon paths now use original `icon.ico`, `noxara.icns`, `noxara-icon.png`; asset inclusion restored and original banner exclusion removed. |
| `package-lock.json` | Both root package-name occurrences. Dependency resolutions preserved. |
| `.env.example` | Product name, public OAuth and Discord override names, Discord image asset key. |
| `build/installer.nsh` | Both installer variables and all references; both custom-page function names and references. |
| `native/rust/Cargo.toml`, `Cargo.lock` | Sidecar package/binary names and package description. |
| `native/rust/src/main.rs` | Startup identity and HTTP user-agent prefix; Noxara log override takes precedence. |
| `native/rust/src/java.rs` | Cache root, completion marker, managed-runtime discovery roots on all three platforms, branding comment. |
| `native/rust/src/mojang.rs` | Metadata cache root. |
| `native/rust/src/launch.rs` | Launcher-name substitution, JVM launcher-brand property, every branded test temporary pathname and assertion. |
| `native/rust/src/fabric.rs`, `protocol.rs` | Sidecar-name comments. |
| `native/rust/src/forge.rs` | Unsupported legacy-installer product message. |
| `src/main/main.ts` | App name, app ID, startup log identity, startup error title, sidecar comments; new return-migration credential marker. Original shared single-instance-lock path retained. |
| `src/main/app-settings.ts` | Log override, tray icon, tooltip, Show/Quit actions and confirmation text, product comments. |
| `src/main/windows/main-window.ts` | Window title and original window icon. |
| `src/main/filesystem/paths.ts` | Managed Java roots and documentation for all platforms. |
| `src/main/filesystem/brand-migration.ts` | Replaced migration direction: old profile/database/runtime/cache/metadata/credential source identifiers are now the prior build's names; destinations are original Noxara locations. Distinct return journal and recovery snapshot prevent replay of the opposite migration. |
| `src/main/filesystem/brand-migration.test.ts` | Replaced opposite-direction fixtures/assertions with return-to-Noxara coverage, including conflicts and interruption. User-assigned legacy-brand names deliberately remain unchanged. |
| `src/main/auth/microsoft.ts` | Product/configuration messages and user-agent import/reference. Noxara OAuth override takes precedence. |
| `src/main/ipc/handlers.ts` | Sidecar comment. |
| `src/main/services/accounts.ts` | OS credential service restored to `NoxaraLauncher`. |
| `src/main/services/activity.ts` | Product comment. |
| `src/main/services/backups.ts` | Backup and restore scratch roots; sidecar/path comments. |
| `src/main/services/content.ts` | Modpack metadata and import scratch roots; sidecar comments. |
| `src/main/services/core-bridge.ts` | Binary/resource paths, every diagnostic label/message and sidecar/log-override comment. |
| `src/main/services/core-bridge.test.ts` | Missing-sidecar fixture path. |
| `src/main/services/database.ts` | Database filename restored to `noxara.db`. |
| `src/main/services/discord-rpc.ts` | Discord image key/text and product/configuration comments. Noxara override takes precedence. |
| `src/main/services/fabric.ts`, `quilt.ts`, `java.ts`, `launch.ts` | Sidecar comments. |
| `src/main/services/game-files.ts` | Native-extraction completion marker; user-agent import/reference and comments. |
| `src/main/services/http.ts` | Shared user-agent constant name, value prefix and all internal references; product comment. |
| `src/main/services/logger.ts` | Noxara log override takes precedence. |
| `src/main/services/modpack-export.ts` | Export scratch root, generated pack attribution and sidecar comments. |
| `src/main/services/modrinth.ts` | Shared user-agent import/reference. |
| `src/main/services/presence.ts`, `presence.test.ts` | Image-key constant, all image/text values and assertion; product comments. |
| `src/main/services/skins.ts` | Primary skin/metadata filenames and product comments restored; prior filenames retained only as compatibility copies. |
| `src/main/services/storage.ts` | Cache roots on all three platforms, scratch roots and sidecar comment. |
| `src/renderer/index.html` | Document title; Y SVG favicon replaced by original Noxara PNG. |
| `src/renderer/layouts/TitleBar.tsx` | Visible wordmark. |
| `src/renderer/components/BrandMark.tsx` | Placeholder geometric Y removed; original Noxara icon used. |
| `src/renderer/components/CrashBanner.tsx` | Copied diagnostic attribution. |
| `src/renderer/components/ui/button.tsx`, `lib/coreErrors.ts`, `styles/theme.css` | Product/sidecar comments. |
| `src/renderer/pages/HomePage.tsx` | Hero accessible name and wordmark; placeholder removed and original grayscale banner restored. |
| `src/renderer/pages/AccountsPage.tsx` | OAuth setup copy and environment-variable label. |
| `src/renderer/pages/JavaPage.tsx` | Automatic-install copy, empty-state copy and product comment. |
| `src/renderer/pages/SettingsPage.tsx` | Start-on-boot and debug copy; About accessible name and product heading. |
| `src/shared/constants/discord.ts`, `constants/msa.ts`, `types/ipc.ts` | Public override documentation, activity/start-on-boot/presence/sidecar comments. |
| `scripts/build-assets.cjs` | Y geometry generator replaced by original-artwork verification/copy. Removes its four former generated icon outputs. |
| `scripts/verify-ui.cjs` | Temporary profile prefix and product assertions. |
| `scripts/ui-fixture-preload.cjs` | Fixture username made neutral; empty-state override renamed. |
| `assets/icons/ASSETS.md` | Placeholder instructions replaced by actual original-artwork provenance and paths. |
| `README.md` | Product and sidecar mentions, public configuration names, Discord asset key, setup paths; migration direction, destination, journal and recovery instructions corrected. Full finished-app documentation remains Task 7. |

## Artwork

Original masters retained: `assets/icons/icon.ico`, `noxara.icns`,
`noxara-icon.png`, `noxara-icon-1024.png`, and
`src/renderer/public/noxara_banner.png`.

`build:assets` copies the original PNG to `src/renderer/public/noxara-icon.png`
for the renderer and favicon. It removes the former generated PNG (512/1024),
ICO and ICNS outputs named `yuzei-icon*`. The placeholder SVG was removed.
The reference image remains at the repository root, outside the renderer public tree.

## Intentionally retained matches

- Migration implementation and tests: exact old directory, database, runtime-marker,
  credential-service and backup metadata names are necessary to find real old data.
  User-assigned names and custom folder names are not string-replaced.
- OAuth, Discord and log configuration: previous environment names remain fallback
  aliases. `NOXARA_*` always takes precedence. Local ignored environment values were
  not read or rewritten.
- Skin integration aliases: `yuzei-skin.png` and `yuzei-skin.json` remain compatibility
  copies for integrations written against the prior build.
- Modpack exports exclude both private metadata folder names.
- Asset-builder cleanup explicitly names the obsolete generated files it removes.
- `glockyyuzei` is the actual GitHub owner, not the product name. Repository publishing
  configuration and HTTP contact URLs retain it. No endpoint was invented.
- `Glocky Yuzei` is author attribution, including the MIT copyright notice; it was not
  changed into a different person's name.
- Historical audit/rebrand reports and their generator were preserved for Task 5's
  consolidation/archive. Their statements describe previous work, not this session.
- Existing ignored distributions, installers and old Rust outputs are not final
  artifacts. Their clean replacement and inventory belong to Task 8.
- Internal `yz-*` CSS identifiers remain a private namespace; they do not render as
  product names. The existing `window.noxara` API remains stable.

No production runtime updater or custom URL protocol handler exists to rename.
Remote OAuth/Discord application display names cannot be changed by a repository edit.

## Verification

- `npm test`: 173 tests passed across 21 files, including 11 migration tests.
- `cargo test --manifest-path native/rust/Cargo.toml`: 18 passed.
- `npm run typecheck`: passed.
- `npm run lint`: no errors; 15 existing warnings.
- `npm run build`: renderer, main/preload and release Rust sidecar passed.
- Git comparison of original artwork: unchanged.

Migration tests use temporary profiles and real SQLite files. Credential API behavior
is mocked; no real user profile or credential store was migrated during verification.
Platform path-layout tests ran on Windows; this does not verify native Linux/macOS
keychains or installers. No new installer, signing or live-game verification is claimed.
