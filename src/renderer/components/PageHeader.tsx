import type { ReactNode } from "react";

export function PageHeader({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle?: string;
  actions?: ReactNode;
}) {
  return (
    <div className="yz-page-header flex flex-wrap items-center justify-between gap-4">
      <div className="min-w-0">
        <h1 className="text-xl md:text-2xl font-semibold text-noxara-white">{title}</h1>
        {subtitle && <p className="text-xs text-noxara-muted mt-0.5">{subtitle}</p>}
      </div>
      {actions && <div className="flex items-center gap-2 shrink-0">{actions}</div>}
    </div>
  );
}
