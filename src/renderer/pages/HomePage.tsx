import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  Boxes,
  Clock,
  FolderOpen,
  Gamepad2,
  HardDrive,
  Image,
  Layers,
  Loader2,
  Package,
  Play,
  Plus,
  Puzzle,
  Settings2,
  Shirt,
  Flag,
  Sparkles,
  Star,
  X,
} from "lucide-react";
import type { InstanceRecord, InstanceState, LaunchMode } from "@shared/types/ipc";
import { clientProblem } from "@shared/constants/client";
import { timeAgo } from "../utils/format";
import { InstanceCover } from "../components/InstanceCover";
import { LaunchBlock, launchBlockEvents } from "../components/LaunchBlock";
import { IslandFallback } from "../components/island/IslandFallback";
import { EmptyState } from "../components/EmptyState";
import { ModalFrame } from "../components/ModalFrame";
import { Presence } from "../components/Presence";
import { useAccountStore } from "../stores/useAccountStore";
import { launchInstance, useLaunchStore } from "../stores/useLaunchStore";
import { useInstanceState } from "../stores/useInstanceState";
import { friendlyErrorMessage } from "../lib/coreErrors";
import { toggleInstanceFavorite } from "../lib/instanceFavorites";
import { use3dEnabled } from "../lib/use3dEnabled";
import { toast } from "../stores/useToastStore";
import { DownloadsPanel } from "./home/DownloadsPanel";
import { ProfileCard } from "./home/ProfileCard";

// Load the lightweight cinematic Canvas 2D hero only when Home renders.
const IslandHero = lazy(() => import("../components/island/IslandHero"));

function loaderLabel(loader: InstanceRecord["loader"]): string {
  if (loader === "vanilla") return "Vanilla";
  return loader === "neoforge" ? "NeoForge" : loader === "quilt" ? "Quilt" : loader.charAt(0).toUpperCase() + loader.slice(1);
}


type StatusTone = "ready" | "idle" | "busy" | "error";

function statusOf(state: InstanceState, lastPlayedAt: string | null): { label: string; tone: StatusTone } {
  switch (state) {
    case "RUNNING":
      return { label: "Playing", tone: "ready" };
    case "STOPPING":
      return { label: "Stopping", tone: "busy" };
    case "LAUNCHING":
      return { label: "Launching", tone: "busy" };
    case "DOWNLOADING":
      return { label: "Downloading", tone: "busy" };
    case "INSTALLING":
      return { label: "Installing", tone: "busy" };
    case "CREATING":
      return { label: "Preparing", tone: "busy" };
    case "CRASHED":
      return { label: "Crashed", tone: "error" };
    case "ERROR":
      return { label: "Needs attention", tone: "error" };
    default:
      return lastPlayedAt ? { label: "Ready", tone: "ready" } : { label: "Not played", tone: "idle" };
  }
}

function isBusy(state: InstanceState): boolean {
  return state === "LAUNCHING" || state === "DOWNLOADING" || state === "INSTALLING" || state === "CREATING";
}

function byRecency(a: InstanceRecord, b: InstanceRecord): number {
  const at = a.lastPlayedAt ? new Date(a.lastPlayedAt).getTime() : -1;
  const bt = b.lastPlayedAt ? new Date(b.lastPlayedAt).getTime() : -1;
  if (at !== bt) return bt - at;
  return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
}

/* -------------------------------------------------------------------------- */
/* Hero                                                                        */
/* -------------------------------------------------------------------------- */

