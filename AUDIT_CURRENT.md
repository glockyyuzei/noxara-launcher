# Yuzei Launcher: flat UI, Discord privacy and codebase audit

## Audit scope and status

The prioritized tables below were written before application fixes. Their evidence uses
pre-fix line numbers; **the final disposition section at the end is authoritative for
current status** and includes current source references for completed work.

### Initial report — written before application fixes

This audits the current working tree, including the preceding uncommitted rebrand.
File/line evidence below refers to the pre-fix version unless marked otherwise.
Findings are not claims that every theoretical exploit has been demonstrated.
Status **planned safe fix** below will become **fixed** only after verification.
Larger behavioral changes are **needs approval** and will not be applied implicitly.

## Critical

| ID | Evidence | Problem / impact | Proposed fix | Status |
|---|---|---|---|---|
| C1 | `package.json:53-68`, `package-lock.json`; npm audit | Vitest <3.2.6 UI-server RCE advisory and transitive node-tar critical DoS advisories. Vitest is used in run mode, not a shipped UI server; tar is build tooling. This is supply-chain/dev exposure, not demonstrated remote launcher RCE. | Upgrade the affected major toolchain versions together and rebuild native modules. | needs approval |

## High

| ID | Evidence | Problem | Proposed fix | Status |
|---|---|---|---|---|
| H1 | `src/main/services/presence.ts:151-167`, `launch.ts:92-114` | Raw IP/friendly server text and arbitrary instance names reach Discord fields. | One domain-only helper, generic IP/malformed label, privacy setting, strict outbound-field allowlist. | planned safe fix (explicit task) |
| H2 | `src/main/services/logger.ts:28-42,58-75`, `ipc/handlers.ts:409-418`, `native/rust/src/launch.rs:457-467` | Only structured secret keys and exact game access tokens are scrubbed. Error strings, paths and console lines can expose addresses and user paths. | Redact launcher-owned logs/console exports and register server addresses before forwarding output. Game/JVM-owned on-disk logs need a separate policy. | planned safe fix; game-owned logs need approval |
| H3 | `src/main/ipc/handlers.ts:55-67,366-385`, `windows/main-window.ts:34-81` | Sandbox flags are set, but IPC senders/frames are unchecked and navigation/popup blocking is absent. Argument validation is incomplete across the wide preload API. | Validate the owning main frame and loaded app URL; block remote navigation/popups. Full IPC schemas/native-picker grants require a larger contract change. | planned safe fix for sender/navigation; argument contracts need approval |
| H4 | `src/main/services/http.ts:51-59`, `content.ts:191-203,331-385`, `native/rust/src/downloads.rs:173-178,289-335`, `java.rs:284-304` | Downloads lack centralized HTTPS/host/redirect restrictions. Empty hashes are accepted for some libraries; mrpack archive hash is not checked. Java manifest paths are joined unchecked. | Introduce a shared, redirect-aware verified download policy across Node/Rust and explicit exceptions for real upstream metadata. | needs approval (can break loader/modpack compatibility) |
| H5 | `native/rust/src/modpack.rs:36-85`, `forge.rs:166-224`, `natives.rs:31-50` | mrpack enclosed-name check and caps exist, but existing destination symlinks are not checked. Forge extraction joins profile paths unchecked; native extraction lacks count/size caps. | Harden all extraction APIs, staging permissions and symlink handling with hostile-archive integration tests. | needs approval |
| H6 | `native/rust/src/launch.rs:315-346,494-500` | Minecraft access token is passed in Java's argument array (`--accessToken`). OS credential storage is used for refresh tokens, but the no-command-line-token requirement fails. | Design a compatible Java bootstrap/token handoff; do not remove vanilla's required argument blindly. | needs approval |
| H7 | `src/main/services/content.ts:344-365,444-460,756-785`, `backups.ts:143-159` | Updating a pack removes old files before the replacement finishes; overrides lack stored hashes; restore rollback does not replace a partial destination after failed copy. | Transactional staging/verified ownership/atomic swap and failure-injection tests. | needs approval (destructive filesystem workflows) |
| H8 | `package.json:53-68`, npm audit | Electron 32 is unsupported and has high-severity isolation/sandbox advisories. Builder and Vite also have high advisories; patches alone do not resolve the full tree. | Upgrade supported Electron plus build/test dependencies; validate native ABI and installers on each OS. | needs approval |
| H9 | `src/main/filesystem/paths.ts:72-80`, `instances.ts:199-212`, `storage.ts:163-179` | Lexical path guard is not a symlink boundary; some destructive operations trust DB paths. | Canonicalize and validate owned paths immediately before writes/deletes; review custom game-directory semantics. | needs approval |

