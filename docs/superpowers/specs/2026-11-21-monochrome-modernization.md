# Noxara monochrome modernization

## Approved requirements
Source: user's “Complete UI Modernization & Monochrome Redesign” specification.
Modernize the existing Electron/React launcher, retaining its architecture, stores,
authentication, IPC, Rust core, instance/mod/download/skin/Java/settings functionality.
Black-and-white identity replaces the earlier mint design everywhere.

## Visual system
- Main background #080808; sidebar #0B0B0B; cards #111111; elevated #171717;
  hover #202020; borders #252525.
- Primary text/buttons #F5F5F5; secondary #888888; muted #555555; primary button text #080808.
- No chromatic accents, glowing UI, decorative gradients, excessive shadows or nested text borders.
- Main titles 26–32px; section titles 14–16px; body 13–14px;
  metadata 11–12px; navigation 12–13px.
- Prefer Inter for UI and Geist Mono for metadata, locally bundled with license notices;
  system sans/monospace fallbacks when unavailable. No runtime font requests.
- Status remains explicit through labels/icons and differing grayscale treatments.
- Keep input outlines and keyboard focus indicators. Muted #555555 is for nonessential
  decoration/disabled states; essential labels use readable secondary/primary text.

## Composition
- Existing sidebar / main / right-rail structure, restrained spacing and compact rounded surfaces.
- Quiet greeting, “Your world. Your way.” headline, prominent Launch Game action.
- Monochrome Minecraft island, simpler geometry/light composition, no bright portal glow.
- Compact instance cards with grayscale voxel artwork, prominent names and real metadata/actions.
- Profile with larger existing 3D skin viewer; genuine account labels and status.
- Downloads with genuine progress/speed/status and useful empty state; tidy shortcut rows.
- Content browsing retains real search/install flows, author/statistics where supplied,
  grayscale thumbnails and flat text groups within a single card boundary.

## Navigation and interactions
- Remove the dedicated Servers page entry points, route, palette results, sidebar group and shortcut.
  Retain backend APIs, persisted server data and unrelated multiplayer configuration.
- Ctrl+K preserves search and adds real instance launch/create commands.
- Shared hover/press/focus/disabled states: 150–250ms; overlays 200–300ms.
- Closing transitions require retained mounted content until exit completes, with safe focus
  restoration and reduced-motion bypass. No new animation dependency.
- Existing animation and 3D settings continue working.

## Implementation decisions to review
- Render dashboard media in grayscale without changing downloaded images, stored skins or exports.
  The dedicated skin customization preview retains source colors for accurate editing; its UI is monochrome.
- Use original procedural grayscale voxel thumbnails as decorative art, not fabricated world screenshots.
- Redirect old /servers links to Home; remove the dedicated page from the application route tree.
- Reuse current Three.js scene and skin renderer; no rendering-framework replacement.

## Validation
Review every remaining route using isolated synthetic IPC data, including empty/error/loading states,
wide and compact windows, collapsed sidebar, command palette, menus/modals, reduced motion and 3D off.
Run typecheck, lint, JavaScript tests, Rust tests, full build and core/UI smoke.
Record screenshots and limitations honestly; do not claim live installs or authentication from mocks.
Preserve all existing dirty workspace changes; no commits, publishing or real user-data changes.
