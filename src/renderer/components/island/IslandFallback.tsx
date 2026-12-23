/**
 * High-quality static visual shared by both the animated hero and its fallback.
 * Uses the user-supplied Minecraft reference as a still backdrop; all movement
 * in IslandHero is drawn live on canvas (not a GIF or a video).
 *
 * By intentionally sharing the same backdrop, disabling 3D effects or losing
 * WebGL no longer swaps in a completely different, low-detail cartoon island.
 */
export function CinematicForestBackdrop() {
  return (
    <>
      <img
        src="./noxara-cinematic-forest.jpg"
        className="yz-cinematic-forest__image"
        alt=""
        draggable={false}
        aria-hidden="true"
      />
      <div className="yz-cinematic-forest__atmosphere" aria-hidden="true" />
      <div className="yz-cinematic-forest__mist yz-cinematic-forest__mist--far" aria-hidden="true" />
      <div className="yz-cinematic-forest__mist yz-cinematic-forest__mist--near" aria-hidden="true" />
      <div className="yz-cinematic-forest__vignette" aria-hidden="true" />
    </>
  );
}

/** Visible when animations/3D are disabled or lazy loading is pending. */
export function IslandFallback() {
  return (
    <div className="yz-cinematic-forest yz-cinematic-forest--static yz-island-fallback" aria-hidden="true">
      <CinematicForestBackdrop />
    </div>
  );
}