function HeroPanel({
  instances,
  selectedId,
  onSelect,
  greeting,
  accountName,
  anyRunning,
  onMode,
}: {
  instances: InstanceRecord[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onMode: (instance: InstanceRecord, mode: LaunchMode) => void;
  greeting: string;
  accountName: string | null;
  anyRunning: boolean;
}) {
  const selected = instances.find((i) => i.id === selectedId) ?? null;
  const state = useInstanceState(selected?.id ?? "");
  const kill = useLaunchStore((s) => s.kill);
  const running = state === "RUNNING" || state === "STOPPING";
  const launching = isBusy(state);
  const heroMotion = use3dEnabled();
  const problem = selected ? clientProblem(selected) : null;
  const mode: LaunchMode = !problem && selected?.launchMode === "client" ? "client" : "standard";

  async function handlePrimary() {
    if (!selected) return;
    try {
      if (running) {
        await kill(selected.id);
        toast.success("Instance stopped");
      } else {
        await launchInstance(selected.id);
      }
    } catch (e) {
      toast.error(
        running ? "Couldn't stop instance" : "Could not launch Minecraft",
        friendlyErrorMessage(e)
      );
    }
  }

  return (
    <section className="yz-hero-panel" aria-label="Launch your next adventure">
      <div className="yz-hero-scene">
        {heroMotion ? (
          <Suspense fallback={<IslandFallback />}>
            <IslandHero paused={anyRunning} />
          </Suspense>
        ) : (
          <IslandFallback />
        )}
      </div>
      <div className="yz-hero-veil" aria-hidden="true" />

      <div className="yz-hero-content">
        <p className="yz-eyebrow">
          <span className="yz-eyebrow-dash" aria-hidden="true" />
          {greeting}
          {accountName ? `, ${accountName}` : ""}
        </p>
        <h1 className="yz-display">
          Your world.
          <br />
          Your way.
        </h1>
        <p className="max-w-sm text-sm text-noxara-subtle">
          Launch into your next adventure.
        </p>

        <div className="yz-hero-actions">
          {selected ? (
            <>
              <button
                onClick={handlePrimary}
                disabled={launching}
                className="yz-launch-btn"
                {...launchBlockEvents}
                aria-label={running ? `Stop ${selected.name}` : `Launch ${selected.name}`}
              >
                <LaunchBlock>
                  {launching ? (
                    <Loader2 size={18} className="animate-spin" />
                  ) : running ? (
                    <X size={18} />
                  ) : (
                    <Play size={18} />
                  )}
                  {launching ? "Launching…" : running ? "Stop Game" : "Launch Game"}
                </LaunchBlock>
              </button>
              {instances.length > 1 ? (
                <select
                  className="yz-hero-select yz-focus-ring"
                  aria-label="Instance to launch"
                  value={selectedId ?? ""}
                  onChange={(event) => onSelect(event.target.value)}
                >
                  {instances.map((instance) => (
                    <option key={instance.id} value={instance.id}>
                      {instance.name} — {loaderLabel(instance.loader)} {instance.minecraftVersion}
                    </option>
                  ))}
                </select>
              ) : (
                <span className="yz-hero-hint">
                  {loaderLabel(selected.loader)} · Minecraft {selected.minecraftVersion}
                </span>
              )}
            </>
          ) : (
            <Link to="/instances" className="yz-launch-btn" {...launchBlockEvents}>
              <LaunchBlock><Plus size={18} /> Create Instance</LaunchBlock>
            </Link>
          )}
        </div>

        {selected && (
          <div className="yz-mode">
            <div role="group" aria-label="How to start Minecraft" className="yz-mode-switch" data-mode={mode}>
              {(["standard", "client"] as const).map((m) => (
                <button key={m} type="button" aria-pressed={mode === m} disabled={launching || running || (m === "client" && problem !== null)} onClick={() => onMode(selected, m)}>
                  {m === "standard" ? "Standard" : "Noxara Client"}
                </button>
              ))}
            </div>
            <span className="yz-mode-note">
              {problem ?? (mode === "client" ? "With speed mods, HUD, zoom and cloaks" : "Your instance as it is")}
            </span>
          </div>
        )}

        {selected && (
          <p className="yz-hero-hint">
            <Layers size={12} />
            {loaderLabel(selected.loader)}
            {selected.loaderVersion ? ` ${selected.loaderVersion}` : ""} · Minecraft {selected.minecraftVersion}
            <span className="text-noxara-border-strong">•</span>
            <Clock size={12} />
            {timeAgo(selected.lastPlayedAt)}
          </p>
        )}
      </div>
    </section>
  );
}

/* -------------------------------------------------------------------------- */
/* Instance card                                                               */
/* -------------------------------------------------------------------------- */

export function InstanceCard({
  instance,
  onFavorite,
}: {
  instance: InstanceRecord;
  onFavorite: (updated: InstanceRecord) => void;
}) {
  const state = useInstanceState(instance.id);
  const kill = useLaunchStore((s) => s.kill);
  const running = state === "RUNNING" || state === "STOPPING";
  const launching = isBusy(state);
  const status = statusOf(state, instance.lastPlayedAt);
  const [modCount, setModCount] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    window.noxara
      .listInstalledMods(instance.id)
      .then((mods) => {
        if (!cancelled) setModCount(mods.length);
      })
      .catch(() => {
        if (!cancelled) setModCount(null);
      });
    return () => {
      cancelled = true;
    };
  }, [instance.id]);

  async function handlePlay() {
    try {
      await launchInstance(instance.id);
    } catch (e) {
      toast.error("Could not launch Minecraft", friendlyErrorMessage(e));
    }
  }
  async function handleStop() {
    try {
      await kill(instance.id);
    } catch (e) {
      toast.error("Couldn't stop instance", e instanceof Error ? e.message : undefined);
    }
  }
  async function handleFolder() {
    try {
      await window.noxara.openInstanceFolder(instance.id);
    } catch (e) {
      toast.error("Couldn't open the instance folder", e instanceof Error ? e.message : undefined);
    }
  }

  return (
    <article className="yz-instance-card group">
      <div className="relative">
      <Link to={`/instances/${instance.id}`} aria-label={`Open ${instance.name}`} className="absolute inset-0 z-10 yz-focus-ring" />
        <div className="yz-instance-art">
          <InstanceCover
            seed={instance.id}
            className="h-full w-full"
            compact
            label={loaderLabel(instance.loader)}
          />
          <span className="absolute bottom-2.5 left-2.5 z-10 rounded-full border border-noxara-border/70 bg-noxara-black/70 px-2 py-0.5 text-[10px] font-medium text-noxara-subtle">
            MC {instance.minecraftVersion}
          </span>
          <button
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              toggleInstanceFavorite(instance)
                .then(onFavorite)
                .catch((error) => toast.error("Couldn't update favorite", friendlyErrorMessage(error)));
            }}
            aria-label={instance.favorite ? `Unfavorite ${instance.name}` : `Favorite ${instance.name}`}
            title={instance.favorite ? "Unfavorite" : "Favorite"}
            className={`absolute right-2.5 top-2.5 z-20 grid h-7 w-7 place-items-center rounded bg-noxara-black/70 ${
              instance.favorite ? "text-noxara-mint" : "text-noxara-muted hover:text-noxara-text"
            }`}
          >
            <Star size={12} fill={instance.favorite ? "currentColor" : "none"} />
          </button>
        </div>
        <div className="yz-instance-body">
          <h3 className="truncate text-sm font-semibold text-noxara-text group-hover:text-noxara-white">
            {instance.name}
          </h3>
          <p className="yz-instance-meta mt-1">
            <Gamepad2 size={12} />
            {loaderLabel(instance.loader)}
            <span className="text-noxara-border-strong">•</span>
            {instance.minecraftVersion}
          </p>
          <div className="mt-2.5 flex items-center justify-between gap-2">
            <span className="yz-status" data-tone={status.tone}>
              <span className="yz-status-dot" aria-hidden="true" />
              {status.label}
            </span>
            <span className="truncate text-[11px] text-noxara-muted">
              {modCount !== null ? `${modCount} mod${modCount === 1 ? "" : "s"}` : "Mods unavailable"}
            </span>
          </div>
        </div>
      </div>

      <div className="mt-auto flex items-center gap-1.5 border-t border-noxara-border/70 px-3 py-2.5">
        <button
          onClick={running ? handleStop : handlePlay}
          disabled={launching}
          className="yz-icon-btn yz-icon-btn-play"
          aria-label={running ? `Stop ${instance.name}` : `Play ${instance.name}`}
          title={running ? "Stop" : "Play"}
        >
          {launching ? (
            <Loader2 size={14} className="animate-spin" />
          ) : running ? (
            <X size={14} />
          ) : (
            <Play size={14} fill="currentColor" />
          )}
        </button>
        <button
          onClick={handleFolder}
          className="yz-icon-btn"
          aria-label={`Open ${instance.name} folder`}
          title="Open folder"
        >
          <FolderOpen size={14} />
        </button>
        <Link
          to={`/instances/${instance.id}`}
          className="yz-icon-btn"
          aria-label={`Manage ${instance.name}`}
          title="Manage instance"
        >
          <Settings2 size={14} />
        </Link>
        <span className="ml-auto truncate text-[11px] text-noxara-muted">
          {timeAgo(instance.lastPlayedAt)}
        </span>
      </div>
    </article>
  );
}

