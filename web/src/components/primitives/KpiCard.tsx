import type { ReactNode } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { SkeletonKpi } from "@/components/feedback/SkeletonKpi";
import { StatusBadge, type StatusBadgeStatus } from "@/components/primitives/StatusBadge";
import { cn } from "@/lib/utils";

export type KpiStatus = "ok" | "warning" | "critical" | "danger" | "info" | "neutral";

function toStatusBadgeStatus(status: KpiStatus): StatusBadgeStatus {
  return status === "critical" ? "danger" : status;
}

export interface KpiCardProps {
  title: string;
  /** Main value already formatted by the caller (tabular-nums is applied here). */
  value: ReactNode;
  description?: string;
  status?: KpiStatus;
  statusLabel?: string;
  icon?: ReactNode;
  trend?: ReactNode;
  isLoading?: boolean;
  className?: string;
}

/** Business-friendly KPI card: clear title, tabular value, optional status badge and caption. */
export function KpiCard({
  title,
  value,
  description,
  status = "neutral",
  statusLabel,
  icon,
  trend,
  isLoading = false,
  className,
}: KpiCardProps) {
  if (isLoading) return <SkeletonKpi className={className} />;

  return (
    <Card className={cn(className)}>
      <CardHeader className="flex flex-row items-start justify-between space-y-0 pb-2">
        <CardTitle className="text-sm font-medium text-muted-foreground">{title}</CardTitle>
        {icon ? <span aria-hidden="true">{icon}</span> : null}
      </CardHeader>
      <CardContent>
        <div className="flex flex-wrap items-end gap-2">
          <span className="type-kpi-value">{value}</span>
          {statusLabel ? (
            <StatusBadge status={toStatusBadgeStatus(status)} label={statusLabel} />
          ) : null}
        </div>
        {trend ? <div className="mt-2 text-xs text-muted-foreground">{trend}</div> : null}
        {description ? (
          <p className="mt-1 text-xs text-muted-foreground text-pretty">{description}</p>
        ) : null}
      </CardContent>
    </Card>
  );
}
