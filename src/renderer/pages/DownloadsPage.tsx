import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  Coffee,
  Download,
  FolderOpen,
  Hammer,
  Image,
  Package,
  RotateCcw,
  Settings2,
  ShieldCheck,
  Trash2,
  Wrench,
  X,
  XCircle,
} from "lucide-react";
import { useActivityStore, selectRecent } from "../stores/useActivityStore";
import { selectActive } from "../components/ActivityIndicator";
import { formatBytes, formatSpeed, formatEta } from "../utils/format";
import { EmptyState } from "../components/EmptyState";
import { PageHeader } from "../components/PageHeader";
import { Facts, PageColumns, SectionTitle, SidePanel, StatRow } from "../components/PageParts";
import { toast } from "../stores/useToastStore";
import type { ActivityRecord, ActivityType, LauncherSettings } from "@shared/types/ipc";

const TYPE_ICONS: Record<ActivityType, typeof Package> = {
  minecraft: Download,
  java: Coffee,
  mod: Package,
  content: Image,
  modpack: Archive,
  loader: Wrench,
  instance: FolderOpen,
  backup: FolderOpen,
};

/** Null when the backend has not reported enough information to know the total. */
function percentOf(a: ActivityRecord): number | null {
  const { progress } = a;
  const pct = progress.progress;
  if (pct !== undefined && pct >= 0) {
    return Math.round(Math.min(1, pct) * 100);
  }
  const total = progress.totalBytes ?? 0;
  const current = progress.currentBytes ?? 0;
  if (total > 0) {
    return Math.round((current / total) * 100);
  }
  return null;
}

function ProgressBar({ percent, tone = "default" }: { percent: number | null; tone?: "default" | "error" }) {
  const clamped = percent === null ? null : Math.max(0, Math.min(100, percent));
  return (
    <div
      className="yz-progress"
      role="progressbar"
      aria-label="Download progress"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={clamped ?? undefined}
    >
      <div
        className={`h-full ${
          clamped === null ? "w-full yz-progress-indeterminate" : tone === "error" ? "bg-noxara-error" : "bg-noxara-white"
        }`}
        style={clamped === null ? undefined : { width: `${clamped}%` }}
      />
    </div>
  );
}

function metaLine(a: ActivityRecord): string {
  const { progress } = a;
  const parts: string[] = [];
  if (progress.completedFiles !== undefined && progress.totalFiles !== undefined && progress.totalFiles > 0) {
    parts.push(`file ${progress.completedFiles}/${progress.totalFiles}`);
  } else {
    const total = progress.totalBytes ?? 0;
    const current = progress.currentBytes ?? 0;
    if (total > 0) {
      parts.push(`${formatBytes(current)} / ${formatBytes(total)}`);
    } else if (current > 0) {
      parts.push(formatBytes(current));
    }
  }
  if (progress.currentFile) parts.push(progress.currentFile);
  return parts.join(" · ");
}

