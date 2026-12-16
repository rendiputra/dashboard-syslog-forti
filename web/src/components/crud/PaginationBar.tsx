import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";

interface PaginationBarProps {
  /** Number of rows returned for this page from the backend. */
  rowsReturned: number;
  /** Requested limit (backend does not send a total). */
  limit: number;
  /** Current offset. */
  offset: number;
  onOffsetChange: (offset: number) => void;
}

/**
 * Next is enabled only when rowsReturned === limit because the backend does not
 * return a total; Previous is enabled whenever offset > 0.
 */
export function PaginationBar({ rowsReturned, limit, offset, onOffsetChange }: PaginationBarProps) {
  const canNext = rowsReturned === limit && limit > 0;
  const canPrev = offset > 0;
  const page = Math.floor(offset / Math.max(1, limit)) + 1;
  return (
    <div className="flex items-center justify-between gap-3">
      <p className="text-xs text-muted-foreground tabular-nums" aria-live="polite">
        Page {page} · {rowsReturned} rows (limit {limit})
      </p>
      <div className="flex gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={!canPrev}
          onClick={() => onOffsetChange(Math.max(0, offset - limit))}
          aria-label="Previous page"
        >
          <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          Previous
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={!canNext}
          onClick={() => onOffsetChange(offset + limit)}
          aria-label="Next page"
        >
          Next
          <ChevronRight className="h-4 w-4" aria-hidden="true" />
        </Button>
      </div>
    </div>
  );
}
