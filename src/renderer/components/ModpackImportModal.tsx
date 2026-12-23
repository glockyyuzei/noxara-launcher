import { useEffect, useState } from "react";
import { Check, Package, X, Loader2, RefreshCw } from "lucide-react";
import type { InstanceRecord, ModpackProbe, VersionManifestEntry } from "@shared/types/ipc";
import { LOADERS, fetchLoaderVersions, preferredLoaderVersion, type LoaderId, type LoaderVersionOption } from "../lib/loaders";
import { toast } from "../stores/useToastStore";
import { ModalFrame } from "./ModalFrame";

function defaultNameFromPath(packPath: string): string {
  const base = packPath.split(/[\\/]/).filter(Boolean).pop()?.replace(/\.(mrpack|zip)$/i, "") ?? "Imported Modpack";
  return (
    base
      .replace(/[-_]+/g, " ")
      .replace(/\b\w/g, (c) => c.toUpperCase())
      .trim()
      .slice(0, 64) || "Imported Modpack"
  );
}

const FORMAT_LABEL: Record<ModpackProbe["format"], string> = {
  modrinth: "Modrinth pack",
  curseforge: "CurseForge pack",
  raw: "Folder / archive pack",
};

/**
 * Import flow step 2: the selected file or folder is probed first so the dialog can
 * show what was detected. Manifest packs carry their own Minecraft version + loader;
 * raw ZIP/folder packs ask for both because they have no metadata at all.
 */
