import type { ReactNode } from "react";

interface KpiCardProps {
  title: string;
  value: string;
  subtitle?: string;
  badge?: string;
  badgeTone?: "emerald" | "amber" | "indigo" | "slate";
  icon?: ReactNode;
}

const BADGE_STYLES: Record<NonNullable<KpiCardProps["badgeTone"]>, string> = {
  emerald: "bg-dc-cyan/15 text-dc-cyan-text border-dc-cyan/30",
  amber: "bg-dc-amber/15 text-dc-amber border-dc-amber/30",
  indigo: "bg-dc-indigo/15 text-dc-indigo border-dc-indigo/30",
  slate: "bg-dc-neutral/15 text-dc-neutral border-dc-line",
};

export function KpiCard({
  title,
  value,
  subtitle,
  badge,
  badgeTone = "indigo",
  icon,
}: KpiCardProps) {
  return (
    <div className="rounded-xl border border-dc-line bg-dc-surface p-5 transition hover:border-dc-control">
      <div className="flex items-start justify-between gap-3">
        <span className="text-xs font-medium text-dc-muted">{title}</span>
        {icon && (
          <div aria-hidden="true" className="rounded-lg bg-dc-raised p-2 text-dc-muted">
            {icon}
          </div>
        )}
      </div>

      <div className="mt-3 flex flex-wrap items-baseline gap-2.5">
        <span className="font-display text-2xl font-semibold tracking-tight text-dc-ink tabular-nums">
          {value}
        </span>
        {badge && (
          <span
            className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium ${BADGE_STYLES[badgeTone]}`}
          >
            {badge}
          </span>
        )}
      </div>

      {subtitle && <p className="mt-1.5 text-xs text-dc-muted">{subtitle}</p>}
    </div>
  );
}
