import type { ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/feedback/EmptyState";
import { SkeletonTable } from "@/components/feedback/SkeletonTable";
import { cn } from "@/lib/utils";

export interface DataTableShellProps {
  /** Table content (prefer using Table primitives in the caller). */
  children: ReactNode;
  isLoading?: boolean;
  isEmpty?: boolean;
  emptyMessage?: string;
  /** URL-based pagination planned for Phase 5; currently controls + text status. */
  page?: number;
  pageSize?: number;
  total?: number;
  onPageChange?: (page: number) => void;
  className?: string;
}

/** Backward-compatible table shell with skeleton loading, empty state and pagination. */
export function DataTableShell({
  children,
  isLoading,
  isEmpty,
  emptyMessage = "No data for the selected range and filters.",
  page = 1,
  pageSize = 50,
  total,
  onPageChange,
  className,
}: DataTableShellProps) {
  const totalPages = total !== undefined ? Math.max(1, Math.ceil(total / pageSize)) : undefined;

  return (
    <div className={cn("space-y-3", className)}>
      <div
        className={cn(
          "overflow-x-auto rounded-lg border border-border",
          !isLoading && !isEmpty && "bg-card",
        )}
        aria-busy={isLoading || undefined}
      >
        {isLoading ? (
          <SkeletonTable className="border-0" />
        ) : isEmpty ? (
          <EmptyState description={emptyMessage} className="py-10" />
        ) : (
          children
        )}
      </div>
      {onPageChange && total !== undefined ? (
        <div className="flex items-center justify-between gap-3">
          <p className="text-xs text-muted-foreground tabular-nums" aria-live="polite">
            Page {page} of {totalPages} · {total.toLocaleString("en-US")} rows
          </p>
          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={page <= 1}
              onClick={() => onPageChange(page - 1)}
              aria-label="Previous page"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              Previous
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={totalPages !== undefined && page >= totalPages}
              onClick={() => onPageChange(page + 1)}
              aria-label="Next page"
            >
              Next
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