## Medium

| ID | Evidence | Problem | Proposed fix | Status |
|---|---|---|---|---|
| M1 | `src/main/services/http.ts:57-59,137-153` | `init.signal` is discarded, so Cancel does not abort streamed mod/content fetches. Backoff abort listener survives normal completion. | Combine caller and timeout signals; clean up listeners and abandoned retry responses. | planned safe fix |
| M2 | `src/main/services/activity.ts:116-138,202-233` | Retry moves a completed activity back to queued, and re-registering leaves recent IDs behind. Late terminal updates can overwrite cancelled state. | Let registered operations own lifecycle; remove stale recent IDs and protect terminal states. | planned safe fix |
| M3 | `src/main/services/core-bridge.ts:53-85` | Spawn has no error listener; missing sidecar can crash main. | Settle pending calls on spawn failure and handle pipe errors. | planned safe fix |
| M4 | `src/main/services/launch.ts:394-410`, `native/rust/src/launch.rs:477-517,608-612` | Stop intent recorded after RPC; duplicate-launch check/spawn is non-atomic; timed-out reader JoinHandles detach instead of abort. | Lifecycle/registry redesign and explicit reader cancellation. | needs approval |
| M5 | `src/main/services/health.ts:152-162` versus `game-files.ts:57-60` | Health check uses a different version-directory layout and can report present jars missing. | Align paths with the resolver and cover real installed-loader fixtures. | needs approval (repair behavior) |
| M6 | `src/renderer/pages/{InstancesPage,JavaPage,SettingsPage,SkinsPage}.tsx`, `stores/useAccountStore.ts:51-58` | Several loads/reset/delete operations reject without UI recovery; optimistic account switch has no rollback. Large version lists/console arrays are not virtualized (console is bounded). | Add focused async/error and optimistic-rollback work with UI tests; profile before virtualization. | needs approval (broader UX behavior) |
| M7 | `src/main/services/discord-rpc.ts:156-165,190-192` | Unbounded advertised Discord frame length; CLOSE leaves the socket reference and blocks reconnect. | Cap frames and close/reset before retry. | planned safe fix |
| M8 | `src/main/auth/microsoft.ts:92-100,156-192`, `microsoft-login.ts:28-38` | Official device flow, but polling parameters/device code are renderer-controlled; slow_down/cancellation/session binding incomplete; raw auth body snippets enter error text. | Main-owned device-flow sessions with bounded polling/cancellation; redact error strings now. | needs approval for auth-flow changes |
| M9 | `src/main/services/database.ts:25`, `logger.ts:70-71`, `filesystem/brand-migration.ts:199-213` | Config/DB/log permissions rely on inherited OS defaults. Windows ACLs and Unix modes are not explicitly verified. | Establish private profile permissions with platform tests and legacy migration handling. | needs approval |

## Low

| ID | Evidence | Problem | Proposed fix | Status |
|---|---|---|---|---|
| L1 | `src/renderer/styles/theme.css:18-31`, `styles/index.css:38-56,86-99` | Raised shadows and moving controls remain from the previous design. | Flat shared hover/active tokens, icon-only transforms, no shadows, preserved layout. | planned safe fix (explicit task) |
| L2 | `src/renderer/components/Tooltip.tsx:18-28` | Pending timer is not cleared on unmount. | Effect cleanup. | planned safe fix |
| L3 | Knip initial scan | Reports 31 unused files and three dependencies, but misses Electron main. Many are false positives. | Configure source entrypoints and manually verify candidates before deletion. | investigation |
| L4 | `src/renderer/pages/{HomePage,DownloadsPage}.tsx`, `components/ActivityOverlay.tsx`; `lib/loaders.ts` vs main loader services | Duplicated progress renderers and loader metadata; collapsing these requires more than a dead-code deletion. | Consolidate in a separate focused refactor. | needs approval |
| L5 | `REBRAND_REPORT.md`, `REBRAND_MATCHES.json`, `assets/icons/ASSETS.md` | Retained private IPC/CSS namespace, old artwork and archived report descriptions; changing names mechanically risks migration/integration compatibility. | Keep documented compatibility names; mark previous visual description historical. Remove only verified unreferenced artifacts. | investigation |
| L6 | Clippy | 12 library/14 test-target warnings: argument counts, nested format, needless borrow, redundant closure, unnecessary mut/unwrap. | Local cosmetic fixes where relevant; larger API cleanup separately. | needs approval for broad refactor |

