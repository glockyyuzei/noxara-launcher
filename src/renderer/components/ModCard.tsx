import { Download, Users, CheckCircle2 } from "lucide-react";
import { useState } from "react";
import type { ModrinthSearchHit } from "@shared/types/ipc";

function formatCount(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n);
}

export function ModCard({
  mod,
  installed,
  installing,
  onInstall,
  onOpen,
}: {
  mod: ModrinthSearchHit;
  installed: boolean;
  installing: boolean;
  onInstall: () => void;
  onOpen: () => void;
}) {
  const [imgFailed, setImgFailed] = useState(false);
  return (
    <article className="yz-card yz-tile p-4 flex flex-wrap sm:flex-nowrap gap-4">
      <button
        onClick={onOpen}
        aria-label={`View ${mod.title}`}
        className="shrink-0 w-12 h-12 rounded-md bg-noxara-elevated overflow-hidden yz-focus-ring"
      >
        {mod.iconUrl && !imgFailed ? (
          <img src={mod.iconUrl} alt="" className="yz-content-logo w-full h-full object-cover" onError={() => setImgFailed(true)} />
        ) : (
          <div className="w-full h-full flex items-center justify-center text-noxara-muted text-xs font-semibold">
            {mod.title.slice(0, 1).toUpperCase()}
          </div>
        )}
      </button>

      <div className="min-w-0 flex-1">
        <button onClick={onOpen} className="yz-content-open w-full yz-focus-ring rounded">
          <h3 className="text-base font-semibold text-noxara-text truncate">{mod.title}</h3>
          <p className="text-sm text-noxara-muted mt-1 line-clamp-2">{mod.description}</p>
        </button>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-3 text-xs text-noxara-muted">
          {mod.author && <span className="truncate">by {mod.author}</span>}
          <span className="flex items-center gap-1">
            <Download size={12} /> {formatCount(mod.downloads)}
          </span>
          <span className="flex items-center gap-1">
            <Users size={12} /> {formatCount(mod.follows)}
          </span>
          {mod.loaders.slice(0, 2).map((l) => (
            <span key={l} className="capitalize">
              {l}
            </span>
          ))}
        </div>
      </div>

      <div className="shrink-0 self-center">
        {installed ? (
          <span className="flex items-center gap-1.5 text-xs text-noxara-success font-medium px-3 py-1.5">
            <CheckCircle2 size={14} /> Installed
          </span>
        ) : (
          <button onClick={onInstall} disabled={installing} className="yz-btn-secondary text-xs px-3 py-1.5">
            {installing ? "Installing…" : "Install"}
          </button>
        )}
      </div>
    </article>
  );
}
