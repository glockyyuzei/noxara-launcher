import { useEffect, useState } from "react";

/**
 * Reads the `noxara-no-3d` class that applyAppearance() owns. The class is applied
 * asynchronously on startup and re-applied whenever settings are saved, so we observe
 * the root element instead of reading the settings once (which would go stale).
 */
export function use3dEnabled(): boolean {
  const [enabled, setEnabled] = useState(
    () => !document.documentElement.classList.contains("noxara-no-3d")
  );

  useEffect(() => {
    const sync = () =>
      setEnabled(!document.documentElement.classList.contains("noxara-no-3d"));
    const observer = new MutationObserver(sync);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    window.addEventListener("noxara:settings-applied", sync);
    sync();
    return () => {
      observer.disconnect();
      window.removeEventListener("noxara:settings-applied", sync);
    };
  }, []);

  return enabled;
}