## Requested security checklist (initial assessment)

| # | Result | Evidence and scope |
|---|---|---|
| 1 Tokens | FAIL | `accounts.ts:12,134,185-186,287-288`: refresh tokens in keytar, not SQLite. `native/rust/src/launch.rs:275,322,494-500`: access token on command line. String-log scrubbing incomplete. |
| 2 Auth | FAIL (partial) | Official Microsoft device-code endpoints and Xbox/Minecraft chain in `auth/microsoft.ts:21-29,129-192`. OAuth state/PKCE and loopback redirect are **not applicable** to device-code flow (no redirect listener). Main-owned flow binding/cancellation is incomplete. Offline labels exist in `AccountsPage.tsx:125-126,198-201`. |
| 3 Downloads | FAIL | H4: incomplete scheme/host/redirect/hash enforcement. |
| 4 Archives | FAIL | H5: mrpack path checks/caps only partially cover the full extraction surface. |
| 5 Launch | PASS (scoped) | `launch.rs:494-500`: direct argument array, no shell; instance names are not interpolated into shell commands. Current mrpack import does not accept/import custom JVM flags (`content.ts:595-601`), so imported-flag review is not applicable. Executing user-selected Java/mod/loader code is inherent to launching; the separate token-on-command-line failure remains under #1. |
| 6 Electron | FAIL (partial) | `main-window.ts:46-51`: contextIsolation=true, nodeIntegration=false, sandbox=true. Typed preload but wide/unchecked sender and arguments; navigation guards absent. CSP in `renderer/index.html:5` forbids remote scripts but permits inline styles. |
| 7 Updates | FAIL / not implemented | `package.json:93-138`: publish config only, no runtime updater. Release signing cannot be verified from repo; no required signing gate. Do not claim verification-before-install exists. |
| 8 Local/deep links | PASS (not applicable in production) | No production HTTP listener or registered custom protocol/deep link found. `server-ping.ts:65` is an outbound TCP client. Test listener is explicitly `127.0.0.1` (`server-ping.test.ts:18`). Discord uses local IPC, not an HTTP service. |
| 9 Repo secrets | PENDING | Public OAuth/Discord IDs are identifiers, not secrets. A redacted current-tree/history/bundle scan is still required; no secret values will be printed. |
| 10 Dependencies | FAIL | npm audit: 36 packages (2 critical, 28 high, 6 moderate). Lockfiles present. cargo-audit unavailable; Clippy completed, not a vulnerability scan. |
| 11 Privacy | FAIL | H1/H2: addresses and user paths can escape. No telemetry SDK/endpoint found. Discord is the explicit activity integration. Game-owned logs are outside launcher redaction. |
| 12 Permissions/paths | FAIL | H9/M9: inherited permissions, lexical-only path checks and trusted DB paths. |

## Tooling evidence and limits

- `npm audit --json` executed; full advisory evidence captured by the tool. Per-package evidence will be saved with the final report.
- `cargo clippy --manifest-path native/rust/Cargo.toml --all-targets` completed with warnings.
- `cargo audit --version` and `gitleaks version`: tools unavailable. A conservative redacted history scanner will supplement manual review; it is not a proof that no secret ever existed.
- Initial `npm exec --yes --package=knip -- knip --no-progress` completed; source entry configuration added before making deletion decisions.
- No production files have been changed for this request at this initial report stage.

