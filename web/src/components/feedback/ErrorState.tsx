import { AlertTriangle, RotateCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/primitives/CopyButton";
import { cn } from "@/lib/utils";

export interface ErrorDescription {
  title: string;
  reason: string;
  guidance: string;
  code?: string;
  details?: string;
}

interface ErrorLike {
  code?: unknown;
  message?: unknown;
  hint?: unknown;
  status?: unknown;
}

function readErrorLike(error: unknown): ErrorLike | null {
  if (typeof error === "object" && error !== null) return error as ErrorLike;
  return null;
}

function technicalDetailsFrom(error: unknown, fallback?: string): string | undefined {
  if (typeof error === "string") return error || fallback;
  const like = readErrorLike(error);
  if (!like) return fallback;
  const parts: string[] = [];
  if (typeof like.code === "string" && like.code) parts.push(`Code: ${like.code}`);
  if (typeof like.status === "number") parts.push(`Status: ${like.status}`);
  if (typeof like.message === "string" && like.message) parts.push(like.message);
  else if (typeof like.hint === "string" && like.hint) parts.push(like.hint);
  if (parts.length === 0) return fallback;
  return parts.join("\n");
}

/**
 * Maps known API/ClickHouse failures to plain-language title, reason, guidance,
 * and raw technical details. Unknown errors keep a safe fallback message.
 */
export function describeError(error: unknown, fallbackMessage?: string): ErrorDescription {
  const like = readErrorLike(error);
  const code = typeof like?.code === "string" ? like.code : undefined;
  const message =
    typeof error === "string"
      ? error
      : typeof like?.message === "string"
        ? like.message
        : typeof like?.hint === "string"
          ? like.hint
          : fallbackMessage;
  const details = technicalDetailsFrom(error, fallbackMessage);

  if (code === "clickhouse_timeout") {
    return {
      title: "The query took too long",
      reason: "ClickHouse stopped this query after the 30-second limit.",
      guidance: "This query is too large. Try a shorter time range or add a filter.",
      code,
      details,
    };
  }

  if (code === "clickhouse_limit") {
    return {
      title: "The query reached the data limit",
      reason: "This query would read more than the 50 million row guardrail.",
      guidance: "This query is too large. Try a shorter time range or add a filter.",
      code,
      details,
    };
  }

  if (code === "network" || like?.status === 0) {
    return {
      title: "Unable to reach the server",
      reason: "The dashboard could not connect to the API.",
      guidance: "Check your connection and try again.",
      code: code ?? "network",
      details,
    };
  }

  if (code === "partial" || code === "partial_data") {
    return {
      title: "Some data could not be loaded",
      reason: "Part of this view is temporarily unavailable.",
      guidance: "Try again or narrow the filters; the rest of the page is still available.",
      code,
      details,
    };
  }

  return {
    title: "Couldn't load this data",
    reason: message || "An unexpected error occurred while loading this view.",
    guidance: "Try again. If the issue continues, narrow the time range or add a filter.",
    code,
    details,
  };
}

export interface ErrorStateProps {
  title?: string;
  reason?: string;
  guidance?: string;
  code?: string;
  details?: string;
  error?: unknown;
  errorCode?: string;
  errorMessage?: string;
  onRetry?: () => void;
  retryLabel?: string;
  className?: string;
}

export function ErrorState({
  title,
  reason,
  guidance,
  code,
  details,
  error,
  errorCode,
  errorMessage,
  onRetry,
  retryLabel = "Try again",
  className,
}: ErrorStateProps) {
  const input = error ?? (errorCode ? { code: errorCode, message: errorMessage } : errorMessage);
  const mapped = describeError(input, errorMessage);
  const resolvedTitle = title ?? mapped.title;
  const resolvedReason = reason ?? mapped.reason;
  const resolvedGuidance = guidance ?? mapped.guidance;
  const resolvedCode = code ?? mapped.code;
  const rawDetails = details ?? mapped.details;
  const technicalText = [resolvedCode ? `Code: ${resolvedCode}` : null, rawDetails ?? resolvedReason]
    .filter(Boolean)
    .join("\n");

  return (
    <div
      role="alert"
      className={cn(
        "flex w-full flex-col items-center gap-3 rounded-lg border border-danger-border bg-danger-bg/40 px-4 py-8 text-center",
        className,
      )}
    >
      <AlertTriangle className="h-8 w-8 text-danger-fg" aria-hidden="true" />
      <div className="space-y-1">
        <p className="type-card-title">{resolvedTitle}</p>
        <p className="max-w-xl text-sm text-foreground text-pretty">{resolvedReason}</p>
        <p className="max-w-xl text-sm text-muted-foreground text-pretty">{resolvedGuidance}</p>
      </div>
      {onRetry ? (
        <Button type="button" variant="outline" onClick={onRetry}>
          <RotateCw className="h-4 w-4" aria-hidden="true" />
          {retryLabel}
        </Button>
      ) : null}
      <details className="mt-1 w-full max-w-xl rounded-md border border-border bg-card text-left">
        <summary className="flex min-h-11 cursor-pointer items-center px-3 text-sm font-medium text-foreground">
          Technical details
        </summary>
        <div className="space-y-2 border-t border-border p-3">
          <div className="flex items-start justify-between gap-2">
            <pre className="min-w-0 flex-1 whitespace-pre-wrap break-words font-mono text-xs text-muted-foreground">
              {technicalText}
            </pre>
            <CopyButton value={technicalText} label="technical details" />
          </div>
        </div>
      </details>
    </div>
  );
}
