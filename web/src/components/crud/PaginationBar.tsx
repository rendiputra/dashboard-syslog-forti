import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";

interface PaginationBarProps {
  /** Jumlah baris yang dikembalikan halaman ini dari backend. */
  rowsReturned: number;
  /** Limit yang diminta (backend tidak mengirim total). */
  limit: number;
  /** Offset saat ini. */
  offset: number;
  onOffsetChange: (offset: number) => void;
}

/**
 * Pagination Next aktif hanya bila rowsReturned === limit (penegasan D7):
 * backend tidak mengirim total, jadi halaman berikutnya hanya mungkin
 * bila halaman ini penuh. Sebelumnya aktif bila offset > 0.
 */
export function PaginationBar({ rowsReturned, limit, offset, onOffsetChange }: PaginationBarProps) {
  const canNext = rowsReturned === limit && limit > 0;
  const canPrev = offset > 0;
  const page = Math.floor(offset / Math.max(1, limit)) + 1;
  return (
    <div className="flex items-center justify-between gap-3">
      <p className="text-xs text-muted-foreground tabular-nums" aria-live="polite">
        Halaman {page} · {rowsReturned} baris (limit {limit})
      </p>
      <div className="flex gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={!canPrev}
          onClick={() => onOffsetChange(Math.max(0, offset - limit))}
          aria-label="Halaman sebelumnya"
        >
          <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          Sebelumnya
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={!canNext}
          onClick={() => onOffsetChange(offset + limit)}
          aria-label="Halaman berikutnya"
        >
          Berikutnya
          <ChevronRight className="h-4 w-4" aria-hidden="true" />
        </Button>
      </div>
    </div>
  );
}