## Final disposition — prioritized

### Critical

- **C1 — needs approval:** `package.json:53-68`, `AUDIT_DEPENDENCIES.json`. Critical
  advisories remain in Vitest 2.1.9 and node-tar 6.2.1. They require coordinated
  build/test dependency upgrades; Vitest's UI server is not enabled by this project.
  Full advisory URLs, affected versions and npm's proposed upgrade versions are retained
  in the evidence file. No `npm audit fix --force` was used.

### High

- **H1 — fixed:** `src/shared/privacy.ts:4`, `src/main/services/presence.ts:166-176`,
  `src/main/services/discord-rpc.ts:59-72`. One helper validates/canonicalizes the domain;
  IPv4, IPv6, localhost, numeric/hex IP forms, embedded IPs and malformed inputs fall
  back to `Playing multiplayer`. Arbitrary instance/saved-server names are not emitted.
  Outbound details/state are allowlisted and assets are fixed constants. No buttons,
  party info, small text, metadata or join secrets are serialized. The helper is used
  by both the controller and the final transport boundary.
- **H2 — fixed for launcher-owned diagnostics; remaining scope needs approval:**
  `src/shared/privacy.ts:30`, `logger.ts:28-76`, `ipc/handlers.ts:66,424`,
  `renderer/stores/useLaunchStore.ts:81,165`, `components/CrashBanner.tsx:31`.
  New launcher log strings/contexts, forwarded console lines, system errors and copied
  crash diagnostics redact IPs, known server domains, connection messages, common user
  paths, username markers, structured private fields and token-shaped text. Known server
  domains are registered before game output is forwarded. Newly created log files request
  Unix mode 0600 and directories 0700. Existing historical logs, Minecraft/mod-written
  logs, arbitrary private prose and platform ACL enforcement are not claimed sanitized.
  Those require an explicit retention/logging policy and platform validation; old logs
  were not silently erased.
- **H3 — fixed sender/navigation subset; complete argument schemas need approval:**
  `src/main/ipc/sender.ts:6-19`, `ipc/handlers.ts:62,376,387,397`,
  `windows/main-window.ts:56-62`. Invoke handlers and window-control events require the
  owning webContents/main frame and the exact app document (or exact development URL).
  External navigation, popups and webviews are denied. Renderer permissions are denied
  except trusted-app sanitized clipboard writes needed by existing Copy buttons. Full typed
  runtime validation and picker-issued filesystem grants remain a larger contract task.
- **H4/H5/H9 — needs approval:** Node/Rust verified-download policy, redirect/host allowlists,
  remaining extraction/symlink defenses and destructive-path ownership checks. See
  pre-fix table references; these areas were not silently tightened in ways that could
  make real loader/modpack/custom-directory workflows fail.
- **H6 — needs approval:** `native/rust/src/launch.rs:275,322,494-500`. Vanilla-compatible
  launch still passes the game access token as an argument. A replacement needs a tested
  Java bootstrap handoff; keytar storage alone does not fix command-line exposure.
- **H7 — needs approval:** transactional modpack updates/override ownership and backup
  restoration rollback. Existing data-changing operations were not rewritten without approval.
- **H8 — needs approval:** Electron 32/runtime and coordinated builder/Vite/Vitest/Tailwind/
  Router major upgrades. Electron is listed in devDependencies but is the shipped runtime:
  a zero production-only npm audit result does **not** mean that runtime is vulnerability-free.

### Medium

- **M1 — fixed:** `src/main/services/http.ts:57-62,79-110,148-160`. Both cancellation sources
  are combined with the timeout; abort is honored during retries; retry response bodies
  are cancelled and backoff abort listeners are removed when settled. A regression test
  reproduced dropped cancellation before the fix.
- **M2 — fixed:** `src/main/services/activity.ts:118-119,207,221-227`. Re-registering removes
  stale recent IDs; completed retries remain completed exactly once; late failures cannot
  turn cancellation into failure. Regression tests reproduced both original defects.
- **M3 — fixed:** `src/main/services/core-bridge.ts:63-76`. Missing-sidecar/pipe errors reject
  outstanding calls and clear the dead process instead of triggering an unhandled error.
  A real ENOENT spawn regression test reproduced the original crash/timeout.