/* -------------------------------------------------------------------------- */
/* Shortcuts                                                                   */
/* -------------------------------------------------------------------------- */

const SHORTCUTS = [
  { to: "/instances", label: "Instances", icon: Boxes },
  { to: "/modpacks", label: "Modpacks", icon: Package },
  { to: "/mods", label: "Mods", icon: Puzzle },
  { to: "/resourcepacks", label: "Resource packs", icon: Image },
  { to: "/shaders", label: "Shaders", icon: Sparkles },
  { to: "/skins", label: "Skins", icon: Shirt },
  { to: "/wardrobe", label: "Wardrobe", icon: Flag },
  { to: "/storage", label: "Storage", icon: HardDrive },
] as const;

function Shortcuts() {
  return (
    <section className="yz-panel" aria-labelledby="yz-shortcuts-heading">
      <header className="yz-panel-head">
        <h2 id="yz-shortcuts-heading" className="yz-label">Shortcuts</h2>
      </header>
      <div className="grid grid-cols-2 gap-1 px-3 pb-3">
        {SHORTCUTS.map(({ to, label, icon: Icon }) => (
          <Link key={to} to={to} className="yz-shortcut yz-focus-ring">
            <Icon size={15} strokeWidth={1.8} className="shrink-0" />
            <span className="truncate">{label}</span>
          </Link>
        ))}
      </div>
    </section>
  );
}

