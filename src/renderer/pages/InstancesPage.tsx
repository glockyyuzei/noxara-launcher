import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Boxes, Plus, Search, SearchX } from "lucide-react";
import type { InstanceRecord } from "@shared/types/ipc";
import { InstanceCard } from "./HomePage";
import { CreateInstanceWizard } from "../components/CreateInstanceWizard";
import { EmptyState } from "../components/EmptyState";
import { PageHeader } from "../components/PageHeader";
import { StatRow } from "../components/PageParts";
import { Presence } from "../components/Presence";
import { LOADERS } from "../lib/loaders";
import { useLaunchStore } from "../stores/useLaunchStore";
import { timeAgo } from "../utils/format";

type Sort = "recent" | "name" | "created";
type LoaderFilter = "all" | InstanceRecord["loader"];

const SORTS: Record<Sort, (a: InstanceRecord, b: InstanceRecord) => number> = {
  recent: (a, b) => (b.lastPlayedAt ?? "").localeCompare(a.lastPlayedAt ?? ""),
  name: (a, b) => a.name.localeCompare(b.name),
  created: (a, b) => b.createdAt.localeCompare(a.createdAt),
};

export default function InstancesPage() {
  const [instances, setInstances] = useState<InstanceRecord[]>([]);
  const [showWizard, setShowWizard] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [loader, setLoader] = useState<LoaderFilter>("all");
  const [sort, setSort] = useState<Sort>("recent");
  const [params, setParams] = useSearchParams();
  const running = useLaunchStore((s) => s.runningInstanceIds.size);

  useEffect(() => {
    if (params.get("create") !== "1") return;
    setShowWizard(true);
    const next = new URLSearchParams(params);
    next.delete("create");
    setParams(next, { replace: true });
  }, [params, setParams]);

  function refresh() {
    setLoading(true);
    setError(null);
    window.noxara.listInstances().then(setInstances)
      .catch((e) => setError(e instanceof Error ? e.message : "Could not load instances"))
      .finally(() => setLoading(false));
  }
  useEffect(refresh, []);

  const shown = useMemo(() => {
    const words = query.trim().toLowerCase();
    return instances
      .filter((i) => loader === "all" || i.loader === loader)
      .filter((i) => !words || `${i.name} ${i.minecraftVersion}`.toLowerCase().includes(words))
      .sort((a, b) => Number(b.favorite) - Number(a.favorite) || SORTS[sort](a, b));
  }, [instances, query, loader, sort]);

  const last = [...instances].sort(SORTS.recent)[0];
  const usedLoaders = LOADERS.filter((l) => instances.some((i) => i.loader === l.id));

  return (
    <div className="yz-page">
      <PageHeader title="Instances" subtitle="Your Minecraft installations, ready to launch."
        actions={<button onClick={() => setShowWizard(true)} className="yz-btn-primary"><Plus size={15} /> New instance</button>} />

      <StatRow stats={[
        { label: "Instances", value: instances.length },
        { label: "Favorites", value: instances.filter((i) => i.favorite).length },
        { label: "Running now", value: running },
        { label: "Last played", value: last?.lastPlayedAt ? last.name : "Nothing yet", hint: last?.lastPlayedAt ? timeAgo(last.lastPlayedAt) : "Launch one to start" },
      ]} />

      {instances.length > 0 && (
        <div className="mb-5 flex flex-wrap items-center gap-3">
          <div className="relative min-w-[14rem] flex-1">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-noxara-muted" />
            <input value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search your instances"
              placeholder="Search your instances…" className="yz-input w-full pl-9" />
          </div>
          <select value={loader} onChange={(e) => setLoader(e.target.value as LoaderFilter)} aria-label="Loader filter" className="yz-select w-auto text-xs">
            <option value="all">Any loader</option>
            {usedLoaders.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
          </select>
          <select value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label="Sort instances" className="yz-select w-auto text-xs">
            <option value="recent">Sort: Last played</option>
            <option value="name">Sort: Name</option>
            <option value="created">Sort: Newest</option>
          </select>
        </div>
      )}

      {error ? <div className="yz-card p-5"><p role="alert">{error}</p><button className="yz-btn-secondary mt-3" onClick={refresh}>Retry</button></div>
        : loading ? <div className="yz-instance-grid">{Array.from({ length: 3 }, (_, i) => <div key={i} className="yz-skeleton h-64" />)}</div>
        : instances.length === 0 ? <EmptyState icon={Boxes} title="No Minecraft instances yet" description="Create your first instance to get started."
          action={<button className="yz-btn-primary" onClick={() => setShowWizard(true)}><Plus size={15} /> Create instance</button>} />
        : shown.length === 0 ? <EmptyState icon={SearchX} title="No instance matches" description="Try another name or loader." />
        : <div className="yz-instance-grid yz-instance-grid--fill">{shown.map((instance) => <InstanceCard key={instance.id} instance={instance}
          onFavorite={(updated) => setInstances((list) => list.map((item) => item.id === updated.id ? updated : item))} />)}</div>}
      <Presence open={showWizard}>
        <CreateInstanceWizard onClose={() => setShowWizard(false)} onCreated={() => { setShowWizard(false); refresh(); }} />
      </Presence>
    </div>
  );
}
