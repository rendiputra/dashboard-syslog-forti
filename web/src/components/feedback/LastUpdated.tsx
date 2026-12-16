import { RefreshCw } from "lucide-react";
import { cn } from "@/lib/utils";

export interface LastUpdatedProps {
  updatedAt?: number | string | Date | null;
  isFetching?: boolean;
  className?: string;
}

function formatTimestamp(value: number | string | Date | null | undefined): {
  text: string;
  iso?: string;
} {
  if (value === null || value === undefined) return { text: "Not updated yet" };
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return { text: "Not updated yet" };
  return {
    text: new Intl.DateTimeFormat("en-US", {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    }).format(date),
    iso: date.toISOString(),
  };
}

export function LastUpdated({ updatedAt, isFetching = false, className }: LastUpdatedProps) {
  const formatted = formatTimestamp(updatedAt);
  return (
    <p
      className={cn("flex flex-wrap items-center gap-2 text-xs text-muted-foreground", className)}
      aria-live="polite"
    >
      <span>
        Last updated:{" "}
        <time dateTime={formatted.iso} translate="no">
          {formatted.text}
        </time>
      </span>
      {isFetching ? (
        <span className="inline-flex items-center gap-1">
          <RefreshCw className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
          Refreshing…
        </span>
      ) : null}
    </p>
  );
}
