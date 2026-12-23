import { useEffect, useState } from "react";
import { FolderOpen, HardDrive, Info, RefreshCw, Trash2, Loader2 } from "lucide-react";
import type { StorageBreakdown } from "@shared/types/ipc";
import { PageHeader } from "../components/PageHeader";
import { Facts, PageColumns, SectionTitle, SidePanel, StatRow } from "../components/PageParts";
import { formatBytes } from "../utils/format";
import { toast } from "../stores/useToastStore";

/** How bright each part of the bar is, biggest first. */
const SHADES = [1, 0.62, 0.42, 0.28, 0.18];

export default function StoragePage() {
  const [breakdown, setBreakdown] = useState<StorageBreakdown | null>(null);
  const [loading, setLoading] = useState(true);
  const [clearing, setClearing] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function refresh() {
    setLoading(true);
    try {
      setBreakdown(await window.noxara.getStorageBreakdown());
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't scan storage");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    refresh();
  }, []);

  async function handleClear(categoryId: string) {
    const category = breakdown?.categories.find((c) => c.id === categoryId);
    if (!category) return;
    if (!window.confirm(`Clear "${category.label}"?\n\n${category.hint}`)) return;
    setClearing(categoryId);
    try {
      const fresh = await window.noxara.clearStorageCache(categoryId);
      setBreakdown(fresh);
      toast.success("Cleared", category.label);
    } catch (e) {
      toast.error("Couldn't clear", e instanceof Error ? e.message : undefined);
    } finally {
      setClearing(null);
    }
  }

  if (loading && !breakdown) {
    return (
      <div className="yz-page">
        <PageHeader title="Storage" subtitle="See how the launcher uses your disk and clear regenerable caches." />
        <div className="space-y-2.5">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="yz-skeleton h-14 rounded-md" />
          ))}
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="yz-page">
        <PageHeader title="Storage" subtitle="See how the launcher uses your disk and clear regenerable caches." />
        <div className="yz-card px-4 py-6 text-center">
          <p className="text-sm text-noxara-error">{error}</p>
          <button onClick={refresh} className="yz-btn-secondary text-xs mt-3">
            Retry
          </button>
        </div>
      </div>
    );
  }

  if (!breakdown) return null;

  const total = breakdown.totalBytes;
  const known = breakdown.diskTotalBytes > 0;
  const used = breakdown.diskTotalBytes - breakdown.diskFreeBytes;
  const usedPct = known ? Math.min(100, Math.round((used / breakdown.diskTotalBytes) * 100)) : 0;
  const categories = [...breakdown.categories].sort((a, b) => b.sizeBytes - a.sizeBytes);
  const clearable = categories.filter((c) => c.clearable).reduce((sum, c) => sum + c.sizeBytes, 0);
  const share = (bytes: number) => (total > 0 ? (bytes / total) * 100 : 0);
  const shareLabel = (bytes: number) => (bytes > 0 && share(bytes) < 1 ? "<1%" : `${Math.round(share(bytes))}%`);

  return (
    <div className="yz-page">
      <PageHeader
        title="Storage"
        subtitle="See how the launcher uses your disk and clear files it can download again."
        actions={
          <button onClick={refresh} className="yz-btn-secondary">
            <RefreshCw size={14} className={loading ? "animate-spin" : ""} /> Refresh
          </button>
        }
      />

      <StatRow stats={[
        { label: "Launcher data", value: formatBytes(total) },
        { label: "Your own data", value: formatBytes(total - clearable), hint: "Never cleared from here" },
        { label: "Can be cleared", value: formatBytes(clearable), hint: "Downloads again when needed" },
        { label: "Free on this drive", value: known ? formatBytes(breakdown.diskFreeBytes) : "Unknown" },
      ]} />

      <PageColumns label="Drive" aside={<>
        <SidePanel title="This drive" icon={HardDrive}>
          <div className="yz-progress mb-4" role="meter" aria-label="Drive usage" aria-valuemin={0} aria-valuemax={100} aria-valuenow={usedPct}>
            <div style={{ width: `${usedPct}%` }} />
          </div>
          <Facts rows={known ? [
            ["Used", `${formatBytes(used)} (${usedPct}%)`],
            ["Free", formatBytes(breakdown.diskFreeBytes)],
            ["Size", formatBytes(breakdown.diskTotalBytes)],
          ] : [["Drive", "Could not be read"]]} />
          <button
            onClick={() => window.noxara.openDataDirectory().catch((e) => toast.error("Couldn't open the folder", e instanceof Error ? e.message : undefined))}
            className="yz-btn-secondary mt-4 w-full"
          >
            <FolderOpen size={14} /> Open data folder
          </button>
        </SidePanel>
        <SidePanel title="What is safe to clear" icon={Info}>
          <p className="text-xs text-noxara-muted">
            Clearing never touches your worlds, mods, backups or skins. The next launch takes longer, because the cleared files download again.
          </p>
        </SidePanel>
      </>}>
        <section>
          <SectionTitle title="Where the space goes" />
          <div className="yz-card p-5">
            <div className="yz-share" aria-hidden="true">
              {categories.filter((c) => share(c.sizeBytes) >= 0.5).map((c, i) => (
                <span key={c.id} style={{ width: `${share(c.sizeBytes)}%`, opacity: SHADES[Math.min(i, SHADES.length - 1)] }} />
              ))}
            </div>
            <ul className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-xs text-noxara-muted">
              {categories.filter((c) => c.sizeBytes > 0).slice(0, SHADES.length).map((c, i) => (
                <li key={c.id} className="inline-flex items-center gap-2">
                  <span className="h-2 w-2 bg-noxara-white" style={{ opacity: SHADES[i] }} /> {c.label} {shareLabel(c.sizeBytes)}
                </li>
              ))}
              {total === 0 && <li>Nothing stored yet</li>}
            </ul>
          </div>
        </section>

        <section>
          <SectionTitle title="Everything Noxara stores" />
          <div className="grid gap-3 md:grid-cols-2">
            {categories.map((c) => (
              <div key={c.id} className="yz-card yz-tile flex flex-col px-4 py-3.5">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="text-sm font-medium">{c.label}</span>
                  <span className="text-sm tabular-nums">{formatBytes(c.sizeBytes)}</span>
                </div>
                <p className="mb-3 mt-1 text-xs text-noxara-muted">{c.hint}</p>
                <div className="mt-auto flex items-center justify-between gap-3">
                  <span className="text-xs text-noxara-subtle">{shareLabel(c.sizeBytes)} of launcher data</span>
                  {c.clearable ? (
                    <button
                      onClick={() => handleClear(c.id)}
                      disabled={clearing === c.id || c.sizeBytes === 0}
                      className="yz-btn-secondary px-2.5 py-1 text-xs disabled:opacity-40"
                    >
                      {clearing === c.id ? <Loader2 size={12} className="animate-spin" /> : <Trash2 size={12} />} Clear
                    </button>
                  ) : (
                    <span className="py-1 text-xs text-noxara-muted">Your data</span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      </PageColumns>
    </div>
  );
}
