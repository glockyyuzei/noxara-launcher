# Noxara artwork

The original Noxara N-mark artwork is restored from the tracked assets introduced
in Git history (`e708b88`, with later icon fixes). The originals were still present
and unchanged when the branding was restored.

- `icon.ico`: Windows app and installer icon.
- `noxara.icns`: macOS app icon.
- `noxara-icon.png`: Linux, window, tray, renderer logo and favicon master.
- `noxara-icon-1024.png`: high-resolution original.
- `src/renderer/public/noxara_banner.png`: original grayscale hero artwork.

`npm run build:assets` copies the PNG master to the renderer public directory and
removes only the four generated placeholder icon outputs from the previous build.
It does not redraw or overwrite the originals. The root design-reference image
is not a public asset and must never be copied into the renderer or installer.
