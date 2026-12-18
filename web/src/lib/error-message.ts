import { ApiError } from "@/lib/api/client";

/**
 * Maps API failures to professional English guidance for mutation toasts/inline errors.
 * Never surfaces raw backend codes or Indonesian legacy hints.
 */
export function englishErrorHint(error: unknown, fallback: string): string {
  if (!(error instanceof ApiError)) return fallback;
  switch (error.code) {
    case "clickhouse_timeout":
    case "clickhouse_limit":
      return "This query is too large. Try a shorter time range or add a filter.";
    case "unauthorized":
      return "Your session has expired. Sign in again.";
    case "forbidden":
      return "Your role does not have permission to perform this action.";
    case "validation":
      return fallback;
    case "not_found":
      return "The requested record no longer exists. Refresh and try again.";
    case "conflict":
      return "A record with the same identifier already exists.";
    case "network":
      return "Unable to reach the server. Check your connection and try again.";
    default:
      return fallback;
  }
}