/* -------------------------------------------------------------------------- */
/* Page                                                                        */
/* -------------------------------------------------------------------------- */

export default function HomePage() {
  const [instances, setInstances] = useState<InstanceRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);

  const { hasLoaded, refresh, activeAccount } = useAccountStore();
  const account = activeAccount();
  const anyRunning = useLaunchStore((s) => s.runningInstanceIds.size > 0);

  useEffect(() => {
    window.noxara
      .listInstances()
      .then((list) => {
        setInstances(list);
        setLoading(false);
      })
      .catch((e) => {
        setError(e instanceof Error ? e.message : "Failed to load instances");
        setLoading(false);
      });
    if (!hasLoaded) refresh();
  }, [hasLoaded, refresh]);

  const ordered = useMemo(() => [...instances].sort(byRecency), [instances]);
  const favorites = instances.filter((i) => i.favorite).length;

  // Keep the hero pointed at a real instance: the most recently played one by default,
  // and recover gracefully if the selected instance disappears.
  useEffect(() => {
    setSelectedId((current) => {
      if (instances.length === 0) return null;
      if (current && instances.some((i) => i.id === current)) return current;
      return [...instances].sort(byRecency)[0]?.id ?? null;
    });
  }, [instances]);

  const greeting = (() => {
    const h = new Date().getHours();
    if (h < 12) return "Good morning";
    if (h < 18) return "Good afternoon";
    return "Good evening";
  })();

  function reload() {
    setLoading(true);
    setError(null);
    window.noxara
      .listInstances()
      .then((list) => {
        setInstances(list);
        setLoading(false);
      })
      .catch((e) => {
        setError(e instanceof Error ? e.message : "Failed to load instances");
        setLoading(false);
      });
  }

  async function setMode(instance: InstanceRecord, launchMode: LaunchMode) {
    if (launchMode === "client") {
      const settings = await window.noxara.getSettings().catch(() => null);
      if (settings?.noxaraPlayers === null) setAsking(true);
    }
    if (instance.launchMode === launchMode) return;
    try {
      const updated = await window.noxara.updateInstance(instance.id, { launchMode });
      setInstances((list) => list.map((i) => (i.id === updated.id ? updated : i)));
    } catch (e) {
      toast.error("Couldn't change how it starts", friendlyErrorMessage(e));
    }
  }

  async function answerPlayers(noxaraPlayers: boolean) {
    setAsking(false);
    try {
      await window.noxara.setSettings({ noxaraPlayers });
    } catch (e) {
      toast.error("Couldn't save your answer", friendlyErrorMessage(e));
    }
  }

  if (loading) {
    return (
      <div className="w-full px-4 pb-8 pt-4 md:px-6">
        <div className="yz-home-layout">
          <div className="space-y-4">
            <div className="yz-skeleton h-[24rem] rounded-2xl" />
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {Array.from({ length: 3 }).map((_, i) => (
                <div key={i} className="yz-skeleton h-64 rounded-2xl" />
              ))}
            </div>
          </div>
          <div className="space-y-4">
            <div className="yz-skeleton h-80 rounded-2xl" />
            <div className="yz-skeleton h-40 rounded-2xl" />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full px-4 pb-8 pt-4 md:px-6">
      <Presence open={asking}>
        <ModalFrame label="Show other Noxara players?" onClose={() => setAsking(false)}>
          <div className="yz-card w-full max-w-md p-6 animate-modal-in">
            <h2 className="mb-3 text-base font-semibold">Show other Noxara players?</h2>
            <p className="mb-3 text-sm text-noxara-muted">On servers you see the Noxara icon next to their names and the cloaks they wear. They see yours too.</p>
            <p className="mb-5 text-sm text-noxara-muted">For this, the game tells the Noxara website which players are on your server. The server address itself is not sent, only a code made from it. You can change this in Settings.</p>
            <div className="flex justify-end gap-2">
              <button type="button" className="yz-btn-secondary" onClick={() => void answerPlayers(false)}>No</button>
              <button type="button" className="yz-btn-primary" onClick={() => void answerPlayers(true)}>Yes, show them</button>
            </div>
          </div>
        </ModalFrame>
      </Presence>
      <div className="yz-home-layout">
        <div className="min-w-0 space-y-5">
          <HeroPanel
            instances={ordered}
            selectedId={selectedId}
            onSelect={setSelectedId}
            greeting={greeting}
            accountName={account?.username ?? null}
            anyRunning={anyRunning}
            onMode={setMode}
          />

          {error && (
            <div className="yz-card flex items-center justify-between gap-3 border-noxara-error/40 bg-noxara-error/5 px-4 py-2.5 text-sm text-noxara-error">
              <span className="truncate">{error}</span>
              <button
                onClick={reload}
                className="shrink-0 text-xs text-noxara-error/80 underline underline-offset-2 hover:text-noxara-error"
              >
                Retry
              </button>
            </div>
          )}

          <section aria-labelledby="yz-instances-heading">
            <div className="mb-2.5 flex items-end justify-between gap-3">
              <div>
                <h2 id="yz-instances-heading" className="yz-label inline-flex items-center gap-2">
                  <Boxes size={14} /> Your Instances
                </h2>
                {instances.length > 0 && (
                  <p className="mt-1 text-[11px] text-noxara-muted">
                    {instances.length} instance{instances.length === 1 ? "" : "s"}
                    {favorites > 0 ? ` · ${favorites} favorite${favorites === 1 ? "" : "s"}` : ""}
                  </p>
                )}
              </div>
              <Link
                to="/instances"
                className="inline-flex items-center gap-1 text-[11px] text-noxara-muted transition-colors hover:text-noxara-text yz-focus-ring"
              >
                View All <ArrowRight size={11} />
              </Link>
            </div>

            {instances.length === 0 ? (
              <EmptyState
                icon={Boxes}
                title="No instances yet"
                description="Create your first instance to start playing Minecraft."
                action={
                  <Link to="/instances" className="yz-btn-primary inline-flex">
                    <Plus size={16} /> Create Instance
                  </Link>
                }
              />
            ) : (
              <div className="yz-instance-grid">
                {ordered.slice(0, 6).map((instance) => (
                  <InstanceCard
                    key={instance.id}
                    instance={instance}
                    onFavorite={(updated) =>
                      setInstances((prev) => prev.map((x) => (x.id === updated.id ? updated : x)))
                    }
                  />
                ))}
                {instances.length < 3 && (
                  <Link
                    to="/instances"
                    className="flex min-h-[16rem] flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-noxara-border text-xs text-noxara-muted transition-colors hover:border-noxara-border-strong hover:text-noxara-text yz-focus-ring"
                  >
                    <Plus size={20} />
                    New instance
                  </Link>
                )}
              </div>
            )}
          </section>
        </div>

        <aside className="space-y-4" aria-label="Profile, downloads and shortcuts">
          <ProfileCard />
          <DownloadsPanel />
          <Shortcuts />
        </aside>
      </div>
    </div>
  );
}
