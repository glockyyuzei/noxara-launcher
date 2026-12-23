import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Search, X, Boxes, Home, Settings, UserRound, Coffee, Puzzle, Package, Image, Sparkles, Download, Play, Plus, Shirt, Flag, HardDrive } from "lucide-react";
import type { AccountRecord, InstanceRecord } from "@shared/types/ipc";
import { loaderDisplayName } from "../lib/loaders";
import { launchInstance, useLaunchStore } from "../stores/useLaunchStore";
import { toast } from "../stores/useToastStore";
import { friendlyErrorMessage } from "../lib/coreErrors";
import { ModalFrame } from "./ModalFrame";
import { Presence, usePresenceVisible } from "./Presence";

const PAGES = [
  { to: "/", label: "Home", icon: Home },
  { to: "/instances", label: "Instances", icon: Boxes },
  { to: "/mods", label: "Browse Mods", icon: Puzzle },
  { to: "/modpacks", label: "Modpacks", icon: Package },
  { to: "/resourcepacks", label: "Resource Packs", icon: Image },
  { to: "/shaders", label: "Shaders", icon: Sparkles },
  { to: "/accounts", label: "Accounts", icon: UserRound },
  { to: "/wardrobe", label: "Wardrobe", icon: Flag },
  { to: "/skins", label: "Skins", icon: Shirt },
  { to: "/java", label: "Manage Java", icon: Coffee },
  { to: "/downloads", label: "Downloads", icon: Download },
  { to: "/storage", label: "Storage", icon: HardDrive },
  { to: "/settings", label: "Settings", icon: Settings },
];

export function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  return <Presence open={open}><PaletteContent onClose={onClose} /></Presence>;
}

function PaletteContent({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const [instances, setInstances] = useState<InstanceRecord[]>([]);
  const [accounts, setAccounts] = useState<AccountRecord[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const executing = useRef(false);
  const visible = usePresenceVisible();
  useEffect(() => {
    if (visible) {
      executing.current = false;
      inputRef.current?.focus();
    }
  }, [visible]);
  const running = useLaunchStore((s) => s.runningInstanceIds);
  useEffect(() => {
    let alive = true;
    inputRef.current?.focus();
    Promise.all([window.noxara.listInstances(), window.noxara.listAccounts()])
      .then(([items, users]) => { if (alive) { setInstances(items); setAccounts(users); } })
      .catch(() => { if (alive) setError("Some results couldn't load. Close and reopen search to retry."); });
    return () => { alive = false; };
  }, []);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    const match = (s: string) => !q || s.toLowerCase().includes(q);
    return [
      { key: "create", icon: Plus, title: "Create an instance", subtitle: "Action", action: () => navigate("/instances?create=1") },
      ...instances.filter((i) => !running.has(i.id)).map((i) => ({
        key: `launch:${i.id}`, icon: Play, title: `Launch ${i.name}`,
        subtitle: `${i.minecraftVersion} · ${loaderDisplayName(i.loader)}`,
        action: () => { void launchInstance(i.id).catch((e) => toast.error("Could not launch Minecraft", friendlyErrorMessage(e))); },
      })),
      ...PAGES.map((p) => ({ key: p.to, icon: p.icon, title: p.label, subtitle: "Navigate", action: () => navigate(p.to) })),
      ...instances.map((i) => ({
        key: i.id, icon: Boxes, title: i.name,
        subtitle: `Manage · ${i.minecraftVersion} · ${loaderDisplayName(i.loader)}`, action: () => navigate(`/instances/${i.id}`),
      })),
      ...accounts.map((a) => ({
        key: a.id, icon: UserRound, title: a.username,
        subtitle: a.kind === "microsoft" ? "Microsoft account" : "Offline profile", action: () => navigate("/accounts"),
      })),
    ].filter((r) => match(`${r.title} ${r.subtitle}`)).slice(0, 30);
  }, [query, instances, accounts, running, navigate]);
  useEffect(() => { setActiveIndex(0); }, [query]);
  useEffect(() => {
    listRef.current?.querySelector(`[data-index="${activeIndex}"]`)?.scrollIntoView({ block: "nearest" });
  }, [activeIndex]);
  const execute = (index: number) => {
    if (executing.current) return;
    const result = results[index];
    if (!result) return;
    executing.current = true;
    onClose();
    result.action();
  };
  return (
    <ModalFrame label="Search launcher" onClose={onClose} dismissOnBackdrop>
      <div className="yz-card w-full max-w-xl overflow-hidden">
        <div className="flex items-center gap-3 px-5 py-4 border-b border-noxara-border">
          <Search size={17} className="text-noxara-muted shrink-0" />
          <input ref={inputRef} autoFocus value={query} onChange={(e) => setQuery(e.target.value)}
            aria-label="Search commands, instances and accounts" role="combobox" aria-expanded="true"
            aria-controls="launcher-commands" aria-autocomplete="list"
            aria-activedescendant={results[activeIndex] ? `command-${activeIndex}` : undefined}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") { e.preventDefault(); setActiveIndex((i) => Math.max(0, Math.min(results.length - 1, i + 1))); }
              if (e.key === "ArrowUp") { e.preventDefault(); setActiveIndex((i) => Math.max(0, i - 1)); }
              if (e.key === "Enter") { e.preventDefault(); if (!e.repeat) execute(activeIndex); }
            }}
            placeholder="What would you like to do?"
            className="min-w-0 flex-1 bg-transparent outline-none text-sm text-noxara-text placeholder:text-noxara-muted" />
          <button onClick={onClose} aria-label="Close search" className="yz-icon-btn"><X size={14} /></button>
        </div>
        {error && <p role="status" className="px-5 py-2 text-xs text-noxara-muted">{error}</p>}
        <div ref={listRef} id="launcher-commands" role="listbox" aria-label="Commands" className="max-h-80 overflow-y-auto p-2">
          {results.length === 0 ? <p className="px-4 py-8 text-sm text-noxara-muted text-center">No matching commands or instances.</p>
            : results.map((r, index) => {
              const Icon = r.icon;
              return <button key={r.key} id={`command-${index}`} data-index={index} role="option" aria-selected={index === activeIndex}
                onClick={() => execute(index)} onMouseEnter={() => setActiveIndex(index)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 text-left rounded ${index === activeIndex ? "bg-noxara-elevated" : ""}`}>
                <Icon size={15} className="text-noxara-muted shrink-0" />
                <span className="min-w-0 flex-1"><span className="block text-sm truncate">{r.title}</span>
                  <span className="block text-xs text-noxara-muted truncate">{r.subtitle}</span></span>
                {index === activeIndex && <span className="yz-kbd">↵</span>}
              </button>;
            })}
        </div>
        <div className="px-5 py-3 border-t border-noxara-border text-xs text-noxara-muted flex gap-4">
          <span>↑↓ Navigate</span><span>↵ Select</span><span className="ml-auto">Esc Close</span>
        </div>
      </div>
    </ModalFrame>
  );
}
