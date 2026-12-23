import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Minus, Square, Copy, X, Search } from "lucide-react";
import { Tooltip } from "../components/Tooltip";
import { BrandMark } from "../components/BrandMark";
import { useNoxaraStore } from "../stores/useNoxaraStore";
import { AccountSelector } from "../components/AccountSelector";

export function TitleBar({ onOpenSearch }: { onOpenSearch?: () => void }) {
  const [maximized, setMaximized] = useState(false);
  const { account, load } = useNoxaraStore();
  // Opening the launcher counts as a day: this also collects the Astrals.
  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    let active = true;
    window.noxara.windowIsMaximized().then((value) => {
      if (active) setMaximized(value);
    }).catch(() => undefined);
    const off = window.noxara.onWindowStateChanged(setMaximized);
    return () => {
      active = false;
      off();
    };
  }, []);
  return (
    <div className="yz-titlebar flex items-center bg-noxara-black border-b border-noxara-border titlebar-drag select-none shrink-0">
      <Link
        to="/"
        aria-label="Noxara Launcher home"
        className="flex items-center gap-3 text-noxara-text titlebar-no-drag yz-focus-ring rounded px-1 py-1"
      >
        <BrandMark />
        <span className="leading-none">
          <span className="yz-wordmark block">Noxara</span>
          <span className="mt-1 block text-[10px] uppercase tracking-[0.34em] text-noxara-muted">
            Launcher
          </span>
        </span>
      </Link>

      <div className="flex flex-1 justify-center titlebar-no-drag">
        <button
          onClick={onOpenSearch}
          className="yz-titlebar-search yz-focus-ring"
          aria-label="Search instances, mods, and modpacks"
        >
          <Search size={15} className="shrink-0" />
          <span className="min-w-0 flex-1 truncate">Search instances, mods, modpacks…</span>
          <span className="flex shrink-0 items-center gap-1" aria-hidden="true">
            <span className="yz-kbd">Ctrl</span>
            <span className="yz-kbd">K</span>
          </span>
        </button>
      </div>

      <div className="flex items-center gap-2 titlebar-no-drag">
        {account && (
          <Link to="/accounts" aria-label={`${account.astrals} Astrals, day ${account.streak} in a row`} title={`Day ${account.streak} in a row`} className="flex items-center gap-1.5 rounded px-2 py-1.5 text-sm font-semibold tabular-nums text-noxara-text hover:bg-noxara-elevated yz-focus-ring">
            <svg viewBox="0 0 24 24" width="13" height="13" aria-hidden="true"><path fill="currentColor" d="M12 1.8c.9 6 3.3 8.9 10.2 10.2-6.9 1.3-9.3 4.2-10.2 10.2-.9-6-3.3-8.9-10.2-10.2C8.7 10.7 11.1 7.8 12 1.8Z" /></svg>
            {account.astrals.toLocaleString("en-US")}
          </Link>
        )}
        <AccountSelector collapsed={false} variant="titlebar" />
        <div className="mx-1 h-6 w-px bg-noxara-border" aria-hidden="true" />
        <div className="yz-titlebar-controls flex">
          <Tooltip label="Minimize" side="bottom" delay={600}>
            <button
              onClick={() => window.noxara.windowMinimize()}
              className="flex items-center justify-center"
              aria-label="Minimize"
            >
              <Minus size={14} />
            </button>
          </Tooltip>
          <Tooltip label={maximized ? "Restore" : "Maximize"} side="bottom" delay={600}>
            <button
              onClick={() => window.noxara.windowMaximize()}
              className="flex items-center justify-center"
              aria-label={maximized ? "Restore window" : "Maximize window"}
            >
              {maximized ? <Copy size={11} /> : <Square size={11} />}
            </button>
          </Tooltip>
          <Tooltip label="Close" side="bottom" delay={600}>
            <button
              onClick={() => window.noxara.windowClose()}
              className="yz-window-close flex items-center justify-center"
              aria-label="Close"
            >
              <X size={14} />
            </button>
          </Tooltip>
        </div>
      </div>
    </div>
  );
}
