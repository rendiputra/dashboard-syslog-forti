import type { GlobalFilters } from "@/hooks/useGlobalFilters";
import { CopyButton } from "@/components/primitives/CopyButton";

export interface DeviceFilterCellProps {
  devid: string;
  filters: GlobalFilters;
}

export function DeviceFilterCell({ devid, filters }: DeviceFilterCellProps) {
  return (
    <span className="inline-flex min-w-0 items-center gap-1">
      <button
        type="button"
        onClick={() => filters.setDevid(devid)}
        aria-label={`Filter by device ${devid}`}
        className="type-mono-data inline-flex min-h-11 min-w-11 items-center whitespace-nowrap rounded-sm px-1 text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
      >
        {devid}
      </button>
      <CopyButton value={devid} label="device" />
    </span>
  );
}
