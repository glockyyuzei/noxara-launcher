const systemReduced = window.matchMedia("(prefers-reduced-motion: reduce)");

/** The one place that decides if things may move. Same rule as index.css: "Reduced" is
 * always off, "Full" wins over Windows, and "System" follows Windows. */
export function motionAllowed(): boolean {
  const root = document.documentElement;
  if (root.classList.contains("noxara-no-anim")) return false;
  return root.dataset.motion === "full" || !systemReduced.matches;
}

/** Runs the callback when the launcher setting or the Windows setting changes. */
export function onMotionChange(callback: () => void): () => void {
  const observer = new MutationObserver(callback);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class", "data-motion"] });
  systemReduced.addEventListener("change", callback);
  return () => {
    observer.disconnect();
    systemReduced.removeEventListener("change", callback);
  };
}
