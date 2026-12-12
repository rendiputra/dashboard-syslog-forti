import { useMemo } from "react";
import type { SankeyData, SankeyLink } from "@/lib/api/moduleTypes";
import { ChartContainer } from "@/components/primitives/ChartContainer";

export interface SanitizedGraph {
  nodes: string[];
  links: SankeyLink[];
}

/**
 * Membersihkan graf Sankey sebelum dirender ECharts (koreksi wajib Fase 5):
 * - buang self-loop (source === target) — ECharts crash pada self-loop;
 * - buang edge yang menciptakan siklus (deteksi DFS Kahn/topological greedy):
 *   edge diperiksa berurutan; edge yang membuat target dapat mencapai source
 *   melalui edge yang sudah diterima ditolak, sehingga hasil selalu DAG.
 */
export function sanitizeSankeyGraph(nodes: string[], links: SankeyLink[]): SanitizedGraph {
  const nodeSet = new Set<string>();
  for (const n of nodes) {
    const t = n.trim();
    if (t) nodeSet.add(t);
  }
  const accepted: SankeyLink[] = [];
  const adjacency = new Map<string, Set<string>>();

  const reaches = (from: string, to: string): boolean => {
    const seen = new Set<string>();
    const stack = [from];
    while (stack.length) {
      const cur = stack.pop();
      if (cur === undefined) break;
      if (cur === to) return true;
      if (seen.has(cur)) continue;
      seen.add(cur);
      for (const nxt of adjacency.get(cur) ?? []) stack.push(nxt);
    }
    return false;
  };

  for (const raw of links) {
    const source = raw.source.trim();
    const target = raw.target.trim();
    if (!source || !target || source === target) continue;
    // Edge source->target membentuk siklus bila target sudah bisa mencapai source.
    if (reaches(target, source)) continue;
    accepted.push({ ...raw, source, target });
    nodeSet.add(source);
    nodeSet.add(target);
    if (!adjacency.has(source)) adjacency.set(source, new Set());
    adjacency.get(source)?.add(target);
  }

  return { nodes: [...nodeSet], links: accepted };
}

interface SankeyChartProps {
  data: SankeyData;
  height?: number;
}

/** Diagram Sankey ECharts (registrasi lazy kind="sankey") + fallback tabel di pemanggil. */
export function SankeyChart({ data, height = 320 }: SankeyChartProps) {
  const clean = useMemo(() => sanitizeSankeyGraph(data.nodes, data.links), [data]);

  const option = useMemo<Record<string, unknown>>(
    () => ({
      tooltip: { trigger: "item" },
      series: [
        {
          type: "sankey",
          data: clean.nodes.map((name) => ({ name })),
          links: clean.links.map((l) => ({ source: l.source, target: l.target, value: l.value_bytes })),
          emphasis: { focus: "adjacency" },
          lineStyle: { color: "source", curveness: 0.5 },
          label: { color: "inherit" },
        },
      ],
    }),
    [clean],
  );

  return (
    <ChartContainer
      kind="sankey"
      option={option}
      height={height}
      ariaLabel="Diagram alur trafik Sankey dari antarmuka sumber ke kategori aplikasi, tujuan, dan aksi"
    />
  );
}
