import type { BandwidthRow } from "@/lib/api/moduleTypes";
import { formatBytes } from "@/lib/format";

export type BandwidthGrouping = "" | "vwlname";

export interface AggregatedBandwidthRow {
  bucket: string;
  deviceKey: string;
  vwlname?: string;
  vwlnameLabel?: string;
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

export interface BandwidthDeviceTimeline {
  deviceKey: string;
  points: BandwidthTimelinePoint[];
}

function bucketTime(bucket: string): number {
  return new Date(bucket).getTime();
}

function normalizedDevid(row: BandwidthRow): string {
  return row.devid.trim() || "Unknown";
}

function multiVdomDevids(rows: BandwidthRow[]): Set<string> {
  const vdsByDevid = new Map<string, Set<string>>();
  for (const row of rows) {
    const devid = normalizedDevid(row);
    let vds = vdsByDevid.get(devid);
    if (!vds) {
      vds = new Set<string>();
      vdsByDevid.set(devid, vds);
    }
    vds.add(row.vd.trim());
  }
  const multi = new Set<string>();
  for (const [devid, vds] of vdsByDevid) {
    if (vds.size > 1) multi.add(devid);
  }
  return multi;
}

function deviceKeyFor(row: BandwidthRow, multiVdom: Set<string>): string {
  const devid = normalizedDevid(row);
  if (!multiVdom.has(devid)) return devid;
  const vd = row.vd.trim();
  return `${devid}/${vd || "—"}`;
}

function ruleBaseFor(row: BandwidthRow): string {
  return row.vwlname?.trim() || "—";
}

/**
 * Groups rows per FortiGate device per bucket (or per device + SD-WAN rule in
 * `vwlname` mode). Multiple devices are NEVER merged into a single combined
 * series. A device with multiple VDOMs in the result set is keyed `${devid}/${vd}`.
 */
export function aggregateBandwidthRows(
  rows: BandwidthRow[],
  groupBy: BandwidthGrouping = "",
): AggregatedBandwidthRow[] {
  const multiVdom = multiVdomDevids(rows);
  const devicesByRule = new Map<string, Set<string>>();
  if (groupBy === "vwlname") {
    for (const row of rows) {
      const rule = ruleBaseFor(row);
      const deviceKey = deviceKeyFor(row, multiVdom);
      let devices = devicesByRule.get(rule);
      if (!devices) {
        devices = new Set<string>();
        devicesByRule.set(rule, devices);
      }
      devices.add(deviceKey);
    }
  }

  const groups = new Map<string, AggregatedBandwidthRow>();
  for (const row of rows) {
    const deviceKey = deviceKeyFor(row, multiVdom);
    const vwlname = groupBy === "vwlname" ? (row.vwlname ?? "").trim() : undefined;
    const key =
      groupBy === "vwlname"
        ? `${row.bucket}\u0000${deviceKey}\u0000${vwlname ?? ""}`
        : `${row.bucket}\u0000${deviceKey}`;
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
        deviceKey,
        ...(groupBy === "vwlname" ? { vwlname } : {}),
        sent_bytes: row.sent_bytes,
        rcvd_bytes: row.rcvd_bytes,
        closed_cnt: row.closed_cnt,
        log_cnt: row.log_cnt,
        row_count: 1,
      });
    }
  }

  const aggregated = [...groups.values()];
  if (groupBy === "vwlname") {
    for (const row of aggregated) {
      const rule = row.vwlname?.trim() || "—";
      const shared = (devicesByRule.get(rule)?.size ?? 1) > 1;
      row.vwlnameLabel = shared ? `${rule} (${row.deviceKey})` : rule;
    }
  }

  return aggregated.sort(
    (left, right) =>
      bucketTime(left.bucket) - bucketTime(right.bucket) ||
      left.deviceKey.localeCompare(right.deviceKey) ||
      (left.vwlnameLabel ?? "").localeCompare(right.vwlnameLabel ?? ""),
  );
}

/**
 * Builds one timeline per FortiGate device for the chart. Each device has at
 * most one point per bucket timestamp (summing its own rules/VDOM rows when
 * grouped) while different devices remain separate series.
 */
export function buildBandwidthDeviceTimelines(
  rows: BandwidthRow[],
  groupBy: BandwidthGrouping = "",
): BandwidthDeviceTimeline[] {
  const aggregated = aggregateBandwidthRows(rows, groupBy);
  const byDevice = new Map<string, Map<number, BandwidthTimelinePoint>>();
  for (const row of aggregated) {
    const time = bucketTime(row.bucket);
    if (!Number.isFinite(time)) continue;
    let buckets = byDevice.get(row.deviceKey);
    if (!buckets) {
      buckets = new Map<number, BandwidthTimelinePoint>();
      byDevice.set(row.deviceKey, buckets);
    }
    const existing = buckets.get(time);
    if (existing) {
      existing.sent_bytes += row.sent_bytes;
      existing.rcvd_bytes += row.rcvd_bytes;
      existing.total_bytes += row.sent_bytes + row.rcvd_bytes;
      existing.closed_cnt += row.closed_cnt;
      existing.log_cnt += row.log_cnt;
    } else {
      buckets.set(time, {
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

  return [...byDevice.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([deviceKey, buckets]) => ({
      deviceKey,
      points: [...buckets.values()].sort((left, right) => left.time - right.time),
    }));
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

interface MetricDefinition {
  key: "Sent" | "Received" | "Total";
  field: "sent_bytes" | "rcvd_bytes" | "total_bytes";
  lineType: "solid" | "dashed";
  lineWidth: number;
}

const METRIC_DEFINITIONS: MetricDefinition[] = [
  { key: "Sent", field: "sent_bytes", lineType: "solid", lineWidth: 2 },
  { key: "Received", field: "rcvd_bytes", lineType: "dashed", lineWidth: 2 },
  { key: "Total", field: "total_bytes", lineType: "solid", lineWidth: 3 },
];

export function buildBandwidthChartOption(
  rows: BandwidthRow[],
  groupBy: BandwidthGrouping = "",
): Record<string, unknown> {
  const timelines = buildBandwidthDeviceTimelines(rows, groupBy);
  const times = [
    ...new Set(timelines.flatMap((device) => device.points.map((point) => point.time))),
  ].sort((left, right) => left - right);

  const series = METRIC_DEFINITIONS.flatMap((metric) =>
    timelines.map((device) => ({
      name: `${metric.key} (${device.deviceKey})`,
      type: "line",
      smooth: true,
      showSymbol: false,
      lineStyle: { type: metric.lineType, width: metric.lineWidth },
      emphasis: { focus: "series" },
      data: device.points.map((point) => [point.time, point[metric.field]]),
    })),
  );
  const legendData = series.map((item) => item.name);

  return {
    tooltip: { trigger: "axis", formatter: formatBandwidthTooltip, confine: true },
    legend: {
      type: "scroll",
      data: legendData,
      top: 0,
      left: 0,
      right: 0,
      itemGap: 12,
    },
    grid: { left: 16, right: 24, top: 64, bottom: 24, containLabel: true },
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
    series,
  };
}