export function ModpackImportModal({
  packPath,
  onClose,
  onImported,
}: {
  packPath: string;
  onClose: () => void;
  onImported: (instance: InstanceRecord) => void;
}) {
  const [probe, setProbe] = useState<ModpackProbe | null>(null);
  const [probing, setProbing] = useState(true);
  const [probeError, setProbeError] = useState("");
  const [probeRetry, setProbeRetry] = useState(0);

  const [name, setName] = useState(defaultNameFromPath(packPath));
  const [minRam, setMinRam] = useState("2048");
  const [maxRam, setMaxRam] = useState("4096");
  const [totalRam, setTotalRam] = useState(32768);

  const [versions, setVersions] = useState<VersionManifestEntry[]>([]);
  const [snapshots, setSnapshots] = useState(false);
  const [minecraftVersion, setMinecraftVersion] = useState("");
  const [loader, setLoader] = useState<LoaderId>("fabric");
  const [builds, setBuilds] = useState<{ key: string; items: LoaderVersionOption[] }>({ key: "", items: [] });
  const [selectedBuild, setSelectedBuild] = useState("");
  const [loadingBuilds, setLoadingBuilds] = useState(false);
  const [buildError, setBuildError] = useState("");
  const [buildRetry, setBuildRetry] = useState(0);

  const [importing, setImporting] = useState(false);
  const needsMetadata = probe?.needsMetadata ?? false;
  const buildKey = `${loader}:${minecraftVersion}`;
  const buildItems = builds.key === buildKey ? builds.items : [];

  useEffect(() => {
    window.noxara.getSettings().then((s) => {
      setMinRam(String(s.defaultMinRamMb));
      setMaxRam(String(Math.max(s.defaultMinRamMb, s.defaultMaxRamMb)));
      setSnapshots(s.showSnapshots);
    }).catch(() => undefined);
    window.noxara.getSystemInfo().then((s) => setTotalRam(Math.max(512, Math.floor(s.totalRamMb * 0.9)))).catch(() => undefined);
  }, []);

  useEffect(() => {
    let cancelled = false;
    setProbing(true);
    setProbeError("");
    window.noxara.probeModpack(packPath).then((result) => {
      if (cancelled) return;
      setProbe(result);
      setName(result.suggestedName || defaultNameFromPath(packPath));
      if (result.minecraftVersion) setMinecraftVersion(result.minecraftVersion);
      if (result.loader) setLoader(result.loader);
      setSelectedBuild(result.loaderVersion ?? "");
    }).catch((e) => {
      if (!cancelled) setProbeError(e instanceof Error ? e.message : String(e));
    }).finally(() => {
      if (!cancelled) setProbing(false);
    });
    return () => { cancelled = true; };
  }, [packPath, probeRetry]);

  // Raw packs have no Minecraft version of their own, so offer the real manifest.
  useEffect(() => {
    if (!needsMetadata || versions.length) return;
    let cancelled = false;
    window.noxara.getVersionManifest().then((manifest) => {
      if (cancelled) return;
      setVersions(manifest.versions);
      setMinecraftVersion((v) => v || manifest.latest.release);
    }).catch(() => undefined);
    return () => { cancelled = true; };
  }, [needsMetadata, versions.length]);

  useEffect(() => {
    if (!needsMetadata || loader === "vanilla" || !minecraftVersion) return;
    let cancelled = false;
    setLoadingBuilds(true);
    setBuildError("");
    setSelectedBuild("");
    fetchLoaderVersions(loader, minecraftVersion).then((items) => {
      if (cancelled) return;
      setBuilds({ key: buildKey, items });
      setSelectedBuild(preferredLoaderVersion(items) ?? "");
    }).catch((e) => {
      if (!cancelled) setBuildError(e instanceof Error ? e.message : String(e));
    }).finally(() => {
      if (!cancelled) setLoadingBuilds(false);
    });
    return () => { cancelled = true; };
  }, [needsMetadata, loader, minecraftVersion, buildKey, buildRetry]);

  const ramValid = Number(minRam) >= 512 && Number(maxRam) >= Number(minRam) && Number(maxRam) <= totalRam;
  const metadataValid =
    !needsMetadata ||
    (!!minecraftVersion &&
      (loader === "vanilla" || (!loadingBuilds && buildItems.some((v) => v.version === selectedBuild))));
  const ready = !probing && !probeError && !!probe && ramValid && metadataValid;

  async function handleImport() {
    if (!ready || importing) return;
    setImporting(true);
    try {
      const instance = await window.noxara.importModpackFromFile(packPath, {
        name: name.trim() || defaultNameFromPath(packPath),
        minRamMb: Number(minRam) || 2048,
        maxRamMb: Number(maxRam) || 4096,
        ...(needsMetadata
          ? {
              minecraftVersion,
              loader,
              loaderVersion: loader === "vanilla" ? null : selectedBuild || "latest",
            }
          : {}),
      });
      toast.success("Modpack imported", `${instance.name} was created from this pack`);
      onImported(instance);
    } catch (e) {
      toast.error("Couldn't import modpack", e instanceof Error ? e.message : undefined);
    } finally {
      setImporting(false);
    }
  }

  return (
    <ModalFrame label="Import modpack" onClose={onClose}>
      <div className="yz-card w-full max-w-lg p-6 animate-modal-in max-h-[85vh] overflow-y-auto">
        <div className="flex items-center justify-between mb-5">
          <h2 className="text-sm font-semibold text-noxara-text flex items-center gap-2">
            <Package size={16} className="text-noxara-subtle" /> Import Modpack
          </h2>
          <button onClick={onClose} className="text-noxara-muted hover:text-noxara-text transition-colors" aria-label="Close">
            <X size={18} />
          </button>
        </div>

        {probing && (
          <p className="text-sm text-noxara-muted flex items-center gap-2">
            <Loader2 size={16} className="animate-spin" /> Inspecting the pack…
          </p>
        )}

        {probeError && (
          <div role="alert" className="text-sm space-y-3">
            <p>{probeError}</p>
            <button onClick={() => setProbeRetry((v) => v + 1)} className="yz-btn-secondary">
              <RefreshCw size={14} /> Retry
            </button>
          </div>
        )}

        {!probing && !probeError && probe && (
          <div className="space-y-4">
            <div className="rounded-lg border border-noxara-border bg-noxara-surface px-3 py-2 text-xs text-noxara-muted">
              <span className="text-noxara-text font-medium">{FORMAT_LABEL[probe.format]}</span>
              {" · "}
              {probe.detail}
              {probe.minecraftVersion && ` · Minecraft ${probe.minecraftVersion}`}
              {probe.loader && probe.loader !== "vanilla" && ` · ${probe.loader}`}
            </div>

            <div>
              <label className="yz-label block mb-1.5">Instance name</label>
              <input
                value={name}
                aria-label="Instance name"
                onChange={(e) => setName(e.target.value)}
                placeholder="My modpack"
                maxLength={64}
                className="yz-input w-full"
              />
            </div>

            {needsMetadata && (
              <>
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label htmlFor="import-minecraft" className="yz-label">Minecraft version</label>
                    <label className="text-xs flex gap-2 items-center text-noxara-muted">
                      <input type="checkbox" checked={snapshots} onChange={(e) => setSnapshots(e.target.checked)} />
                      Snapshots
                    </label>
                  </div>
                  <select
                    id="import-minecraft"
                    className="yz-select w-full"
                    value={minecraftVersion}
                    onChange={(e) => setMinecraftVersion(e.target.value)}
                  >
                    {!versions.length && <option value="">Loading versions…</option>}
                    {versions
                      .filter((v) => snapshots || v.type === "release" || v.id === minecraftVersion)
                      .map((v) => <option key={v.id} value={v.id}>{v.id}</option>)}
                  </select>
                </div>

                <div>
                  <span className="yz-label block mb-1.5">Mod loader</span>
                  <div className="grid grid-cols-5 gap-2">
                    {LOADERS.map((l) => (
                      <button
                        type="button"
                        key={l.id}
                        aria-pressed={loader === l.id}
                        onClick={() => setLoader(l.id)}
                        className={loader === l.id ? "yz-btn-primary px-2" : "yz-btn-secondary px-2"}
                      >
                        {loader === l.id && <Check size={12} />}
                        {l.name}
                      </button>
                    ))}
                  </div>
                </div>

                {loader !== "vanilla" && (
                  <div>
                    <label className="yz-label block mb-1.5">Loader version</label>
                    <select
                      aria-label="Loader version"
                      className="yz-select w-full"
                      value={selectedBuild}
                      onChange={(e) => setSelectedBuild(e.target.value)}
                      disabled={loadingBuilds || !buildItems.length}
                    >
                      {!buildItems.length && (
                        <option value="">{loadingBuilds ? "Loading compatible builds…" : "No compatible builds"}</option>
                      )}
                      {buildItems.map((v) => (
                        <option key={v.version} value={v.version}>{v.display}{v.tag ? ` — ${v.tag}` : ""}</option>
                      ))}
                    </select>
                    {buildError && <span role="alert" className="text-xs block mt-2">{buildError}</span>}
                    {!loadingBuilds && !buildItems.length && (
                      <button type="button" className="yz-btn-ghost mt-2" onClick={() => setBuildRetry((v) => v + 1)}>
                        Retry versions
                      </button>
                    )}
                  </div>
                )}
              </>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="yz-label block mb-1.5">Min RAM (MB)</label>
                <input
                  value={minRam}
                  aria-label="Minimum RAM in MB"
                  onChange={(e) => setMinRam(e.target.value.replace(/[^0-9]/g, ""))}
                  className="yz-input w-full tabular-nums"
                />
              </div>
              <div>
                <label className="yz-label block mb-1.5">Max RAM (MB)</label>
                <input
                  value={maxRam}
                  aria-label="Maximum RAM in MB"
                  onChange={(e) => setMaxRam(e.target.value.replace(/[^0-9]/g, ""))}
                  className="yz-input w-full tabular-nums"
                />
              </div>
            </div>
            {!ramValid && <p className="text-xs text-noxara-warning">Maximum RAM must be at least the minimum and no more than {totalRam} MB.</p>}
            <p className="text-xs text-noxara-muted">
              {probe.format === "curseforge"
                ? "This creates a new instance from the pack manifest, then downloads its pinned files through CurseForge."
                : needsMetadata
                  ? "This pack has no launcher metadata, so its folder tree is merged into a new instance using the version and loader you chose."
                  : "This creates a brand-new instance from the pack's manifest (Minecraft version + loader), then installs all of its mods and overrides."}
            </p>
          </div>
        )}

        <div className="flex justify-end gap-2 mt-6">
          <button onClick={onClose} className="yz-btn-ghost">
            Cancel
          </button>
          <button onClick={handleImport} disabled={!ready || importing} className="yz-btn-primary disabled:opacity-40">
            {importing ? (
              <>
                <Loader2 size={16} className="animate-spin" /> Importing…
              </>
            ) : (
              "Import"
            )}
          </button>
        </div>
      </div>
    </ModalFrame>
  );
}
