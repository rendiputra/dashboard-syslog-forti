import { describe, expect, it } from "vitest";
import { sanitizeSankeyGraph } from "./SankeyChart";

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
