import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";

// Every page is built from the same parts: a header, one row of facts, the content, and
// a side column. Keep new pages on these so no page looks emptier than the others.

export interface Stat {
  label: string;
  value: ReactNode;
  hint?: string;
}

/** The row of facts under the page title. */
export function StatRow({ stats }: { stats: Stat[] }) {
  return (
    <dl className="yz-stats">
      {stats.map((stat) => (
        <div key={stat.label} className="yz-stat">
          <dt>{stat.label}</dt>
          <dd title={typeof stat.value === "string" ? stat.value : undefined}>{stat.value}</dd>
          {stat.hint && <p>{stat.hint}</p>}
        </div>
      ))}
    </dl>
  );
}

/** Content on the left, side column on the right. They stack in a narrow window. */
export function PageColumns({ children, aside, label }: { children: ReactNode; aside: ReactNode; label: string }) {
  return (
    <div className="yz-columns">
      <div className="min-w-0 space-y-6">{children}</div>
      <aside className="yz-aside" aria-label={label}>{aside}</aside>
    </div>
  );
}

/** A box in the side column. */
export function SidePanel({ title, icon: Icon, action, children }: {
  title: string;
  icon?: LucideIcon;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="yz-panel" aria-label={title}>
      <header className="yz-panel-head">
        <h2 className="yz-label inline-flex items-center gap-2 min-w-0">
          {Icon && <Icon size={14} className="shrink-0" />}
          <span className="truncate">{title}</span>
        </h2>
        {action}
      </header>
      <div className="px-5 pb-5 pt-1">{children}</div>
    </section>
  );
}

/** Heading above a block of content. */
export function SectionTitle({ title, note, action }: { title: string; note?: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-3 flex items-end justify-between gap-3">
      <div className="min-w-0">
        <h2 className="yz-label">{title}</h2>
        {note && <p className="mt-0.5 text-xs text-noxara-muted">{note}</p>}
      </div>
      {action}
    </div>
  );
}

/** Label on the left, value on the right. */
export function Facts({ rows }: { rows: Array<[string, ReactNode]> }) {
  return (
    <dl className="yz-facts">
      {rows.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}
