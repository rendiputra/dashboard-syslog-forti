import { describe, expect, it } from "vitest";
import {
  buildSankeyTableData,
  prepareSankeyGraph,
  sanitizeSankeyGraph,
} from "./SankeyChart";

describe("sanitizeSankeyGraph (anti-cycle ECharts)", () => {
  it("membuang self-loop", () => {
    const out = sanitizeSankeyGraph(["A", "B"], [
      { source: "A", target: "A", value_bytes: 10, closed_cnt: 1 },
      { source: "A", target: "B", value_bytes: 5, closed_cnt: 1 },
    ]);
    expect(out.links).toHaveLength(1);
    expect(out.links[0]).toMatchObject({ source: "A", target: "B" });
  });

  it("memutus siklus A->B->C->A dengan membuang edge terakhir penyebab siklus", () => {
    const out = sanitizeSankeyGraph(["A", "B", "C"], [
      { source: "A", target: "B", value_bytes: 10, closed_cnt: 1 },
      { source: "B", target: "C", value_bytes: 10, closed_cnt: 1 },
      { source: "C", target: "A", value_bytes: 10, closed_cnt: 1 },
    ]);
    // Hasil tidak boleh siklik: C->A dibuang.
    expect(out.links).toHaveLength(2);
    expect(out.links.some((l) => l.source === "C" && l.target === "A")).toBe(false);
    // Semua node asal tetap hadir (termasuk yang kehilangan edge masuk).
    expect(out.nodes).toEqual(expect.arrayContaining(["A", "B", "C"]));
  });

  it("graf DAG valid tidak diubah", () => {
    const nodes = ["port1", "Web", "wan1", "accept"];
    const links = [
      { source: "port1", target: "Web", value_bytes: 100, closed_cnt: 3 },
      { source: "Web", target: "wan1", value_bytes: 100, closed_cnt: 3 },
      { source: "wan1", target: "accept", value_bytes: 100, closed_cnt: 3 },
    ];
    const out = sanitizeSankeyGraph(nodes, links);
    expect(out.links).toEqual(links);
    expect(out.nodes).toEqual(nodes);
  });

  it("node yang hanya muncul di links ditambahkan; node kosong dibuang", () => {
    const out = sanitizeSankeyGraph(["A", ""], [
      { source: "A", target: "Baru", value_bytes: 1, closed_cnt: 1 },
      { source: "", target: "Baru", value_bytes: 1, closed_cnt: 1 },
    ]);
    expect(out.nodes).toEqual(expect.arrayContaining(["A", "Baru"]));
    expect(out.nodes).not.toContain("");
    expect(out.links).toHaveLength(1);
  });
});

describe("prepareSankeyGraph and buildSankeyTableData", () => {
  it("sorts flows by traffic volume and limits compact graphs to the top links", () => {
    const out = prepareSankeyGraph(
      ["port1", "Web", "wan1", "accept", "unused"],
      [
        { source: "port1", target: "Web", value_bytes: 100, closed_cnt: 2 },
        { source: "Web", target: "wan1", value_bytes: 900, closed_cnt: 5 },
        { source: "wan1", target: "accept", value_bytes: 400, closed_cnt: 3 },
      ],
      2,
    );

    expect(out.links.map((link) => link.value_bytes)).toEqual([900, 400]);
    expect(out.nodes).toEqual(["Web", "wan1", "accept"]);
  });

  it("builds English formatted table rows from sanitized flows", () => {
    const table = buildSankeyTableData(
      {
        nodes: ["port1", "Web", "wan1"],
        links: [
          { source: "port1", target: "Web", value_bytes: 1024, closed_cnt: 12 },
          { source: "port1", target: "port1", value_bytes: 9999, closed_cnt: 99 },
          { source: "Web", target: "wan1", value_bytes: 2048, closed_cnt: 30 },
        ],
      },
      1,
    );

    expect(table.columns.map((column) => column.label)).toEqual([
      "Source",
      "Destination",
      "Traffic volume",
      "Closed sessions",
    ]);
    expect(table.rows).toEqual([
      { source: "Web", target: "wan1", value_bytes: "2.00 KB", closed_cnt: "30" },
    ]);
  });
});
