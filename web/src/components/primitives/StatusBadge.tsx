import { CheckCircle2, Circle, CircleAlert, Info, TriangleAlert, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export type StatusBadgeStatus = "ok" | "warning" | "danger" | "info" | "neutral";

const statusStyles: Record<StatusBadgeStatus, { className: string; icon: LucideIcon }> = {
  ok: { className: "border-success-border bg-success-bg text-success-fg", icon: CheckCircle2 },
  warning: { className: "border-warning-border bg-warning-bg text-warning-fg", icon: TriangleAlert },
  danger: { className: "border-danger-border bg-danger-bg text-danger-fg", icon: CircleAlert },
  info: { className: "border-info-border bg-info-bg text-info-fg", icon: Info },
  neutral: { className: "border-border bg-muted text-muted-foreground", icon: Circle },
};

export interface StatusBadgeProps {
  status: StatusBadgeStatus;
  label: string;
  className?: string;
}

/** Text + icon status badge; color is never the only signal. */
export function StatusBadge({ status, label, className }: StatusBadgeProps) {
  const { className: tone, icon: Icon } = statusStyles[status];
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium",
        tone,
        className,
      )}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}
