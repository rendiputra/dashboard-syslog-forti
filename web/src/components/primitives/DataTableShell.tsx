import type { ReactNode } from "react";
import { ChevronLeft, ChevronRight, Inbox } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export interface DataTableShellProps {
  /** Isi tabel (disarankan memakai komponen Table shadcn di pemanggil). */
  children: ReactNode;
  isLoading?: boolean;
  isEmpty?: boolean;
  emptyMessage?: string;
  /** Pagination berbasis URL di Fase 5; saat ini hanya kontrol + status teks. */
  page?: number;
  pageSize?: number;
  total?: number;
  onPageChange?: (page: number) => void;
  className?: string;
}

/**
 * Shell tabel standar Fase 5: wrapper overflow, empty-state, dan kontrol
 * pagination (Sebelumnya/Berikutnya) dengan status "Halaman X dari Y".
 */
export function DataTableShell({
  children,
  isLoading,
  isEmpty,
  emptyMessage = "Tidak ada data pada rentang dan filter terpilih.",
  page = 1,
  pageSize = 50,
  total,
  onPageChange,
  className,
}: DataTableShellProps) {
  const totalPages = total !== undefined ? Math.max(1, Math.ceil(total / pageSize)) : undefined;

  return (
    <div className={cn("space-y-3", className)}>
      <div className="overflow-x-auto rounded-lg border" aria-busy={isLoading || undefined}>
        {isLoading ? (
          <p className="px-4 py-10 text-center text-sm text-muted-foreground" role="status">
            Memuat data…
          </p>
        ) : isEmpty ? (
          <div className="flex flex-col items-center gap-2 px-4 py-10 text-center">
            <Inbox className="h-6 w-6 text-muted-foreground" aria-hidden="true" />
            <p className="text-sm text-muted-foreground">{emptyMessage}</p>
          </div>
        ) : (
          children
        )}
      </div>
      {onPageChange && total !== undefined ? (
        <div className="flex items-center justify-between gap-3">
          <p className="text-xs text-muted-foreground tabular-nums" aria-live="polite">
            Halaman {page} dari {totalPages} · {total.toLocaleString("id-ID")} baris
          </p>
          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={page <= 1}
              onClick={() => onPageChange(page - 1)}
              aria-label="Halaman sebelumnya"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              Sebelumnya
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={totalPages !== undefined && page >= totalPages}
              onClick={() => onPageChange(page + 1)}
              aria-label="Halaman berikutnya"
            >
              Berikutnya
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