- **M7 — fixed:** `src/main/services/discord-rpc.ts:37,175-179,209-211`. Limit inbound frame
  buffers/declared lengths; close the socket on CLOSE so the close listener can reconnect.
- **M4/M5/M6/M8/M9 — needs approval:** remaining lifecycle races, repair-path correctness,
  broader async/error-state UX, main-owned auth-flow sessions, and complete private-profile
  permissions. New log-file modes are only a partial improvement to M9.

### Low

- **L1 — fixed:** `src/renderer/styles/theme.css`, `styles/index.css`, `tailwind.config.js`.
  Removed every offset-shadow token and hover/pressed container transform. Primary hover
  is pure white; active is 230 gray. Secondary hover uses 28 gray/off-white borders.
  Shared 180ms/ease-out transitions, arrow/plus/Play icon motion, 3px sidebar-label motion
  and fading left bar are implemented. All box shadows are disabled, including ring-based
  utilities; visible focus uses an outline. Static positioning transforms are preserved.
  Reduced motion disables decorative transforms and non-color transitions. Layout is unchanged.
- **L2 — fixed:** `src/renderer/components/Tooltip.tsx:21-28`. Clear pending timers on unmount
  and before rescheduling.
- **L3 — fixed runtime cleanup:** removed verified-unused `components/ui/card.tsx` and
  `pages/ComingSoonPage.tsx`; removed `runningGameCount`, `getLatestFabricLoaderVersion`,
  `getRecommendedForgeVersion`, `getRecommendedNeoForgeVersion`, `getAccountSkinPath`, and
  the now-unnecessary `findServerByAddress`. Internalized unused runtime exports while
  preserving their internal callers. Corrected the missing `SystemInfo` type import in
  `renderer/types/global.d.ts`. Removed unused `--hero-ratio`. Knip with actual Electron
  source entrypoints now reports no unused files/dependencies/runtime exports; type-only
  API/documentation exports remain deliberately available.
- **L4/L6 — needs approval:** duplicated progress/loader abstractions, broad Clippy/API
  refactoring and list virtualization. These are not required for the scoped UI/privacy fixes.
- **L5 — needs approval for removal of historical assets/contracts:** old artwork and the
  previous rebrand report/inventory are historical references; the report is now labeled
  superseded. Private `window.noxara`/IPC/CSS names and migration/env/skin aliases remain
  compatibility contracts. No product-facing old name was introduced. The `(stdin)` binary
  and user data remain untouched. No stale TODO/FIXME/feature-flag branch was found that
  justified an additional automatic deletion.

## Final security checklist

| # | Result | Current evidence / residual |
|---|---|---|
| 1 | FAIL | Refresh tokens remain in keytar; string diagnostics improved. Java argument token exposure H6 remains. |
| 2 | FAIL (partial) | Official device flow/offline labeling pass; device-flow binding/polling controls M8 remain. PKCE/state/loopback redirects are not applicable to this flow. |
| 3 | FAIL | H4 requires the cross-runtime download policy and hash/redirect work. |
| 4 | FAIL | H5 requires the remaining archive/manifest/symlink defenses. |
| 5 | PASS (scoped) | Direct argument-array launching; current imports do not import custom JVM flags. See initial row #5 and separate H6. |
| 6 | FAIL (partial) | Sender/main-frame/URL checks and navigation/popup/permission blocking fixed; complete argument/path grants still missing. Sandbox/isolation/CSP retained. |
| 7 | FAIL / not implemented | No runtime auto-update implementation or verifiable required release-signing gate. |
| 8 | PASS (not applicable in production) | No production HTTP listener/custom deep-link handler; local test server binds loopback. |
| 9 | PASS for the performed scan | `AUDIT_SECRETS.json`: no candidates in scanned owned source/bundles or 29 reachable commits. Conservative signature/assignment scan; not a gitleaks-equivalent proof. Ignored local environment values are never copied to evidence. |
| 10 | FAIL | Safe updates applied and lockfile preserved; 27 total advisory-affected packages remain. npm production-only audit reports 0, but Electron runtime is classified as a dev dependency. Rust vulnerability scan unavailable. |
| 11 | FAIL for the entire ecosystem; scoped Discord fix PASS | Domain-only payload allowlist and launcher diagnostic redaction are fixed. Historic/game/mod-owned logs and arbitrary prose need policy work. No telemetry SDK/endpoint found. |
| 12 | FAIL (partial) | New launcher logs request restrictive Unix modes; full profile ACL/mode and symlink-safe path ownership work remains. |