function ActiveRow({ a, onCancel }: { a: ActivityRecord; onCancel: (id: string) => void }) {
  const Icon = a.type === "loader" ? Hammer : TYPE_ICONS[a.type];
  const speed = formatSpeed(a.progress.speedBytesPerSec);
  const eta = formatEta(a.progress.etaSeconds);
  const percent = percentOf(a);
  const meta = [metaLine(a), percent !== null ? `${percent}%` : ""].filter(Boolean).join(" · ");

  return (
    <div className="yz-card yz-tile px-4 py-3">
      <div className="flex items-center justify-between gap-3 mb-1.5">
        <div className="flex items-center gap-2 text-sm text-noxara-text min-w-0">
          <Icon size={14} className={`${a.type === "loader" ? "text-noxara-subtle animate-pulse" : "text-noxara-subtle animate-spin"} shrink-0`} />
          <span className="truncate">{a.title}</span>
        </div>
        <span className="text-xs text-noxara-muted shrink-0 tabular-nums">
          {meta || (a.description ?? "Working…")}
        </span>
      </div>
      <ProgressBar percent={percent} tone={a.status === "failed" ? "error" : "default"} />
      <div className="flex items-center justify-between mt-1.5 text-[11px] text-noxara-muted">
        <span className="truncate">{a.description ?? progressLabel(a)}</span>
        <div className="flex items-center gap-3 shrink-0">
          <span className="tabular-nums">
            {speed && <span>{speed}</span>}
            {speed && eta && <span> · </span>}
            {eta && <span>ETA {eta}</span>}
          </span>
          {a.cancellable && (
            <button
              onClick={() => onCancel(a.id)}
              className="flex items-center gap-1 text-[11px] text-noxara-muted hover:text-noxara-error transition-colors"
              aria-label={`Cancel ${a.title}`}
            >
              <X size={12} /> Cancel
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function progressLabel(a: ActivityRecord): string {
  const percent = percentOf(a);
  return percent === null ? "In progress…" : `${percent}%`;
}

function FinishedRow({ a, onRetry }: { a: ActivityRecord; onRetry: (id: string) => void }) {
  return (
    <div
      className={`yz-card yz-tile px-4 py-3 flex items-center justify-between gap-3 ${
        a.status === "failed" ? "border-noxara-error/30" : ""
      }`}
    >
      <div className="flex items-center gap-2 text-sm min-w-0">
        {a.status === "completed" ? (
          <CheckCircle2 size={15} className="text-noxara-success shrink-0" />
        ) : a.status === "cancelled" ? (
          <XCircle size={15} className="text-noxara-warning shrink-0" />
        ) : (
          <AlertTriangle size={15} className="text-noxara-error shrink-0" />
        )}
        <div className="min-w-0">
          <div className="text-noxara-text truncate">{a.title}</div>
          {a.error && <div className="text-xs text-noxara-error mt-0.5 truncate">{a.error}</div>}
          {a.description && a.status === "completed" && (
            <div className="text-xs text-noxara-muted mt-0.5 truncate">{a.description}</div>
          )}
          {a.status === "failed" && !a.retryable && (
            <div className="text-xs text-noxara-muted mt-0.5">The originating action can be retried from its page.</div>
          )}
        </div>
      </div>
      {a.status === "failed" && a.retryable && (
        <button
          onClick={() => onRetry(a.id)}
          className="yz-btn-secondary text-xs px-2.5 py-1 shrink-0"
          aria-label={`Retry ${a.title}`}
        >
          <RotateCcw size={12} /> Retry
        </button>
      )}
    </div>
  );
}

export default function DownloadsPage() {
  const activities = useActivityStore((s) => s.activities);
  const clearCompleted = useActivityStore((s) => s.clearCompleted);

  const active = selectActive(activities);
  const recent = selectRecent(activities);
  const [settings, setSettings] = useState<LauncherSettings | null>(null);

  useEffect(() => {
    window.noxara.getSettings().then(setSettings).catch(() => setSettings(null));
  }, []);

  async function handleCancel(id: string) {
    try {
      await window.noxara.cancelActivity(id);
      toast.success("Operation cancelled", "You can retry it from this page.");
    } catch (e) {
      toast.error("Couldn't cancel", e instanceof Error ? e.message : undefined);
    }
  }

  async function handleRetry(id: string) {
    try {
      await window.noxara.retryActivity(id);
    } catch (e) {
      toast.error("Couldn't retry", e instanceof Error ? e.message : undefined);
    }
  }

  const failed = recent.filter((a) => a.status === "failed").length;
  const speed = active.reduce((sum, a) => sum + (a.progress.speedBytesPerSec ?? 0), 0);

  return (
    <div className="yz-page">
      <PageHeader
        title="Downloads"
        subtitle="Mods, content, Minecraft files, loader installs, and repairs."
        actions={
          recent.length > 0 && (
            <button onClick={clearCompleted} className="yz-btn-secondary">
              <Trash2 size={14} /> Clear finished
            </button>
          )
        }
      />

      <StatRow stats={[
        { label: "Active", value: active.length },
        { label: "Speed", value: formatSpeed(speed) || "0 B/s" },
        { label: "Finished", value: recent.filter((a) => a.status === "completed").length, hint: "Since the launcher opened" },
        { label: "Failed", value: failed, hint: failed ? "Retry them below" : "No problems" },
      ]} />

      <PageColumns label="Download settings" aside={<>
        <SidePanel
          title="Download settings"
          icon={Settings2}
          action={<Link to="/settings" className="text-xs text-noxara-muted hover:text-noxara-text yz-focus-ring">Change</Link>}
        >
          <Facts rows={[
            ["At the same time", settings ? `${settings.maxConcurrentDownloads} files` : "…"],
            ["Tries per file", settings ? String(settings.downloadRetryCount) : "…"],
            ["Give up after", settings ? `${settings.downloadTimeoutSec} sec` : "…"],
          ]} />
        </SidePanel>
        <SidePanel title="Where files go" icon={FolderOpen}>
          <p className="mb-3 text-xs text-noxara-muted">
            Mods, packs and shaders go into the instance you pick. Minecraft files and Java are shared, so they download only once.
          </p>
          <button
            onClick={() => window.noxara.openDataDirectory().catch((e) => toast.error("Couldn't open the folder", e instanceof Error ? e.message : undefined))}
            className="yz-btn-secondary w-full"
          >
            <FolderOpen size={14} /> Open data folder
          </button>
        </SidePanel>
        <SidePanel title="Checked before use" icon={ShieldCheck}>
          <p className="text-xs text-noxara-muted">
            Files only come from known servers, and a mod or pack that doesn't match its checksum is thrown away.
          </p>
        </SidePanel>
      </>}>
        <section>
          <SectionTitle title="In progress" />
          {active.length > 0 ? (
            <div className="space-y-2">{active.map((a) => <ActiveRow key={a.id} a={a} onCancel={handleCancel} />)}</div>
          ) : (
            <EmptyState
              icon={Download}
              title="Nothing is downloading"
              description="Install something and its progress shows up here."
              action={
                <div className="flex flex-wrap justify-center gap-2">
                  <Link to="/mods" className="yz-btn-secondary">Browse mods</Link>
                  <Link to="/modpacks" className="yz-btn-secondary">Browse modpacks</Link>
                </div>
              }
            />
          )}
        </section>

        <section>
          <SectionTitle title="Finished" note="Cleared when you close the launcher." />
          {recent.length > 0 ? (
            <div className="space-y-2">{recent.map((a) => <FinishedRow key={a.id} a={a} onRetry={handleRetry} />)}</div>
          ) : (
            <div className="yz-card yz-empty p-6 text-center text-sm text-noxara-muted">Finished and failed downloads are listed here.</div>
          )}
        </section>
      </PageColumns>
    </div>
  );
}
