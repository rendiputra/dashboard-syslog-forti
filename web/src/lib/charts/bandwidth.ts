import type { BandwidthRow } from "@/lib/api/moduleTypes";
import { formatBytes } from "@/lib/format";

export type BandwidthGrouping = "" | "vwlname";

export interface AggregatedBandwidthRow {
  bucket: string;
  vwlname?: string;
  sent_bytes: number;
  rcvd_bytes: number;
  closed_cnt: number;
  log_cnt: number;
  row_count: number;
}

export interface BandwidthTimelinePoint {
  bucket: string;
  time: number;
  sent_bytes: number;
  rcvd_bytes: number;
  total_bytes: number;
  closed_cnt: number;
  log_cnt: number;
}

function bucketTime(bucket: string): number {
  return new Date(bucket).getTime();
}

/**
 * Collapses multi-device rows into one aggregate row per bucket (or per
 * bucket + SD-WAN rule when groupBy is "vwlname"). This prevents duplicate
 * points at the same timestamp in line charts and tooltips.
 */
export function aggregateBandwidthRows(
  rows: BandwidthRow[],
  groupBy: BandwidthGrouping = "",
): AggregatedBandwidthRow[] {
  const groups = new Map<string, AggregatedBandwidthRow>();
  for (const row of rows) {
    const vwlname = groupBy === "vwlname" ? (row.vwlname ?? "").trim() : undefined;
    const key = groupBy === "vwlname" ? `${row.bucket}\u0000${vwlname}` : row.bucket;
    const existing = groups.get(key);
    if (existing) {
      existing.sent_bytes += row.sent_bytes;
      existing.rcvd_bytes += row.rcvd_bytes;
      existing.closed_cnt += row.closed_cnt;
      existing.log_cnt += row.log_cnt;
      existing.row_count += 1;
    } else {
      groups.set(key, {
        bucket: row.bucket,
        ...(groupBy === "vwlname" ? { vwlname } : {}),
        sent_bytes: row.sent_bytes,
        rcvd_bytes: row.rcvd_bytes,
        closed_cnt: row.closed_cnt,
        log_cnt: row.log_cnt,
        row_count: 1,
      });
    }
  }
  return [...groups.values()].sort(
    (left, right) =>
      bucketTime(left.bucket) - bucketTime(right.bucket) ||
      (left.vwlname ?? "").localeCompare(right.vwlname ?? ""),
  );
}

/** Builds unique-timestamp points for the Sent/Received/Total chart series. */
export function buildBandwidthTimeline(
  rows: BandwidthRow[],
  groupBy: BandwidthGrouping = "",
): BandwidthTimelinePoint[] {
  const aggregated = aggregateBandwidthRows(rows, groupBy);
  const byBucket = new Map<string, BandwidthTimelinePoint>();
  for (const row of aggregated) {
    const time = bucketTime(row.bucket);
    if (!Number.isFinite(time)) continue;
    const existing = byBucket.get(row.bucket);
    if (existing) {
      existing.sent_bytes += row.sent_bytes;
      existing.rcvd_bytes += row.rcvd_bytes;
      existing.total_bytes += row.sent_bytes + row.rcvd_bytes;
      existing.closed_cnt += row.closed_cnt;
      existing.log_cnt += row.log_cnt;
    } else {
      byBucket.set(row.bucket, {
        bucket: row.bucket,
        time,
        sent_bytes: row.sent_bytes,
        rcvd_bytes: row.rcvd_bytes,
        total_bytes: row.sent_bytes + row.rcvd_bytes,
        closed_cnt: row.closed_cnt,
        log_cnt: row.log_cnt,
      });
    }
  }
  return [...byBucket.values()].sort((left, right) => left.time - right.time);
}

const clockFormatter = new Intl.DateTimeFormat("en-US", {
  hour: "2-digit",
  minute: "2-digit",
});

const shortDateTimeFormatter = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

export function formatBandwidthClock(value: number): string {
  return clockFormatter.format(new Date(value));
}

export function formatBandwidthDateTime(value: number): string {
  return shortDateTimeFormatter.format(new Date(value));
}

export function formatBandwidthBucketLabel(iso: string): string {
  const time = new Date(iso).getTime();
  if (!Number.isFinite(time)) return "—";
  return shortDateTimeFormatter.format(new Date(time));
}

function localDateKey(time: number): string {
  const date = new Date(time);
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
}

/** Includes the short date in X ticks when the visible range crosses local midnight. */
export function buildBandwidthAxisLabelFormatter(times: number[]): (value: number) => string {
  const dates = new Set(
    times.filter((time) => Number.isFinite(time)).map((time) => localDateKey(time)),
  );
  const spansMultipleDates = dates.size > 1;
  return (value: number) =>
    spansMultipleDates ? formatBandwidthDateTime(value) : formatBandwidthClock(value);
}

export interface BandwidthTooltipParam {
  axisValue?: string | number;
  seriesName?: string;
  marker?: string;
  value?: number | string | Array<number | string>;
}

function tooltipHeader(raw: unknown): string {
  if (typeof raw === "number" && Number.isFinite(raw)) return formatBandwidthDateTime(raw);
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (!trimmed) return "—";
    const numeric = Number(trimmed);
    if (Number.isFinite(numeric)) return formatBandwidthDateTime(numeric);
    const parsed = new Date(trimmed).getTime();
    if (Number.isFinite(parsed)) return formatBandwidthDateTime(parsed);
    return trimmed;
  }
  return "—";
}

/** Formats axis-tooltip values as bytes and includes date + time in the header. */
export function formatBandwidthTooltip(
  params: BandwidthTooltipParam | BandwidthTooltipParam[],
): string {
  const items = Array.isArray(params) ? params : [params];
  const first = items[0];
  const axisValue =
    first?.axisValue ??
    (Array.isArray(first?.value) ? first.value[0] : undefined);
  const lines = items.map((item) => {
    const raw = Array.isArray(item.value) ? item.value[1] : item.value;
    const numeric = typeof raw === "number" ? raw : Number(raw);
    const formatted = formatBytes(Number.isFinite(numeric) ? numeric : null);
    return `${item.marker ?? ""}${item.seriesName ?? ""}: ${formatted}`;
  });
  return [tooltipHeader(axisValue), ...lines].join("<br/>");
}

export function buildBandwidthChartOption(
  rows: BandwidthRow[],
  groupBy: BandwidthGrouping = "",
): Record<string, unknown> {
  const points = buildBandwidthTimeline(rows, groupBy);
  const times = points.map((point) => point.time);
  return {
    tooltip: { trigger: "axis", formatter: formatBandwidthTooltip },
    legend: { data: ["Sent", "Received", "Total"], top: 0, right: 0 },
    grid: { left: 16, right: 24, top: 44, bottom: 24, containLabel: true },
    xAxis: {
      type: "time",
      axisLabel: {
        formatter: buildBandwidthAxisLabelFormatter(times),
        hideOverlap: true,
      },
    },
    yAxis: {
      type: "value",
      axisLabel: { formatter: (value: number) => formatBytes(value) },
    },
    series: [
      {
        name: "Sent",
        type: "line",
        smooth: true,
        areaStyle: { opacity: 0.2 },
        data: points.map((point) => [point.time, point.sent_bytes]),
      },
      {
        name: "Received",
        type: "line",
        smooth: true,
        areaStyle: { opacity: 0.1 },
        data: points.map((point) => [point.time, point.rcvd_bytes]),
      },
      {
        name: "Total",
        type: "line",
        smooth: true,
        data: points.map((point) => [point.time, point.total_bytes]),
      },
    ],
  };
}
