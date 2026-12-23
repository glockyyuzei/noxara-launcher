import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { PackageCheck, Search, X, SearchX, TriangleAlert } from "lucide-react";
import type {
  InstanceRecord,
  ModEnvironment,
  ModLoader,
  ModrinthCategory,
  ModSearchSort,
  ModrinthSearchHit,
} from "@shared/types/ipc";
import { useModStore } from "../stores/useModStore";
import { ModCard } from "../components/ModCard";
import { ModDetailsModal } from "../components/ModDetailsModal";
import { Presence } from "../components/Presence";
import { EmptyState } from "../components/EmptyState";
import { PageHeader } from "../components/PageHeader";
import { PageColumns, SidePanel, StatRow } from "../components/PageParts";
import { TargetPanel } from "../components/TargetPanel";
import { toast } from "../stores/useToastStore";

const LOADER_TABS: { id: ModLoader | "all"; label: string }[] = [
  { id: "all", label: "All" },
  { id: "fabric", label: "Fabric" },
  { id: "forge", label: "Forge" },
  { id: "neoforge", label: "NeoForge" },
  { id: "quilt", label: "Quilt" },
];

const SORT_OPTIONS: { id: ModSearchSort; label: string }[] = [
  { id: "relevance", label: "Relevance" },
  { id: "downloads", label: "Downloads" },
  { id: "newest", label: "Newest" },
  { id: "updated", label: "Updated" },
];

const ENVIRONMENT_OPTIONS: { id: ModEnvironment; label: string }[] = [
  { id: "all", label: "Any environment" },
  { id: "client", label: "Client" },
  { id: "server", label: "Server" },
  { id: "both", label: "Client + server" },
];

