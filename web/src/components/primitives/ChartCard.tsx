import type { ReactNode } from "react";
import { AlertTriangle, Inbox, RotateCw } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

interface ChartCardProps {
  title: string;
  description?: string;
  isLoading?: boolean;
  isError?: boolean;
  errorMessage?: string;
  isEmpty?: boolean;
  emptyMessage?: string;
  onRetry?: () => void;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}

/**
 * Kartu grafik standar: skeleton saat loading, empty-state, dan error
 * (termasuk clickhouse_limit/timeout) dengan tombol Coba lagi.
 */
export function ChartCard({
  title,
  description,
  isLoading,
  isError,
  errorMessage,
  isEmpty,
  emptyMessage = "Tidak ada data pada rentang dan filter terpilih.",
  onRetry,
  action,
  children,
  className,
}: ChartCardProps) {
  return (
    <Card className={cn(className)}>
      <CardHeader className="flex flex-row items-start justify-between space-y-0 pb-2">
        <div className="min-w-0">
          <CardTitle className="text-base">{title}</CardTitle>
          {description ? <CardDescription>{description}</CardDescription> : null}
        </div>
        {action}
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <div className="space-y-3" aria-busy="true" aria-label="Memuat data…">
            <Skeleton className="h-4 w-1/3" />
            <Skeleton className="h-48 w-full" />
            <Skeleton className="h-4 w-1/2" />
          </div>
        ) : isError ? (
          <div className="flex flex-col items-center gap-3 py-10 text-center" role="alert">
            <AlertTriangle className="h-8 w-8 text-destructive" aria-hidden="true" />
            <p className="max-w-md text-sm text-muted-foreground text-pretty">
              {errorMessage ?? "Gagal memuat data. Coba lagi beberapa saat."}
            </p>
            {onRetry ? (
              <Button type="button" variant="outline" size="sm" onClick={onRetry}>
                <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
                Coba lagi
              </Button>
            ) : null}
          </div>
        ) : isEmpty ? (
          <div className="flex flex-col items-center gap-3 py-10 text-center">
            <Inbox className="h-8 w-8 text-muted-foreground" aria-hidden="true" />
            <p className="max-w-md text-sm text-muted-foreground text-pretty">{emptyMessage}</p>
          </div>
        ) : (
          children
        )}
      </CardContent>
    </Card>
  );
}
