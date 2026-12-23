import { useEffect, useRef, type ReactNode } from "react";
import { usePresenceVisible } from "./Presence";

/** Native modal semantics provide focus containment and make the background inert. */
export function ModalFrame({ label, onClose, children, dismissOnBackdrop = false }: { label: string; onClose: () => void; children: ReactNode; dismissOnBackdrop?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  const visible = usePresenceVisible();
  useEffect(() => {
    if (ref.current) ref.current.inert = !visible;
  }, [visible]);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const dialog = ref.current;
    dialog?.showModal();
    return () => {
      dialog?.close();
      previous?.focus();
    };
  }, []);
  return (
    <dialog ref={ref} className="yz-modal-frame" data-visible={visible} aria-label={label}
      onCancel={(event) => { event.preventDefault(); onClose(); }}
      onMouseDown={(event) => { if (dismissOnBackdrop && event.target === event.currentTarget) onClose(); }}>
      {children}
    </dialog>
  );
}
