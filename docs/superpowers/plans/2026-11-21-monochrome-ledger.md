# Execution ledger — 2026-11-21-monochrome-modernization

- Approved for inline execution by user; existing workspace and dirty work preserved.
- Tasks: shared foundation; navigation/commands; home/instances; browsing/all pages;
  motion; verification/report.
- Pre-flight: shared CSS affects every task; land tokens/reset before component tuning.
- Pre-flight: palette create command and InstancesPage share `?create=1`; consume once.
- Pre-flight: overlay callers must retain mounted state until exit; use a reusable boundary.
- Ruling: use this persistent ledger instead of commit-based helper scripts — user prohibits
  commits and worktree changes; progress remains readable without pretending commits exist.
- Ruling: final review inline, without delegation — repository preferences require explicit
  user authorization for agents; downside is no independent reviewer.
- Tasks 1–4 implemented: local fonts/licenses, monochrome tokens/reset, compact home/cards,
  Servers entry points removed, shared browse cards flattened, all remaining routes checked
  by synthetic renderer smoke at wide/compact sizes.
- Task 5 implemented: retained Presence boundary for all routed modals, native focus restoration,
  dropdown/tooltip/toast/activity exit feedback, keyboard palette create/launch actions.
- Navigation regression demonstrated red (`serversRemoved: false`) then green.
- Expanded smoke verifies 26 route-size combinations, achromatic computed UI colors,
  no viewport overflow, create wizard, launch failure, modal exit and focus restoration.
- Ruling: retain source color for skin-editor library thumbnails as well as its canvas —
  accurate skin selection is part of the approved editor exception.
- Validation finding: host Windows requests reduced motion. Tests now emulate both modes.
- Validation finding: hidden/occluded Electron windows can suspend compositor animations;
  fixture window is shown without activation and screenshots wait for paint frames.
- Visual review finding: the no-3D island fallback still used green/blue/brown; replaced with a
  grayscale ramp and widened the smoke audit to the whole document plus SVG fill/stroke/stop colors.
- Defect found during downloads review: unknown progress displayed an invented 90%, and the
  activity store overwrote backend speed/ETA with its local estimator on the first event.
  Both fixed test-first (`useActivityStore.test.ts`) and asserted in renderer smoke.
- Ruling: delete the now-unreachable `ServersPage.tsx`; backend server services, tables and IPC
  remain intact as required. `/servers` still redirects to Home.
- Full validation green: typecheck; lint 0 errors/15 pre-existing warnings; 216 JS tests (25 files);
  28 Rust tests; full build; core smoke; UI smoke (26 route-size combinations, 0 chromatic
  computed styles, 0 overflow, 0 renderer errors). Evidence: `docs/NOXARA_MONOCHROME_REPORT.md`.
- Remaining: none within the approved scope; real login/launch/Discord/cross-platform validation
  is blocked by credentials, portal assets and hardware, and is documented in the report.

