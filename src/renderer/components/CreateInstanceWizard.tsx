import { useEffect, useState } from "react";
import { Check, Loader2, X } from "lucide-react";
import type { InstanceRecord, VersionManifestEntry } from "@shared/types/ipc";
import { LOADERS, fetchLoaderVersions, preferredLoaderVersion, type LoaderId, type LoaderVersionOption } from "../lib/loaders";
import { ModalFrame } from "./ModalFrame";

/** One form: all choices remain visible while compatible builds load. */
export function CreateInstanceWizard({ onClose, onCreated }: {
  onClose: () => void; onCreated: (instance: InstanceRecord) => void;
}) {
  const [name, setName] = useState("");
  const [versions, setVersions] = useState<VersionManifestEntry[]>([]);
  const [snapshots, setSnapshots] = useState(false);
  const [minecraftVersion, setMinecraftVersion] = useState("");
  const [loader, setLoader] = useState<LoaderId>("vanilla");
  const [builds, setBuilds] = useState<{ key: string; items: LoaderVersionOption[] }>({ key: "", items: [] });
  const [selected, setSelected] = useState("");
  const [loading, setLoading] = useState(false);
  const [retry, setRetry] = useState(0);
  const [error, setError] = useState("");
  const [buildError, setBuildError] = useState("");
  const [minRam, setMinRam] = useState(2048);
  const [maxRam, setMaxRam] = useState(4096);
  const [totalRam, setTotalRam] = useState(32768);
  const [submitting, setSubmitting] = useState(false);
  const key = `${loader}:${minecraftVersion}`;
  const items = builds.key === key ? builds.items : [];

  useEffect(() => {
    let cancelled = false;
    window.noxara.getVersionManifest().then((manifest) => {
      if (cancelled) return;
      setVersions(manifest.versions);
      setMinecraftVersion((v) => v || manifest.latest.release);
      setError("");
    }).catch((e) => { if (!cancelled) setError(String(e)); });
    return () => { cancelled = true; };
  }, [retry]);
  useEffect(() => {
    window.noxara.getSettings().then((s) => {
      setMinRam(s.defaultMinRamMb); setMaxRam(Math.max(s.defaultMinRamMb, s.defaultMaxRamMb));
      setSnapshots(s.showSnapshots);
    }).catch(() => {});
    window.noxara.getSystemInfo().then((s) => setTotalRam(Math.max(512, Math.floor(s.totalRamMb * 0.9)))).catch(() => {});
  }, []);
  useEffect(() => {
    if (loader === "vanilla" || !minecraftVersion) return;
    let cancelled = false;
    setLoading(true); setBuildError(""); setSelected("");
    fetchLoaderVersions(loader, minecraftVersion).then((items) => {
      if (cancelled) return;
      setBuilds({ key, items }); setSelected(preferredLoaderVersion(items) ?? "");
    }).catch((e) => { if (!cancelled) setBuildError(String(e)); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [loader, minecraftVersion, key, retry]);
  const ready = !!minecraftVersion && minRam >= 512 && maxRam >= minRam && maxRam <= totalRam &&
    (loader === "vanilla" || (!loading && items.some((v) => v.version === selected)));

  async function create(event: React.FormEvent) {
    event.preventDefault();
    if (!ready || submitting) return;
    setSubmitting(true); setError("");
    try {
      onCreated(await window.noxara.createInstance({
        name: name.trim() || "New Instance", minecraftVersion, loader,
        loaderVersion: loader === "vanilla" ? null : selected, minRamMb: minRam, maxRamMb: maxRam,
      }));
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    finally { setSubmitting(false); }
  }
  return (
    <ModalFrame label="Create instance" onClose={() => { if (!submitting) onClose(); }}>
      <form onSubmit={create} className="yz-card w-full max-w-2xl flex flex-col">
        <header className="flex items-center justify-between px-6 py-5 border-b border-noxara-border">
          <div><h2 className="text-lg font-semibold">Create instance</h2><p className="text-xs text-noxara-muted mt-1">Your next world, configured in one place.</p></div>
          <button type="button" onClick={onClose} disabled={submitting} className="yz-btn-ghost" aria-label="Close"><X size={18} /></button>
        </header>
        <fieldset disabled={submitting} className="p-6 space-y-5 min-w-0">
          <label className="block"><span className="yz-label block mb-2">Instance name</span>
            <input autoFocus aria-label="Instance name" className="yz-input w-full" placeholder="My Minecraft world" value={name} onChange={(e) => setName(e.target.value)} maxLength={64} />
          </label>
          <div>
            <div className="flex justify-between mb-2"><label htmlFor="create-minecraft" className="yz-label">Minecraft version</label>
              <label className="text-xs flex gap-2 items-center text-noxara-muted"><input type="checkbox" checked={snapshots} onChange={(e) => setSnapshots(e.target.checked)} />Snapshots</label></div>
            <select id="create-minecraft" className="yz-select w-full" value={minecraftVersion} onChange={(e) => setMinecraftVersion(e.target.value)}>
              {!versions.length && <option value="">Loading versions…</option>}
              {versions.filter((v) => snapshots || v.type === "release" || v.id === minecraftVersion).map((v) => <option key={v.id} value={v.id}>{v.id}</option>)}
            </select>
          </div>
          <div><span className="yz-label block mb-2">Mod loader</span>
            <div className="grid grid-cols-5 gap-2">{LOADERS.map((l) => (
              <button type="button" key={l.id} aria-pressed={loader === l.id} onClick={() => setLoader(l.id)}
                className={loader === l.id ? "yz-btn-primary px-2" : "yz-btn-secondary px-2"}>{loader === l.id && <Check size={12} />}{l.name}</button>
            ))}</div>
          </div>
          {loader !== "vanilla" && <label className="block"><span className="yz-label block mb-2">Loader version</span>
            <select aria-label="Loader version" className="yz-select w-full" value={selected} onChange={(e) => setSelected(e.target.value)} disabled={loading || !items.length}>
              {!items.length && <option value="">{loading ? "Loading compatible builds…" : "No compatible builds"}</option>}
              {items.map((v) => <option key={v.version} value={v.version}>{v.display}{v.tag ? ` — ${v.tag}` : ""}</option>)}
            </select>
            {buildError && <span role="alert" className="text-xs block mt-2">{buildError}</span>}
            {!loading && !items.length && <button type="button" className="yz-btn-ghost mt-2" onClick={() => setRetry((v) => v + 1)}>Retry versions</button>}
          </label>}
          <div className="grid grid-cols-2 gap-4">
            <label><span className="yz-label block mb-2">Minimum RAM (MB)</span><input aria-label="Minimum RAM" type="number" min={512} max={totalRam} step={1} className="yz-input w-full" value={minRam} onChange={(e) => { const n = Number(e.target.value); setMinRam(n); setMaxRam((v) => Math.max(v, n)); }} /></label>
            <label><span className="yz-label block mb-2">Maximum RAM (MB)</span><input aria-label="Maximum RAM" type="number" min={minRam} max={totalRam} step={1} className="yz-input w-full" value={maxRam} onChange={(e) => setMaxRam(Number(e.target.value))} /></label>
          </div>
          {error && <div role="alert" className="text-sm">{error}<button type="button" onClick={() => setRetry((v) => v + 1)} className="yz-btn-ghost ml-2">Retry</button></div>}
        </fieldset>
        <footer className="flex justify-end gap-2 px-6 py-4 border-t border-noxara-border">
          <button type="button" onClick={onClose} disabled={submitting} className="yz-btn-ghost">Cancel</button>
          <button type="submit" disabled={!ready || submitting} className="yz-btn-primary">{submitting && <Loader2 size={14} className="animate-spin" />}{submitting ? "Creating…" : "Create instance"}</button>
        </footer>
      </form>
    </ModalFrame>
  );
}
