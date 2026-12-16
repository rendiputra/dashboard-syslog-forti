import { Circle, CircleAlert, Info, ShieldAlert, TriangleAlert, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export type SeverityLevel = "critical" | "high" | "medium" | "low" | "info";

const severityStyles: Record<
  SeverityLevel,
  { className: string; icon: LucideIcon; label: string }
> = {
  critical: {
    className: "border-severity-critical-border bg-severity-critical-bg text-severity-critical-fg",
    icon: ShieldAlert,
    label: "Critical",
  },
  high: {
    className: "border-severity-high-border bg-severity-high-bg text-severity-high-fg",
    icon: TriangleAlert,
    label: "High",
  },
  medium: {
    className: "border-severity-medium-border bg-severity-medium-bg text-severity-medium-fg",
    icon: CircleAlert,
    label: "Medium",
  },
  low: {
    className: "border-severity-low-border bg-severity-low-bg text-severity-low-fg",
    icon: Circle,
    label: "Low",
  },
  info: {
    className: "border-severity-info-border bg-severity-info-bg text-severity-info-fg",
    icon: Info,
    label: "Info",
  },
};

export interface SeverityBadgeProps {
  severity: SeverityLevel;
  label?: string;
  className?: string;
}

/** UTM severity badge; always renders both an icon and a visible text label. */
export function SeverityBadge({ severity, label, className }: SeverityBadgeProps) {
  const { className: tone, icon: Icon, label: defaultLabel } = severityStyles[severity];
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium",
        tone,
        className,
      )}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{label ?? defaultLabel}</span>
    </span>
  );
}
