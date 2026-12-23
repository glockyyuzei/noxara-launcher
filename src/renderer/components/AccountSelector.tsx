import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ChevronDown, ChevronUp, Plus, Settings, Check } from "lucide-react";
import { useAccountStore } from "../stores/useAccountStore";
import { useNoxaraStore } from "../stores/useNoxaraStore";
import type { AccountRecord } from "@shared/types/ipc";
import { AccountAvatar } from "./AccountAvatar";
import { toast } from "../stores/useToastStore";
import { usePresence } from "../lib/usePresence";

function kindLabel(account: AccountRecord, noxara: string | undefined) {
  return account.kind === "microsoft" ? "Microsoft Account" : account.username === noxara ? "Noxara Account" : "Offline Account";
}

export function AccountSelector({
  collapsed,
  variant = "sidebar",
}: {
  collapsed: boolean;
  /** `titlebar` renders a compact, borderless chip with a downward menu. */
  variant?: "sidebar" | "titlebar";
}) {
  const { accounts, loading, hasLoaded, refresh, switchAccount } = useAccountStore();
  const noxara = useNoxaraStore((s) => s.account?.name);
  const [open, setOpen] = useState(false);
  const presence = usePresence(open);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const navigate = useNavigate();
  const compact = variant === "titlebar";

  useEffect(() => {
    if (!hasLoaded) refresh();
  }, [hasLoaded, refresh]);

  useEffect(() => {
    function onClickOutside(e: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    }
    function onEscape(e: KeyboardEvent) {
      if (e.key === "Escape" && rootRef.current?.contains(document.activeElement)) {
        setOpen(false);
        triggerRef.current?.focus();
      }
    }
    document.addEventListener("mousedown", onClickOutside);
    document.addEventListener("keydown", onEscape);
    return () => {
      document.removeEventListener("mousedown", onClickOutside);
      document.removeEventListener("keydown", onEscape);
    };
  }, []);

  const active = accounts.find((a) => a.isActive) ?? null;
  const Chevron = compact ? ChevronDown : ChevronUp;

  async function handleSwitch(id: string, username: string) {
    if (id === active?.id) {
      setOpen(false);
      return;
    }
    try {
      await switchAccount(id);
      toast.success("Account switched", `Now playing as ${username}`);
    } catch (e) {
      toast.error("Couldn't switch account", e instanceof Error ? e.message : undefined);
    }
    setOpen(false);
  }

  return (
    <div ref={rootRef} className="relative">
      {presence.mounted && (
        <div
          role="menu"
          data-exiting={!presence.visible}
          aria-hidden={!presence.visible}
          onKeyDown={(event) => {
            const items = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>("button"));
            const index = items.indexOf(document.activeElement as HTMLButtonElement);
            if (event.key === "ArrowDown" || event.key === "ArrowUp") {
              event.preventDefault();
              items[(index + (event.key === "ArrowDown" ? 1 : -1) + items.length) % items.length]?.focus();
            }
          }}
          className={`absolute w-72 yz-card p-3 animate-dropdown-in z-50 ${
            compact
              ? "top-full right-0 mt-2 origin-top-right"
              : "bottom-full left-0 mb-3 origin-bottom-left"
          }`}
        >
          <div className="px-2.5 py-1.5 yz-label">Accounts</div>

          {loading && !hasLoaded ? (
            <div className="space-y-1.5 p-1.5">
              <div className="yz-skeleton h-10 rounded" />
              <div className="yz-skeleton h-10 rounded" />
            </div>
          ) : accounts.length === 0 ? (
            <div className="px-2.5 py-3 text-xs text-noxara-muted">No accounts yet.</div>
          ) : (
            <div className="max-h-64 overflow-y-auto space-y-0.5">
              {accounts.map((a) => (
                <button
                  key={a.id}
                  role="menuitemradio"
                  aria-checked={a.isActive}
                  onClick={() => handleSwitch(a.id, a.username)}
                  className={`w-full flex items-center gap-2.5 rounded px-2 py-2 text-left transition-colors duration-150 yz-focus-ring ${
                    a.isActive ? "bg-noxara-elevated" : "hover:bg-noxara-surface"
                  }`}
                >
                  <AccountAvatar account={a} size={28} />
                  <div className="min-w-0 flex-1">
                    <div className="text-sm truncate text-noxara-text">{a.username}</div>
                    <div className="text-xs text-noxara-muted truncate">{kindLabel(a, noxara)}</div>
                  </div>
                  {a.isActive && <Check size={15} className="text-noxara-mint shrink-0" />}
                </button>
              ))}
            </div>
          )}

          <div className="border-t border-noxara-border mt-1.5 pt-1.5 space-y-0.5">
            <button
              onClick={() => {
                setOpen(false);
                navigate("/accounts");
              }}
              className="w-full flex items-center gap-2.5 rounded px-2.5 py-2 text-sm text-noxara-subtle hover:text-noxara-text hover:bg-noxara-surface transition-colors duration-150 yz-focus-ring"
            >
              <Plus size={15} /> Add Account
            </button>
            <button
              onClick={() => {
                setOpen(false);
                navigate("/accounts");
              }}
              className="w-full flex items-center gap-2.5 rounded px-2.5 py-2 text-sm text-noxara-subtle hover:text-noxara-text hover:bg-noxara-surface transition-colors duration-150 yz-focus-ring"
            >
              <Settings size={15} /> Manage Accounts
            </button>
          </div>
        </div>
      )}

      <button
        ref={triggerRef}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown") {
            event.preventDefault();
            setOpen(true);
            requestAnimationFrame(() => rootRef.current?.querySelector<HTMLButtonElement>('[role="menu"] button')?.focus());
          }
        }}
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={active ? `Switch account, currently ${active.username}` : "Choose an account"}
        className={`flex items-center gap-2.5 yz-focus-ring ${
          compact
            ? "px-2 py-1.5 rounded-full border-transparent bg-transparent hover:bg-noxara-elevated"
            : "w-full px-2 py-2 bg-noxara-surface border border-noxara-border-strong"
        }`}
      >
        {!hasLoaded ? (
          <>
            <div className="yz-skeleton w-8 h-8 rounded-full shrink-0" />
            {!collapsed && <div className="yz-skeleton h-8 flex-1 rounded" />}
          </>
        ) : (
          <>
            <AccountAvatar account={active} size={compact ? 30 : 32} className={compact ? "!rounded-full" : ""} />
            {!collapsed && (
              <>
                <div className="min-w-0 flex-1 text-left">
                  <div className="text-sm truncate text-noxara-text">
                    {active ? active.username : "No account"}
                  </div>
                  {!compact && (
                    <div className="text-xs text-noxara-muted truncate">
                      {active ? kindLabel(active, noxara) : "Add an account"}
                    </div>
                  )}
                </div>
                <Chevron
                  size={15}
                  className={`text-noxara-muted shrink-0 transition-transform duration-150 ${open ? "rotate-180" : ""}`}
                />
              </>
            )}
          </>
        )}
      </button>
    </div>
  );
}
