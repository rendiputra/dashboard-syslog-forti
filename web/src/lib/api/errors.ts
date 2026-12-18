/**
 * Maps backend error codes to friendly user-facing guidance.
 * ClickHouse codes originate from clickhouse.MapCHError (query.go):
 * 504 clickhouse_timeout, 422 clickhouse_limit, 400 validation.
 */
export function friendlyMessage(code: string, fallback: string): string {
  switch (code) {
    case "clickhouse_timeout":
      return "This query is too large for the selected range. Narrow the time range or add a device filter (devid/vd), then try again.";
    case "clickhouse_limit":
      return "The query exceeded the safe data limit. Narrow the time range or add a device filter, then try again.";
    case "forbidden":
      return "You do not have permission to access this page with your role.";
    case "unauthorized":
      return "Your session has expired or you are not signed in. Sign in again.";
    case "validation":
      return fallback || "Invalid input. Check the time range and device filters.";
    case "not_found":
      return "No data was found for the selected filters.";
    case "conflict":
      return fallback || "This record already exists (duplicate).";
    default:
      return fallback || "Something went wrong. Try again in a moment.";
  }
}
