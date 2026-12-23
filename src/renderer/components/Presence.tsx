import { createContext, useContext, useRef, type ReactNode } from "react";
import { usePresence } from "../lib/usePresence";

const Visibility = createContext(true);
export const usePresenceVisible = () => useContext(Visibility);

/** Retains the last open children so null data during closing cannot break a dialog. */
export function Presence({ open, children }: { open: boolean; children: ReactNode }) {
  const { mounted, visible } = usePresence(open);
  const lastChildren = useRef(children);
  if (open) lastChildren.current = children;
  if (!mounted) return null;
  return <Visibility.Provider value={visible}>{lastChildren.current}</Visibility.Provider>;
}
