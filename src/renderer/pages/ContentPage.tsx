import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Search, X, SearchX, TriangleAlert, Trash2, ToggleLeft, ToggleRight, FolderOpen, PackageCheck, Upload, RefreshCw } from "lucide-react";
import type {
  ContentCategory,
  InstanceRecord,
  ModLoader,
  ModpackImportInput,
  ModSearchSort,
  ModrinthSearchHit,
  ModpackUpdateInfo,
} from "@shared/types/ipc";
import { useContentStore, selectInstalledContent } from "../stores/useContentStore";
import { ModCard } from "../components/ModCard";
import { ModDetailsModal } from "../components/ModDetailsModal";
import { Presence } from "../components/Presence";
import { ModpackImportModal } from "../components/ModpackImportModal";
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

export default function ContentPage({
  category,
  title,
  subtitle,
  needsLoader = false,
  emptyTitle,
  emptyDescription,
  singleName,
}: {
  category: ContentCategory;
  title: string;
  subtitle: string;
  /** True for loader-dependent content (modpacks): loader filter + non-vanilla instances. */
  needsLoader?: boolean;
  emptyTitle: string;
  emptyDescription: string;
  singleName: string;
}) {
  const {
    query,
    loader,
    sort,
    gameVersion,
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
    resetBrowse,
    search,
    nextPage,
    prevPage,
    install,
    remove,
    setEnabled,
    refreshInstalled,
  } = useContentStore();

  const [instances, setInstances] = useState<InstanceRecord[]>([]);
  const [selectedInstanceId, setSelectedInstanceId] = useState("");
  const [installTarget, setInstallTarget] = useState<ModrinthSearchHit | null>(null);
  const [mcVersions, setMcVersions] = useState<string[]>([]);
  const [importTarget, setImportTarget] = useState<string | null>(null);
  const [packUpdates, setPackUpdates] = useState<ModpackUpdateInfo[]>([]);
  const [updatingKeys, setUpdatingKeys] = useState<Set<string>>(new Set());
  const debounceRef = useRef<ReturnType<typeof setTimeout>>();
  const navigate = useNavigate();

  useEffect(() => {
    // The browse state is shared across every ContentPage-backed route, so always
    // start from a clean slate on mount — never bleed another category's query or
    // filter into this one.
    resetBrowse();
    window.noxara
      .listInstances()
      .then((list) => {
        setInstances(list);
        const usable = needsLoader ? list.filter((i) => i.loader !== "vanilla") : list;
        setSelectedInstanceId((prev) => (usable.some((i) => i.id === prev) ? prev : usable[0]?.id ?? ""));
      })
      .catch((e) => toast.error("Couldn't load your instances", e instanceof Error ? e.message : undefined));
    window.noxara
      .getVersionManifest()
      .then((manifest) => setMcVersions(manifest.versions.filter((v) => v.type === "release").map((v) => v.id)))
      .catch(() => setMcVersions([])); // offline: the filter only offers "any"
    search(category);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [category]);

  useEffect(() => {
    clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => search(category, 0), 350);
    return () => clearTimeout(debounceRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, loader, sort, gameVersion, category]);

  const selectedInstance = useMemo(
    () => instances.find((i) => i.id === selectedInstanceId) ?? null,
    [instances, selectedInstanceId]
  );

  useEffect(() => {
    if (selectedInstance) refreshInstalled(selectedInstance.id, category);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedInstance?.id, category]);

  // For modpacks / resource packs / shaders: check every installed item for a newer
  // published version so an "Update" action appears next to ones that have one.
  useEffect(() => {
    if (!selectedInstance) {
      setPackUpdates([]);
      return;
    }
    let cancelled = false;
    const check =
      category === "modpack"
        ? window.noxara.checkModpackUpdates(selectedInstance.id)
        : window.noxara.checkContentUpdates(selectedInstance.id, category);
    check
      .then((updates) => {
        if (!cancelled) setPackUpdates(updates);
      })
      .catch(() => {
        if (!cancelled) setPackUpdates([]);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedInstance?.id, category]);

  const installed = selectedInstance ? selectInstalledContent(installedByInstance, selectedInstance.id, category) : [];
  const filtered = loader !== "all" || gameVersion !== "all";
  const installableInstances = useMemo(
    () => (needsLoader ? instances.filter((i) => i.loader !== "vanilla") : instances),
    [instances, needsLoader]
  );

  async function handleInstall(instanceId: string, hit: ModrinthSearchHit, versionId: string) {
    try {
      await install(instanceId, hit.projectId, versionId, category);
      toast.success(`${singleName} installed`, `${hit.title} was added to your instance`);
      setInstallTarget(null);
    } catch (e) {
      toast.error(`Couldn't install ${singleName.toLowerCase()}`, e instanceof Error ? e.message : undefined);
    }
  }

  async function handleImportStart(source: "file" | "folder" = "file") {
    try {
      const picked = source === "folder"
        ? await window.noxara.pickModpackFolder()
        : await window.noxara.pickModpackFile();
      if (picked) setImportTarget(picked);
    } catch (e) {
      toast.error("Couldn't open modpack", e instanceof Error ? e.message : undefined);
    }
  }

  /** Modpack install into a brand-new dedicated instance (created from the chosen
   * version's Minecraft version + loader). */
  async function handleInstallNewInstance(versionId: string, input: ModpackImportInput) {
    const instance = await window.noxara.installModpackNewInstance(versionId, input);
    toast.success("Modpack installed", `${instance.name} was created and the pack installed`);
    setInstallTarget(null);
    navigate(`/instances/${instance.id}`);
  }

  async function handlePackUpdate(contentId: string, name: string, versionId: string) {
    if (!selectedInstance) return;
    const key = `${contentId}:${versionId}`;
    setUpdatingKeys((prev) => new Set(prev).add(key));
    try {
      await install(selectedInstance.id, "", versionId, category);
      toast.success(`${singleName} updated`, `${name} was reinstalled at the latest version`);
    } catch (e) {
      toast.error(`Couldn't update ${singleName.toLowerCase()}`, e instanceof Error ? e.message : undefined);
    } finally {
      setUpdatingKeys((prev) => {
        const next = new Set(prev);
        next.delete(key);
        return next;
      });
    }
  }

  async function handleRemove(itemId: string, name: string) {
    if (!selectedInstance) return;
    try {
      await remove(selectedInstance.id, itemId, category);
      toast.success(`${singleName} removed`, name);
    } catch (e) {
      toast.error(`Couldn't remove ${singleName.toLowerCase()}`, e instanceof Error ? e.message : undefined);
    }
  }

  async function handleToggle(itemId: string, enabled: boolean, name: string) {
    if (!selectedInstance) return;
    try {
      await setEnabled(selectedInstance.id, itemId, category, !enabled);
      toast.success(enabled ? `${singleName} disabled` : `${singleName} enabled`, name);
    } catch (e) {
      toast.error("Couldn't change state", e instanceof Error ? e.message : undefined);
    }
  }

  return (
    <div className="yz-page">
      <PageHeader
        title={title}
        subtitle={subtitle}
        actions={
          category === "modpack" ? (
            <div className="flex flex-wrap gap-2">
              <button onClick={() => handleImportStart("file")} className="yz-btn-primary">
                <Upload size={16} /> Import Modpack
              </button>
              <button onClick={() => handleImportStart("folder")} className="yz-btn-secondary">
                <FolderOpen size={16} /> Import Folder
              </button>
            </div>
          ) : undefined
        }
      />

      <StatRow stats={[
        { label: `${title} on Modrinth`, value: searching && !totalHits ? "…" : totalHits.toLocaleString(), hint: query || filtered ? "Matching your search" : "All results" },
        { label: "Installed here", value: installed.length, hint: selectedInstance?.name ?? "No instance yet" },
        { label: "Turned off", value: installed.filter((i) => !i.enabled).length, hint: "Kept, but not loaded" },
        { label: "Updates", value: packUpdates.length, hint: packUpdates.length ? "Ready to install" : "None found" },
      ]} />

      <PageColumns label={`Installed ${title.toLowerCase()}`} aside={<>
        <TargetPanel
          instances={installableInstances}
          selected={selectedInstance}
          onSelect={setSelectedInstanceId}
          emptyText={needsLoader ? "Modpacks need an instance with a loader. You can also import a pack and get a new instance for it." : `Create an instance first, then ${title.toLowerCase()} can go into it.`}
        />
        <SidePanel title={`Installed (${installed.length})`} icon={PackageCheck}>
          {installed.length === 0 ? (
            <p className="text-xs text-noxara-muted">No {title.toLowerCase()} in this instance yet. Pick one from the list to add it.</p>
          ) : (
            <ul className="yz-installed">
              {installed.map((item) => {
                const update = packUpdates.find((u) => u.contentId === item.id);
                const updating = update ? updatingKeys.has(`${item.id}:${update.latestVersion.id}`) : false;
                return (
                  <li key={item.id}>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm text-noxara-text" title={item.name}>{item.name}</div>
                      <div className="truncate text-xs text-noxara-muted">
                        {!item.fileExists ? <span className="text-noxara-warning">File missing</span> : item.enabled ? item.version : `Off · ${item.version}`}
                      </div>
                    </div>
                    {update && (
                      <button
                        onClick={() => handlePackUpdate(item.id, item.name, update.latestVersion.id)}
                        disabled={updating}
                        className="yz-icon-btn"
                        aria-label={`Update ${item.name}`}
                        title={`Update to ${update.latestVersion.versionNumber}`}
                      >
                        <RefreshCw size={14} className={updating ? "animate-spin" : ""} />
                      </button>
                    )}
                    {category !== "modpack" && (
                      <button
                        onClick={() => handleToggle(item.id, item.enabled, item.name)}
                        className="yz-icon-btn"
                        aria-label={`${item.enabled ? "Disable" : "Enable"} ${item.name}`}
                        title={item.enabled ? "Turn off" : "Turn on"}
                      >
                        {item.enabled ? <ToggleRight size={15} /> : <ToggleLeft size={15} />}
                      </button>
                    )}
                    <button onClick={() => handleRemove(item.id, item.name)} className="yz-icon-btn" aria-label={`Remove ${item.name}`} title="Remove">
                      <Trash2 size={14} />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </SidePanel>
      </>}>
      <div>
      <div className="relative mb-4">
        <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-noxara-muted" />
        <input
          value={query}
          aria-label={`Search ${title.toLowerCase()}`}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={`Search ${title.toLowerCase()} on Modrinth…`}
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

      <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
        {needsLoader && (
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
        )}
        <div className={needsLoader ? "flex flex-wrap items-center gap-2" : "grid w-full grid-cols-2 gap-3"}>
          <select
            value={sort}
            aria-label="Sort results"
            onChange={(e) => setSort(e.target.value as ModSearchSort)}
            className={`yz-select py-1.5 text-xs ${needsLoader ? "w-auto" : "w-full"}`}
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
            className={`yz-select py-1.5 text-xs ${needsLoader ? "w-auto" : "w-full"}`}
          >
            <option value="all">Any Minecraft version</option>
            {mcVersions.map((v) => (
              <option key={v} value={v}>
                Minecraft {v}
              </option>
            ))}
          </select>
        </div>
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
            <button onClick={() => search(category)} className="yz-btn-secondary text-xs">
              Retry
            </button>
          }
        />
      ) : hits.length === 0 ? (
        <EmptyState icon={SearchX} title={emptyTitle} description={emptyDescription} />
      ) : (
        <>
          <div className="flex items-center justify-between mb-2.5">
            <p className="text-xs text-noxara-muted">
              {totalHits.toLocaleString()} results
              {totalHits > 0 && ` · ${offset + 1}-${Math.min(offset + limit, totalHits)}`}
            </p>
          </div>
          <div className="space-y-2.5">
            {hits.map((hit) => {
              const installedHere = selectedInstance
                ? installed.some((i) => i.sourceId === hit.projectId)
                : false;
              const installingHere = installableInstances.some((i) =>
                installingKeys.has(`${category}:${i.id}:${hit.projectId}`)
              );
              return (
                <ModCard
                  key={hit.projectId}
                  mod={hit}
                  installed={installedHere}
                  installing={installingHere}
                  onInstall={() => setInstallTarget(hit)}
                  onOpen={() => setInstallTarget(hit)}
                />
              );
            })}
          </div>
          {totalHits > limit && (
            <div className="flex items-center justify-center gap-2 mt-4">
              <button
                onClick={() => prevPage(category)}
                disabled={offset === 0}
                className="yz-btn-secondary text-xs px-3 py-1.5 disabled:opacity-30"
              >
                Previous
              </button>
              <button
                onClick={() => nextPage(category)}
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
          moddableInstances={installableInstances}
          installingKeys={installingKeys}
          initialInstance={selectedInstance ?? undefined}
          category={category}
          browseLoader={loader}
          browseGameVersion={gameVersion}
          onInstallNewInstance={category === "modpack" ? handleInstallNewInstance : undefined}
          onInstall={handleInstall}
          onClose={() => setInstallTarget(null)}
        />
      )}</Presence>

      <Presence open={!!importTarget}>{importTarget && (
        <ModpackImportModal
          packPath={importTarget}
          onClose={() => setImportTarget(null)}
          onImported={(instance) => {
            setImportTarget(null);
            navigate(`/instances/${instance.id}`);
          }}
        />
      )}</Presence>
    </div>
  );
}
