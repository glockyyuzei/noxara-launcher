import { useEffect, useState } from "react";
import { motionAllowed } from "./motion";

/** Keep exiting content alive briefly; reopening cancels the pending removal. */
export function usePresence(open: boolean, durationMs = 220) {
  const [mounted, setMounted] = useState(open);
  useEffect(() => {
    if (open) {
      setMounted(true);
      return;
    }
    if (!motionAllowed()) {
      setMounted(false);
      return;
    }
    const timer = window.setTimeout(() => setMounted(false), durationMs);
    return () => window.clearTimeout(timer);
  }, [open, durationMs]);
  return { mounted: open || mounted, visible: open };
}