export default function ModsPage() {
  const {
    query,
    loader,
    sort,
    gameVersion,
    category,
    environment,
    hits,
    totalHits,
    offset,
    limit,
    searching,
    searchError,
    installedByInstance,
    installingKeys,
    setQuery,
    setLoader,
    setSort,
    setGameVersion,
    setCategory,
    setEnvironment,
    search,
    nextPage,
    prevPage,
    install,
    refreshInstalled,
  } = useModStore();

  const [instances, setInstances] = useState<InstanceRecord[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [installTarget, setInstallTarget] = useState<ModrinthSearchHit | null>(null);
  const [mcVersions, setMcVersions] = useState<string[]>([]);
  const [categories, setCategories] = useState<ModrinthCategory[]>([]);
  const debounceRef = useRef<ReturnType<typeof setTimeout>>();

  useEffect(() => {
    window.noxara
      .listInstances()
      .then(setInstances)
      .catch((e) => toast.error("Couldn't load your instances", e instanceof Error ? e.message : undefined));
    // Real, current version list from Mojang's manifest — never hardcoded, so this
    // stays correct as new Minecraft versions ship.
    window.noxara
      .getVersionManifest()
      .then((manifest) => setMcVersions(manifest.versions.filter((v) => v.type === "release").map((v) => v.id)))
      .catch(() => setMcVersions([])); // offline: the filter only offers "any"
    // Real category list from Modrinth's tag endpoint.
    window.noxara.getModCategories().then(setCategories).catch(() => setCategories([]));
    search();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => search(0), 350);
    return () => clearTimeout(debounceRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, loader, sort, gameVersion, category, environment]);

  useEffect(() => {
    for (const inst of instances) refreshInstalled(inst.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [instances]);

  const moddableInstances = useMemo(
    () => instances.filter((i) => i.loader !== "vanilla"),
    [instances]
  );

  const selected = moddableInstances.find((i) => i.id === selectedId) ?? moddableInstances[0] ?? null;
  const installedMods = selected ? installedByInstance[selected.id] ?? [] : [];
  const totalInstalled = moddableInstances.reduce((sum, i) => sum + (installedByInstance[i.id]?.length ?? 0), 0);
  const filtered = loader !== "all" || gameVersion !== "all" || category !== "all" || environment !== "all";

  function isInstalledAnywhere(projectId: string): boolean {
    return Object.values(installedByInstance).some((mods) =>
      mods.some((m) => m.sourceId === projectId)
    );
  }

  async function handleInstall(instanceId: string, mod: ModrinthSearchHit, versionId: string) {
    try {
      await install(instanceId, mod.projectId, versionId);
      toast.success("Mod installed", `${mod.title} was added to your instance`);
      setInstallTarget(null);
    } catch (e) {
      toast.error("Couldn't install mod", e instanceof Error ? e.message : undefined);
    }
  }

  return (
    <div className="yz-page">
      <PageHeader title="Mods" subtitle="Browse and install mods from Modrinth." />

      <StatRow stats={[
        { label: "Mods on Modrinth", value: searching && !totalHits ? "…" : totalHits.toLocaleString(), hint: query || filtered ? "Matching your search" : "All results" },
        { label: "Installed here", value: installedMods.length, hint: selected?.name ?? "No modded instance yet" },
        { label: "Installed in total", value: totalInstalled, hint: `Across ${moddableInstances.length} modded instance${moddableInstances.length === 1 ? "" : "s"}` },
        { label: "Missing files", value: installedMods.filter((m) => !m.fileExists).length, hint: "Repair puts them back" },
      ]} />

      <PageColumns label="Installed mods" aside={<>
        <TargetPanel
          instances={moddableInstances}
          selected={selected}
          onSelect={setSelectedId}
          emptyText="Mods need an instance with Fabric, Forge, NeoForge or Quilt."
        />
        <SidePanel
          title={`Installed (${installedMods.length})`}
          icon={PackageCheck}
          action={selected && <Link to={`/instances/${selected.id}`} className="text-xs text-noxara-muted hover:text-noxara-text yz-focus-ring">Manage</Link>}
        >
          {installedMods.length === 0 ? (
            <p className="text-xs text-noxara-muted">No mods in this instance yet. Pick one from the list to add it.</p>
          ) : (
            <ul className="yz-installed">
              {installedMods.slice(0, 10).map((m) => (
                <li key={m.id}>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm text-noxara-text" title={m.name}>{m.name}</div>
                    <div className="truncate text-xs text-noxara-muted">
                      {m.fileExists ? m.version : <span className="text-noxara-warning">File missing</span>}
                    </div>
                  </div>
                </li>
              ))}
              {installedMods.length > 10 && <li className="text-xs text-noxara-muted">and {installedMods.length - 10} more</li>}
            </ul>
          )}
        </SidePanel>
      </>}>
      <div>

      <div className="relative mb-4">
        <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-noxara-muted" />
        <input
          value={query}
          aria-label="Search mods"
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search Modrinth…"
          className="yz-input w-full pl-9 pr-9"
        />
        {query && (
          <button
            onClick={() => setQuery("")}
            aria-label="Clear search"
            className="absolute right-3 top-1/2 -translate-y-1/2 text-noxara-muted hover:text-noxara-text transition-colors"
          >
            <X size={15} />
          </button>
        )}
      </div>

      <div className="mb-3">
        <div className="flex gap-3 flex-wrap">
          {LOADER_TABS.map((t) => (
            <button
              key={t.id}
              onClick={() => setLoader(t.id)}
              aria-pressed={loader === t.id}
              className="yz-tab yz-btn-secondary text-xs"
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>
      <div className="mb-5 grid grid-cols-2 gap-3 xl:grid-cols-4">
        <select
          value={sort}
          aria-label="Sort mods"
          onChange={(e) => setSort(e.target.value as ModSearchSort)}
          className="yz-select w-full text-xs"
        >
          {SORT_OPTIONS.map((o) => (
            <option key={o.id} value={o.id}>
              Sort: {o.label}
            </option>
          ))}
        </select>
        <select
          value={gameVersion}
          aria-label="Minecraft version filter"
          onChange={(e) => setGameVersion(e.target.value)}
          className="yz-select w-full text-xs"
        >
          <option value="all">Any Minecraft version</option>
          {mcVersions.map((v) => (
            <option key={v} value={v}>
              Minecraft {v}
            </option>
          ))}
        </select>
        <select
          value={category}
          aria-label="Category filter"
          onChange={(e) => setCategory(e.target.value)}
          className="yz-select w-full text-xs"
        >
          <option value="all">Any category</option>
          {categories.map((c) => (
            <option key={c.slug} value={c.slug}>
              {c.name}
            </option>
          ))}
        </select>
        <select
          value={environment}
          aria-label="Environment filter"
          onChange={(e) => setEnvironment(e.target.value as ModEnvironment)}
          className="yz-select w-full text-xs"
        >
          {ENVIRONMENT_OPTIONS.map((o) => (
            <option key={o.id} value={o.id}>
              {o.label}
            </option>
          ))}
        </select>
      </div>

      {searching ? (
        <div className="space-y-2.5">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="yz-skeleton h-24 rounded-md" />
          ))}
        </div>
      ) : searchError ? (
        <EmptyState
          icon={TriangleAlert}
          title="Search failed"
          description={searchError}
          action={
            <button onClick={() => search()} className="yz-btn-secondary text-xs">
              Retry
            </button>
          }
        />
      ) : hits.length === 0 ? (
        <EmptyState
          icon={SearchX}
          title="No mods found"
          description="Try another search or filter."
        />
      ) : (
        <>
          <div className="flex items-center justify-between mb-2.5">
            <p className="text-xs text-noxara-muted">
              {totalHits.toLocaleString()} results
              {totalHits > 0 && ` · ${offset + 1}-${Math.min(offset + limit, totalHits)}`}
            </p>
            {totalHits > limit && (
              <div className="flex items-center gap-2">
                <button
                  onClick={() => prevPage()}
                  disabled={offset === 0}
                  className="yz-btn-ghost text-xs px-2 py-1 disabled:opacity-30"
                >
                  Prev
                </button>
                <button
                  onClick={() => nextPage()}
                  disabled={offset + limit >= totalHits}
                  className="yz-btn-ghost text-xs px-2 py-1 disabled:opacity-30"
                >
                  Next
                </button>
              </div>
            )}
          </div>
          <div className="space-y-2.5">
            {hits.map((mod) => (
              <ModCard
                key={mod.projectId}
                mod={mod}
                installed={isInstalledAnywhere(mod.projectId)}
                installing={moddableInstances.some((i) =>
                  installingKeys.has(`${i.id}:${mod.projectId}`)
                )}
                onInstall={() => setInstallTarget(mod)}
                onOpen={() => setInstallTarget(mod)}
              />
            ))}
          </div>
          {totalHits > limit && (
            <div className="flex items-center justify-center gap-2 mt-4">
              <button
                onClick={() => prevPage()}
                disabled={offset === 0}
                className="yz-btn-secondary text-xs px-3 py-1.5 disabled:opacity-30"
              >
                Previous
              </button>
              <button
                onClick={() => nextPage()}
                disabled={offset + limit >= totalHits}
                className="yz-btn-secondary text-xs px-3 py-1.5 disabled:opacity-30"
              >
                Next
              </button>
            </div>
          )}
        </>
      )}

      </div>
      </PageColumns>

      <Presence open={!!installTarget}>{installTarget && (
        <ModDetailsModal
          mod={installTarget}
          moddableInstances={moddableInstances}
          installingKeys={installingKeys}
          initialInstance={selected ?? undefined}
          browseLoader={loader}
          browseGameVersion={gameVersion}
          onInstall={handleInstall}
          onClose={() => setInstallTarget(null)}
        />
      )}</Presence>
    </div>
  );
}
