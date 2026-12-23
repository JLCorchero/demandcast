import type { ReactNode } from "react";

interface KpiCardProps {
  title: string;
  value: string;
  subtitle?: string;
  badge?: string;
  badgeTone?: "emerald" | "amber" | "indigo" | "slate";
  icon?: ReactNode;
  compact?: boolean;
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
  compact = false,
}: KpiCardProps) {
  return (
    <div
      className={`min-w-0 rounded-xl border border-dc-line bg-dc-surface transition hover:border-dc-control ${
        compact ? "p-3 sm:p-4" : "p-5"
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <span className="min-w-0 text-xs font-medium text-dc-muted">{title}</span>
        {icon && (
          <div
            aria-hidden="true"
            className={`shrink-0 rounded-lg bg-dc-raised text-dc-muted ${
              compact ? "hidden p-1.5 sm:block" : "p-2"
            }`}
          >
            {icon}
          </div>
        )}
      </div>

      <div
        className={`flex flex-wrap items-baseline ${
          compact ? "mt-1.5 gap-x-2 gap-y-1 sm:mt-2.5" : "mt-3 gap-2.5"
        }`}
      >
        <span
          className={`font-display font-semibold tracking-tight text-dc-ink tabular-nums ${
            compact ? "text-lg leading-tight sm:text-2xl" : "text-2xl"
          }`}
        >
          {value}
        </span>
        {badge && (
          <span
            className={`inline-flex items-center rounded-full border font-medium ${
              compact ? "px-1.5 py-0.5 text-[11px] leading-tight sm:px-2 sm:text-xs" : "px-2 py-0.5 text-xs"
            } ${BADGE_STYLES[badgeTone]}`}
          >
            {badge}
          </span>
        )}
      </div>

      {subtitle && (
        <p className={`text-dc-muted ${compact ? "mt-1 text-[11px] leading-snug sm:mt-1.5 sm:text-xs" : "mt-1.5 text-xs"}`}>
          {subtitle}
        </p>
      )}
    </div>
  );
}
