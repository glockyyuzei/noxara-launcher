# Noxara reference-led visual design

Primary specification: `design-references/noxara-ui-reference.png`, visually inspected in-session.

## Composition
Keep the existing sidebar and title bar destinations, search shortcut, account selector and native window controls. The home content uses a wide left column and narrower right column:

```
sidebar | search / account / window controls
        | island hero + launch/select | player profile
        | your instance cards        | downloads
        | existing secondary actions and recent instances
```

Below compact desktop widths the right column stacks beneath the primary content. Existing continue/recent/favorite features remain reachable.

## Tokens
- Near-black: #0c1112
- Charcoal: #151c1d
- Raised glass: #1c2526
- Border: #344142
- Text: #edf3f2
- Mint: #70e3bd

Use local Segoe UI display weights and system UI body text; no remote font requests. Labels use restrained tracking and transfer numbers use tabular figures. Rounded 12–20px panels replace the current zero-radius design. White primary launch button and quiet mint statuses follow the reference.

## Signature
A real lightweight block-built floating island: layered stone/earth, grass rim, branching voxel trees, ruined stone portal with mint light, small floating fragments and a thin waterfall. Perspective camera, gentle rotation/parallax and keyboard-accessible viewpoint. No reference-image background or enormous textures.

## Functional integration
- Hero selects a real instance and invokes the existing launch store.
- Cards retain favorite, launch/stop and details, with folder access through existing IPC.
- Player card uses the active account and existing skin renderer/service; no invented authenticated state.
- Downloads use real activity records; unknown progress is indeterminate.
- Existing settings persistence owns the 3D preference. No migration needed for a defaulted JSON setting.

## Performance and accessibility
Lazy scene loading; reuse existing Three.js skin code. Prefer existing Three.js unless React Three Fiber adds necessary functionality; avoid a second skin implementation. Cap DPR, share geometry/materials, dispose resources, pause when hidden or games run, respect reduced motion. Provide an accessible static scene fallback and visible keyboard focus. Preserve all skin animation modes, classic/slim and second layers.

## Verification
Core checks must pass first. Then typecheck, lint, tests and production build; exercise window layout and scene fallback using an isolated renderer fixture if supported. Screenshots must contain synthetic fixture accounts only and be labeled as such. Actual account login and Minecraft compatibility remain separate integration checks.
