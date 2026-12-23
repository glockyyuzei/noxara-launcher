import { useEffect, useState } from "react";
import { motionAllowed } from "../lib/motion";
import { createPortal } from "react-dom";
import { CheckCircle2, AlertTriangle, Info, X } from "lucide-react";
import { useToastStore, type ToastItem } from "../stores/useToastStore";

const ICONS: Record<ToastItem["variant"], typeof CheckCircle2> = {
  success: CheckCircle2,
  error: AlertTriangle,
  info: Info,
};

const ACCENTS: Record<ToastItem["variant"], string> = {
  success: "text-noxara-success border-noxara-success/30",
  error: "text-noxara-error border-noxara-error/30",
  info: "text-noxara-subtle border-noxara-border-strong",
};

function Toast({ item }: { item: ToastItem }) {
  const dismiss = useToastStore((s) => s.dismiss);
  const [exiting, setExiting] = useState(false);
  const Icon = ICONS[item.variant];

  useEffect(() => {
    const t = setTimeout(() => setExiting(true), 4200);
    return () => clearTimeout(t);
  }, [item.id, dismiss]);
  useEffect(() => {
    if (!exiting) return;
    const timer = setTimeout(() => dismiss(item.id), motionAllowed() ? 220 : 0);
    return () => clearTimeout(timer);
  }, [exiting, item.id, dismiss]);

  return (
    <div
      role="status"
      data-exiting={exiting}
      className={`yz-card ${ACCENTS[item.variant]} w-80 max-w-[90vw] px-3.5 py-3 flex items-start gap-2.5 animate-toast-in`}
    >
      <Icon size={17} className="shrink-0 mt-0.5" />
      <div className="min-w-0 flex-1">
        <div className="text-sm font-medium text-noxara-text leading-snug">{item.title}</div>
        {item.description && (
          <div className="text-xs text-noxara-muted mt-0.5 leading-snug">{item.description}</div>
        )}
      </div>
      <button
        onClick={() => setExiting(true)}
        aria-label="Dismiss notification"
        className="shrink-0 text-noxara-muted hover:text-noxara-text transition-colors duration-150 rounded p-0.5 hover:bg-noxara-elevated"
      >
        <X size={14} />
      </button>
    </div>
  );
}

export function ToastContainer() {
  const toasts = useToastStore((s) => s.toasts);
  const [modalHost, setModalHost] = useState<HTMLDialogElement | null>(null);
  useEffect(() => {
    // Native dialogs live above normal z-index layers. Keep notifications visible
    // while an install/sign-in dialog is open, then return them to the app layer.
    const updateHost = () => setModalHost(Array.from(document.querySelectorAll<HTMLDialogElement>("dialog[open]")).at(-1) ?? null);
    const observer = new MutationObserver(updateHost);
    observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["open"] });
    updateHost();
    return () => observer.disconnect();
  }, []);
  if (toasts.length === 0) return null;

  const content = (
    <div className="fixed bottom-4 right-4 z-[100] flex flex-col gap-2 pointer-events-none">
      {toasts.map((t) => (
        <div key={t.id} className="pointer-events-auto">
          <Toast item={t} />
        </div>
      ))}
    </div>
  );
  return modalHost ? createPortal(content, modalHost) : content;
}