## Dependencies: safe changes and outstanding inventory

Only semver-compatible updates were applied with lifecycle scripts disabled (native ABI
was not rebuilt or changed): `fast-uri`, `js-yaml`, `ip-address`, `react-router-dom` and its
matching router packages, `@xmldom/xmldom`, `brace-expansion`, `http-cache-semantics`.
`package-lock.json` records exact versions/integrities. Total findings fell from 36 to 27.

- **Critical:** `tar`, `vitest`.
- **High:** `@electron/node-gyp`, `@electron/rebuild`, `app-builder-lib`, `braces`,
  `builder-util`, `builder-util-runtime`, `cacache`, `chokidar`, `dmg-builder`, `electron`,
  `electron-builder`, `electron-builder-squirrel-windows`, `electron-publish`, `extract-zip`,
  `fast-glob`, `make-fetch-happen`, `micromatch`, `node-gyp`, `tailwindcss`, `vite`.
- **Moderate:** `@vitest/mocker`, `esbuild`, `react-router`, `react-router-dom`, `vite-node`.

Full current installed versions, transitive paths, advisory links and available fix versions:
`AUDIT_DEPENDENCIES.json`. Count is affected packages, not distinct CVEs; metadata is
registry evidence, not proof that every vulnerable feature is reachable in this launcher.

## Change summary and verification

- Flat UI tokens and controls; existing layout, radius, monochrome palette and actions retained.
- Settings → Privacy now offers **Show domain only** (default), **Hide completely**, and
  **Disable Discord presence**, persisted through the existing settings store. Existing
  `discordRpc: false` stays disabled. Changes apply after saving.
- One tested server-display helper, transport field allowlist, launcher diagnostic redaction.
- Safe IPC/navigation, HTTP cancellation/listener, activity lifecycle, sidecar error, Discord
  buffer/reconnect and tooltip cleanup fixes; verified dead-code removal and compatible updates.
- Tests include domain/port/case/path, IPv4/LAN/loopback/IPv6/localhost/invalid input, malicious
  Discord fields, active-session privacy changes, old settings defaults, cancellation,
  completed retries, late terminal events, spawn failure and sender spoofing.
- UI smoke checks cover all 14 routes, every element's computed shadow, primary hover/active,
  Play-icon motion, privacy dropdown, focus/modal keyboard behavior, reduced motion and
  minimum window size. Screenshots: `dist/visual-checks`.
- Final verification: `npm run typecheck` passed; `npm run lint` passed with 0 errors and
  15 pre-existing warnings; `npm test` passed **173 tests across 21 files**; `npm run build`
  passed renderer/main/preload/release-core builds; `git diff --check` passed.
- Electron UI smoke check passed on all 14 routes. Scoped Knip check
  (`--include files,dependencies,exports`) passed with no findings. Full Knip additionally
  identifies retained type-only exports. Clippy completed with its pre-existing warnings;
  cargo-audit and gitleaks were unavailable. Secret scan: **306 files, 29 reachable commits,
  zero candidates** under the documented patterns.
- Live Discord/Microsoft sign-in, game launching, native macOS/Linux behavior and
  release-signing were not end-to-end tested.

### Deliberately left alone / approval request

Approval is requested for a separate coordinated remediation pass covering **C1/H8 major
dependency upgrades**, **H4/H5/H9 download/extraction/path policy**, **H6 token handoff**,
**H7 install/restore transactions**, and **M4/M5/M6/M8/M9 broader lifecycle/auth/permissions/UX
work**. Signing/update infrastructure also needs credentials/provider decisions. Existing
worlds, accounts, secrets, historical logs/artwork, compatibility namespaces and Git history
were not erased or rewritten. No commits, pushes, releases or PRs were created.
