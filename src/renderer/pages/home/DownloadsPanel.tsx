import { Link } from "react-router-dom";
import {
  Archive,
  ArrowRight,
  Coffee,
  Download,
  FolderOpen,
  Image as ImageIcon,
  Loader2,
  Package,
  Wrench,
  X,
} from "lucide-react";
import type { ActivityRecord, ActivityType } from "@shared/types/ipc";
import { useActivityStore, selectActive } from "../../stores/useActivityStore";
import { formatBytes, formatSpeed } from "../../utils/format";
import { toast } from "../../stores/useToastStore";

const TYPE_ICONS: Record<ActivityType, typeof Package> = {
  minecraft: Download,
  java: Coffee,
  mod: Package,
  content: ImageIcon,
  modpack: Archive,
  loader: Wrench,
  instance: FolderOpen,
  backup: FolderOpen,
};

function percentOf(activity: ActivityRecord): number | null {
  const { progress } = activity;
  if (progress.progress !== undefined && progress.progress >= 0) {
    return Math.round(Math.min(1, progress.progress) * 100);
  }
  const total = progress.totalBytes ?? 0;
  const current = progress.currentBytes ?? 0;
  if (total > 0) return Math.round(Math.max(0, Math.min(1, current / total)) * 100);
  return null;
}

export function DownloadsPanel() {
  const activities = useActivityStore((s) => s.activities);
  const active = selectActive(activities).slice(0, 3);

  async function handleCancel(id: string) {
    try {
      await window.noxara.cancelActivity(id);
      toast.success("Operation cancelled");
    } catch (e) {
      toast.error("Couldn't cancel", e instanceof Error ? e.message : undefined);
    }
  }

  return (
    <section className="yz-panel" aria-labelledby="yz-downloads-heading">
      <header className="yz-panel-head">
        <h2 id="yz-downloads-heading" className="yz-label inline-flex items-center gap-2">
          <Download size={13} /> Downloads
        </h2>
        <Link
          to="/downloads"
          className="inline-flex items-center gap-1 text-[11px] text-noxara-muted hover:text-noxara-text yz-focus-ring"
        >
          View all <ArrowRight size={11} />
        </Link>
      </header>

      <div className="px-4 pb-4">
        {active.length === 0 ? (
          <div className="py-5 text-center">
            <Download size={20} strokeWidth={1.4} className="mx-auto mb-3 text-noxara-muted" />
            <p className="text-sm text-noxara-subtle">You're all caught up</p>
            <p className="mt-1 text-xs text-noxara-muted">New installs and updates will appear here.</p>
          </div>
        ) : (
          active.map((activity) => {
            const Icon = activity.type === "loader" ? Wrench : TYPE_ICONS[activity.type];
            const percent = percentOf(activity);
            const speed = formatSpeed(activity.progress.speedBytesPerSec);
            const total = activity.progress.totalBytes ?? 0;
            const current = activity.progress.currentBytes ?? 0;
            return (
              <div key={activity.id} className="yz-download-row">
                <div className="flex items-start gap-2.5">
                  <span className="yz-download-icon" aria-hidden="true">
                    {activity.type === "loader" ? (
                      <Icon size={15} className="animate-pulse" />
                    ) : (
                      <Icon size={15} />
                    )}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="truncate text-sm font-medium text-noxara-text">{activity.title}</p>
                      {activity.cancellable && (
                        <button
                          onClick={() => handleCancel(activity.id)}
                          className="grid h-6 w-6 shrink-0 place-items-center rounded text-noxara-muted hover:bg-noxara-surface hover:text-noxara-error yz-focus-ring"
                          aria-label={`Cancel ${activity.title}`}
                        >
                          <X size={12} />
                        </button>
                      )}
                    </div>
                    <div className="mt-2">
                      {percent === null ? (
                        <div className="yz-progress yz-progress-indeterminate" role="progressbar" aria-label={`${activity.title} progress unknown`} />
                      ) : (
                        <div
                          className="yz-progress"
                          role="progressbar"
                          aria-label={`${activity.title} progress`}
                          aria-valuemin={0}
                          aria-valuemax={100}
                          aria-valuenow={percent}
                        >
                          <div style={{ width: `${percent}%` }} />
                        </div>
                      )}
                    </div>
                    <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] text-noxara-muted">
                      <span className="truncate tabular-nums">
                        {total > 0
                          ? `${formatBytes(current)} / ${formatBytes(total)}${percent !== null ? ` (${percent}%)` : ""}`
                          : percent !== null ? `${percent}% · ${activity.description ?? "In progress"}` : activity.description ?? "In progress…"}
                      </span>
                      <span className="shrink-0 tabular-nums">{speed}</span>
                    </div>
                  </div>
                </div>
              </div>
            );
          })
        )}
        {active.length > 0 && (
          <p className="mt-2 flex items-center gap-1.5 text-[11px] text-noxara-muted">
            <Loader2 size={11} className="animate-spin" />
            {active.length === 1 ? "1 operation in progress" : `${active.length} operations in progress`}
          </p>
        )}
      </div>
    </section>
  );
}
