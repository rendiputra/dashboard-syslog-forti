import { describe, expect, it } from "vitest";
import type { BandwidthRow } from "@/lib/api/moduleTypes";
import {
  aggregateBandwidthRows,
  buildBandwidthAxisLabelFormatter,
  buildBandwidthChartOption,
  buildBandwidthDeviceTimelines,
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
  it("keeps separate per-device rows at the same bucket instead of summing devices", () => {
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
        deviceKey: "FGT-01",
        sent_bytes: 100 * MIB,
        rcvd_bytes: 200 * MIB,
        closed_cnt: 10,
        log_cnt: 20,
        row_count: 1,
      },
      {
        bucket: "2026-12-18T00:00:00.000Z",
        deviceKey: "FGT-02",
        sent_bytes: 300 * MIB,
        rcvd_bytes: 500 * MIB,
        closed_cnt: 30,
        log_cnt: 40,
        row_count: 1,
      },
      {
        bucket: "2026-12-18T00:05:00.000Z",
        deviceKey: "FGT-01",
        sent_bytes: 50 * MIB,
        rcvd_bytes: 60 * MIB,
        closed_cnt: 5,
        log_cnt: 6,
        row_count: 1,
      },
    ]);

    const timelines = buildBandwidthDeviceTimelines(rows);
    expect(timelines.map((item) => item.deviceKey)).toEqual(["FGT-01", "FGT-02"]);
    expect(timelines[0]?.points).toHaveLength(2);
    expect(timelines[1]?.points).toHaveLength(1);
    expect(timelines[0]?.points[0]).toMatchObject({
      sent_bytes: 100 * MIB,
      rcvd_bytes: 200 * MIB,
      total_bytes: 300 * MIB,
    });
    expect(timelines[1]?.points[0]).toMatchObject({
      sent_bytes: 300 * MIB,
      rcvd_bytes: 500 * MIB,
      total_bytes: 800 * MIB,
    });
  });

  it("uses devid/vd keys only when a device reports multiple VDOMs", () => {
    const rows = [
      row({ devid: "FGT-01", vd: "root", sent_bytes: 100 * MIB }),
      row({ devid: "FGT-01", vd: "vdom2", sent_bytes: 200 * MIB }),
      row({ devid: "FGT-02", vd: "root", sent_bytes: 300 * MIB }),
    ];

    expect(aggregateBandwidthRows(rows).map((item) => item.deviceKey)).toEqual([
      "FGT-01/root",
      "FGT-01/vdom2",
      "FGT-02",
    ]);
    const option = buildBandwidthChartOption(rows);
    const names = (option.series as Array<{ name: string }>).map((item) => item.name);
    expect(names).toEqual([
      "Sent (FGT-01/root)",
      "Sent (FGT-01/vdom2)",
      "Sent (FGT-02)",
      "Received (FGT-01/root)",
      "Received (FGT-01/vdom2)",
      "Received (FGT-02)",
      "Total (FGT-01/root)",
      "Total (FGT-01/vdom2)",
      "Total (FGT-02)",
    ]);
  });

  it("groups vwlname mode per (bucket, device, vwlname) and disambiguates shared rules by device", () => {
    const rows = [
      row({ devid: "FGT-01", vwlname: "INET-HQ", sent_bytes: 100 * MIB, rcvd_bytes: 200 * MIB }),
      row({ devid: "FGT-01", vwlname: "INET-HQ", sent_bytes: 50 * MIB, rcvd_bytes: 25 * MIB, vd: "root" }),
      row({ devid: "FGT-02", vwlname: "INET-HQ", sent_bytes: 50 * MIB, rcvd_bytes: 25 * MIB }),
      row({ devid: "FGT-03", vwlname: "INET-DC", sent_bytes: 80 * MIB, rcvd_bytes: 20 * MIB }),
    ];

    const grouped = aggregateBandwidthRows(rows, "vwlname");
    expect(grouped).toHaveLength(3);
    const sharedFgt01 = grouped.find((item) => item.deviceKey === "FGT-01");
    expect(sharedFgt01).toMatchObject({
      vwlname: "INET-HQ",
      vwlnameLabel: "INET-HQ (FGT-01)",
      sent_bytes: 150 * MIB,
      rcvd_bytes: 225 * MIB,
      row_count: 2,
    });
    expect(grouped.find((item) => item.deviceKey === "FGT-02")).toMatchObject({
      vwlnameLabel: "INET-HQ (FGT-02)",
    });
    expect(grouped.find((item) => item.deviceKey === "FGT-03")).toMatchObject({
      vwlnameLabel: "INET-DC",
    });

    const timelines = buildBandwidthDeviceTimelines(rows, "vwlname");
    expect(timelines.map((item) => item.deviceKey)).toEqual(["FGT-01", "FGT-02", "FGT-03"]);
    expect(timelines.map((item) => item.points.length)).toEqual([1, 1, 1]);
    expect(timelines[0]?.points[0]).toMatchObject({
      sent_bytes: 150 * MIB,
      rcvd_bytes: 225 * MIB,
      total_bytes: 375 * MIB,
    });
  });

  it("builds metric-major per-device series with scrollable legend, grid spacing and byte tooltips", () => {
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
    expect(series.map((item) => item.name)).toEqual([
      "Sent (FGT-01)",
      "Sent (FGT-02)",
      "Received (FGT-01)",
      "Received (FGT-02)",
      "Total (FGT-01)",
      "Total (FGT-02)",
    ]);
    expect(series[0]?.data).toHaveLength(2);
    expect(series[1]?.data).toHaveLength(1);
    expect(series[0]?.data[0]?.[1]).toBe(100 * MIB);
    expect(series[1]?.data[0]?.[1]).toBe(300 * MIB);
    expect(series[2]?.data[0]?.[1]).toBe(200 * MIB);
    expect(series[3]?.data[0]?.[1]).toBe(500 * MIB);
    expect(series[4]?.data[0]?.[1]).toBe(300 * MIB);
    expect(series[5]?.data[0]?.[1]).toBe(800 * MIB);

    const legend = option.legend as {
      type: string;
      top: number;
      data: string[];
    };
    expect(legend.type).toBe("scroll");
    expect(legend.top).toBe(0);
    expect(legend.data).toEqual(series.map((item) => item.name));

    const grid = option.grid as { top: number; bottom: number; left: number; right: number };
    expect(grid.top).toBeGreaterThanOrEqual(48);
    expect(grid.bottom).toBeGreaterThanOrEqual(24);

    const tooltip = option.tooltip as { formatter: (params: unknown) => string };
    const html = tooltip.formatter([
      {
        axisValue: new Date("2026-12-18T00:00:00.000Z").getTime(),
        marker: "",
        seriesName: "Sent (FGT-01)",
        value: [new Date("2026-12-18T00:00:00.000Z").getTime(), 100 * MIB],
      },
      {
        marker: "",
        seriesName: "Sent (FGT-02)",
        value: [new Date("2026-12-18T00:00:00.000Z").getTime(), 300 * MIB],
      },
    ]);
    expect(html).toContain("Sent (FGT-01): 100.00 MB");
    expect(html).toContain("Sent (FGT-02): 300.00 MB");
    expect(html).toMatch(/[A-Z][a-z]{2} \d{1,2}, \d{2}:\d{2}/);
    expect(html).not.toContain("104857600");
  });

  it("keeps the single-device suffix and formats raw tooltip parameters as bytes", () => {
    const option = buildBandwidthChartOption([row({ devid: "FGT-01" })]);
    expect((option.series as Array<{ name: string }>).map((item) => item.name)).toEqual([
      "Sent (FGT-01)",
      "Received (FGT-01)",
      "Total (FGT-01)",
    ]);

    const html = formatBandwidthTooltip({
      axisValue: new Date("2026-12-18T00:00:00.000Z").getTime(),
      seriesName: "Total (FGT-01)",
      value: [new Date("2026-12-18T00:00:00.000Z").getTime(), 1024 ** 3],
    });
    expect(html).toContain("1.00 GB");
    expect(html).toContain("Total (FGT-01)");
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
