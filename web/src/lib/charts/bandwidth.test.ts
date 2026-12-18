import { describe, expect, it } from "vitest";
import type { BandwidthRow } from "@/lib/api/moduleTypes";
import {
  aggregateBandwidthRows,
  buildBandwidthAxisLabelFormatter,
  buildBandwidthChartOption,
  buildBandwidthTimeline,
  formatBandwidthTooltip,
} from "./bandwidth";

const MIB = 1024 ** 2;

function row(overrides: Partial<BandwidthRow> = {}): BandwidthRow {
  return {
    bucket: "2026-12-18T00:00:00.000Z",
    devid: "FGT-01",
    vd: "root",
    vwlname: "INET-HQ",
    sent_bytes: 400 * MIB,
    rcvd_bytes: 800 * MIB,
    closed_cnt: 1240,
    log_cnt: 1800,
    ...overrides,
  };
}

describe("bandwidth aggregation", () => {
  it("sums multi-device rows at the same bucket into a single aggregate point", () => {
    const rows = [
      row({ devid: "FGT-01", sent_bytes: 100 * MIB, rcvd_bytes: 200 * MIB, closed_cnt: 10, log_cnt: 20 }),
      row({ devid: "FGT-02", sent_bytes: 300 * MIB, rcvd_bytes: 500 * MIB, closed_cnt: 30, log_cnt: 40 }),
      row({
        bucket: "2026-12-18T00:05:00.000Z",
        devid: "FGT-01",
        sent_bytes: 50 * MIB,
        rcvd_bytes: 60 * MIB,
        closed_cnt: 5,
        log_cnt: 6,
      }),
    ];

    expect(aggregateBandwidthRows(rows)).toEqual([
      {
        bucket: "2026-12-18T00:00:00.000Z",
        sent_bytes: 400 * MIB,
        rcvd_bytes: 700 * MIB,
        closed_cnt: 40,
        log_cnt: 60,
        row_count: 2,
      },
      {
        bucket: "2026-12-18T00:05:00.000Z",
        sent_bytes: 50 * MIB,
        rcvd_bytes: 60 * MIB,
        closed_cnt: 5,
        log_cnt: 6,
        row_count: 1,
      },
    ]);

    const timeline = buildBandwidthTimeline(rows);
    expect(timeline).toHaveLength(2);
    expect(timeline[0]).toMatchObject({
      time: new Date("2026-12-18T00:00:00.000Z").getTime(),
      sent_bytes: 400 * MIB,
      rcvd_bytes: 700 * MIB,
      total_bytes: 1100 * MIB,
      closed_cnt: 40,
      log_cnt: 60,
    });
  });

  it("groups vwlname mode by (bucket, vwlname) and keeps timeline timestamps unique", () => {
    const rows = [
      row({ devid: "FGT-01", vwlname: "INET-HQ", sent_bytes: 100 * MIB, rcvd_bytes: 200 * MIB }),
      row({ devid: "FGT-02", vwlname: "INET-HQ", sent_bytes: 50 * MIB, rcvd_bytes: 25 * MIB }),
      row({ devid: "FGT-03", vwlname: "INET-DC", sent_bytes: 80 * MIB, rcvd_bytes: 20 * MIB }),
    ];

    const grouped = aggregateBandwidthRows(rows, "vwlname");
    expect(grouped).toHaveLength(2);
    expect(grouped.find((item) => item.vwlname === "INET-HQ")).toMatchObject({
      sent_bytes: 150 * MIB,
      rcvd_bytes: 225 * MIB,
      row_count: 2,
    });
    expect(grouped.find((item) => item.vwlname === "INET-DC")).toMatchObject({
      sent_bytes: 80 * MIB,
      rcvd_bytes: 20 * MIB,
    });

    const timeline = buildBandwidthTimeline(rows, "vwlname");
    expect(timeline).toHaveLength(1);
    expect(timeline[0]).toMatchObject({
      sent_bytes: 230 * MIB,
      rcvd_bytes: 245 * MIB,
      total_bytes: 475 * MIB,
    });
  });

  it("builds Sent/Received/Total series with one point per unique bucket and formatted tooltips", () => {
    const rows = [
      row({ devid: "FGT-01", sent_bytes: 100 * MIB, rcvd_bytes: 200 * MIB }),
      row({ devid: "FGT-02", sent_bytes: 300 * MIB, rcvd_bytes: 500 * MIB }),
      row({
        bucket: "2026-12-18T00:05:00.000Z",
        devid: "FGT-01",
        sent_bytes: 50 * MIB,
        rcvd_bytes: 70 * MIB,
      }),
    ];

    const option = buildBandwidthChartOption(rows);
    const series = option.series as Array<{ name: string; data: Array<[number, number]> }>;
    expect(series.map((item) => item.name)).toEqual(["Sent", "Received", "Total"]);
    for (const item of series) {
      expect(item.data).toHaveLength(2);
      const timestamps = item.data.map((point) => point[0]);
      expect(new Set(timestamps).size).toBe(timestamps.length);
    }
    expect(series[0]?.data[0]?.[1]).toBe(400 * MIB);
    expect(series[1]?.data[0]?.[1]).toBe(700 * MIB);
    expect(series[2]?.data[0]?.[1]).toBe(1100 * MIB);

    const legend = option.legend as { top: number; right: number };
    expect(legend).toMatchObject({ top: 0, right: 0 });
    const grid = option.grid as { top: number; bottom: number; left: number; right: number };
    expect(grid.top).toBeGreaterThanOrEqual(36);
    expect(grid.bottom).toBeGreaterThanOrEqual(24);

    const tooltip = option.tooltip as {
      formatter: (params: unknown) => string;
    };
    const html = tooltip.formatter([
      {
        axisValue: new Date("2026-12-18T00:00:00.000Z").getTime(),
        marker: "",
        seriesName: "Sent",
        value: [new Date("2026-12-18T00:00:00.000Z").getTime(), 400 * MIB],
      },
      {
        marker: "",
        seriesName: "Received",
        value: [new Date("2026-12-18T00:00:00.000Z").getTime(), 700 * MIB],
      },
    ]);
    expect(html).toContain("400.00 MB");
    expect(html).toContain("700.00 MB");
    expect(html).toMatch(/[A-Z][a-z]{2} \d{1,2}, \d{2}:\d{2}/);
    expect(html).not.toContain("419430400");
  });

  it("formats raw tooltip parameters as bytes even when called with a single item", () => {
    const html = formatBandwidthTooltip({
      axisValue: new Date("2026-12-18T00:00:00.000Z").getTime(),
      seriesName: "Total",
      value: [new Date("2026-12-18T00:00:00.000Z").getTime(), 1024 ** 3],
    });
    expect(html).toContain("1.00 GB");
    expect(html).toContain("Total");
  });
});

describe("bandwidth axis labels", () => {
  it("adds a short date to ticks when the range crosses midnight", () => {
    const sameDay = buildBandwidthAxisLabelFormatter([
      new Date(2026, 11, 18, 0, 0).getTime(),
      new Date(2026, 11, 18, 0, 10).getTime(),
    ]);
    expect(sameDay(new Date(2026, 11, 18, 0, 10).getTime())).not.toMatch(/,/);

    const crossMidnight = buildBandwidthAxisLabelFormatter([
      new Date(2026, 11, 18, 23, 50).getTime(),
      new Date(2026, 11, 19, 0, 10).getTime(),
    ]);
    const label = crossMidnight(new Date(2026, 11, 19, 0, 10).getTime());
    expect(label).toMatch(/Dec/);
    expect(label).toMatch(/19/);
  });
});
