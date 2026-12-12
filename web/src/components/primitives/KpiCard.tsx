import type { ReactNode } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

export type KpiStatus = "ok" | "warning" | "critical" | "neutral";

const statusVariant: Record<KpiStatus, "default" | "secondary" | "destructive" | "outline"> = {
  ok: "secondary",
  warning: "outline",
  critical: "destructive",
  neutral: "outline",
};

interface KpiCardProps {
  title: string;
  /** Nilai utama yang sudah diformat pemanggil (tabular-nums diterapkan). */
  value: ReactNode;
  /** Teks penjelasan singkat di bawah nilai (metodologi/status). */
  description?: string;
  status?: KpiStatus;
  statusLabel?: string;
  icon?: ReactNode;
}

/** Kartu KPI ramah bisnis: judul jelas, angka tabular, badge status, subteks. */
export function KpiCard({ title, value, description, status = "neutral", statusLabel, icon }: KpiCardProps) {
  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between space-y-0 pb-2">
        <CardTitle className="text-sm font-medium text-muted-foreground">{title}</CardTitle>
        {icon ? <span aria-hidden="true">{icon}</span> : null}
      </CardHeader>
      <CardContent>
        <div className="flex flex-wrap items-end gap-2">
          <span className="text-2xl font-bold tabular-nums tracking-tight">{value}</span>
          {statusLabel ? (
            <Badge variant={statusVariant[status]} className={cn(status === "ok" && "border-emerald-600/40 text-emerald-700 dark:text-emerald-300")}>
              {statusLabel}
            </Badge>
          ) : null}
        </div>
        {description ? <p className="mt-1 text-xs text-muted-foreground text-pretty">{description}</p> : null}
      </CardContent>
    </Card>
  );
}
