import { useMemo } from "react";
import type { SankeyData, SankeyLink } from "@/lib/api/moduleTypes";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { useTheme } from "@/providers/ThemeProvider";
import { resolveChartTokens } from "@/lib/charts/theme";
import type { ChartTableData } from "@/components/primitives/ChartCard";
import { ChartContainer } from "@/components/primitives/ChartContainer";
import { formatBytes, formatNumber } from "@/lib/format";

export interface SanitizedGraph {
  nodes: string[];
  links: SankeyLink[];
}

/**
 * Cleans a Sankey graph before handing it to ECharts:
 * - drops self-loops (source === target) because ECharts crashes on them;
 * - drops edges that would create a cycle (greedy reachability check): each edge
 *   is inspected in order and rejected when its target can already reach its
 *   source through accepted edges, so the result is always a DAG.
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
    // Edge source->target forms a cycle when target can already reach source.
    if (reaches(target, source)) continue;
    accepted.push({ ...raw, source, target });
    nodeSet.add(source);
    nodeSet.add(target);
    if (!adjacency.has(source)) adjacency.set(source, new Set());
    adjacency.get(source)?.add(target);
  }

  return { nodes: [...nodeSet], links: accepted };
}

/**
 * Sanitizes the graph, ranks links by traffic volume descending, and optionally
 * limits the result to the top N links (used by the compact executive view).
 */
export function prepareSankeyGraph(
  nodes: string[],
  links: SankeyLink[],
  maxLinks?: number,
): SanitizedGraph {
  const sanitized = sanitizeSankeyGraph(nodes, links);
  const ranked = [...sanitized.links].sort((left, right) => right.value_bytes - left.value_bytes);
  if (maxLinks === undefined) {
    return { nodes: sanitized.nodes, links: ranked };
  }
  const limited = ranked.slice(0, Math.max(0, maxLinks));
  const usedNodes = new Set<string>();
  for (const link of limited) {
    usedNodes.add(link.source);
    usedNodes.add(link.target);
  }
  return {
    nodes: sanitized.nodes.filter((node) => usedNodes.has(node)),
    links: limited,
  };
}

/** Structured "View as table" alternative for the Sankey chart. */
export function buildSankeyTableData(data: SankeyData, maxLinks?: number): ChartTableData {
  const graph = prepareSankeyGraph(data.nodes, data.links, maxLinks);
  return {
    columns: [
      { key: "source", label: "Source" },
      { key: "target", label: "Destination" },
      { key: "value_bytes", label: "Traffic volume", align: "right" },
      { key: "closed_cnt", label: "Closed sessions", align: "right" },
    ],
    rows: graph.links.map((link) => ({
      source: link.source,
      target: link.target,
      value_bytes: formatBytes(link.value_bytes),
      closed_cnt: formatNumber(link.closed_cnt),
    })),
  };
}

interface SankeyChartProps {
  data: SankeyData;
  height?: number;
  /** Compact mode keeps only the largest flows for an executive summary. */
  compact?: boolean;
  /** Explicit maximum number of ranked links to render (overrides compact default). */
  maxLinks?: number;
  /** Accessible chart label; defaults to an English description. */
  ariaLabel?: string;
}

interface SankeyTooltipParams {
  dataType?: string;
  name?: string;
  value?: number;
  data?: {
    source?: string;
    target?: string;
    value?: number;
  };
}

/** Diagram Sankey ECharts (lazy kind="sankey") with mobile ranked-flow fallback. */
export function SankeyChart({
  data,
  height = 320,
  compact = false,
  maxLinks,
  ariaLabel = "Sankey diagram of traffic flows from source interfaces through application categories and destinations to actions",
}: SankeyChartProps) {
  const { theme } = useTheme();
  const labelColor = useMemo(
    () => resolveChartTokens(theme === "noc-dark" ? "dark" : "light").foreground,
    [theme],
  );
  const effectiveMaxLinks = maxLinks ?? (compact ? 6 : undefined);
  const isDesktopViewport = useMediaQuery("(min-width: 640px)");
  const clean = useMemo(
    () => prepareSankeyGraph(data.nodes, data.links, effectiveMaxLinks),
    [data, effectiveMaxLinks],
  );
  const rankedFlows = useMemo(() => clean.links.slice(0, 10), [clean.links]);

  const option = useMemo<Record<string, unknown>>(
    () => ({
      tooltip: {
        trigger: "item",
        renderMode: "richText",
        formatter: (params: SankeyTooltipParams) => {
          if (params.dataType === "edge" && params.data?.source && params.data.target) {
            return `${params.data.source} → ${params.data.target}\n${formatBytes(params.data.value ?? 0)}`;
          }
          return `${params.name ?? ""}\n${formatBytes(params.value ?? 0)}`;
        },
      },
      series: [
        {
          type: "sankey",
          left: 16,
          right: 112,
          top: 20,
          bottom: 16,
          nodeWidth: 14,
          nodeGap: 12,
          data: clean.nodes.map((name) => ({ name })),
          links: clean.links.map((link) => ({
            source: link.source,
            target: link.target,
            value: link.value_bytes,
          })),
          emphasis: { focus: "adjacency" },
          lineStyle: { color: "source", curveness: 0.5 },
          label: {
            color: labelColor,
            fontSize: 12,
            textBorderWidth: 0,
            textShadowBlur: 0,
          },
        },
      ],
    }),
    [clean, labelColor],
  );

  return (
    <div className="space-y-3">
      {isDesktopViewport ? (
        <div data-testid="sankey-chart">
          <ChartContainer
            kind="sankey"
            option={option}
            height={height}
            ariaLabel={ariaLabel}
          />
        </div>
      ) : (
        <div data-testid="sankey-ranked-list">
          <p className="text-xs font-medium text-muted-foreground">Top flows by traffic volume</p>
          {rankedFlows.length === 0 ? (
            <p className="mt-2 text-sm text-muted-foreground">No traffic flows available.</p>
          ) : (
            <ol aria-label="Ranked traffic flows by volume" className="mt-2 space-y-2">
              {rankedFlows.map((flow, index) => (
                <li
                  key={`${flow.source}-${flow.target}-${index}`}
                  className="rounded-md border border-border bg-card p-3"
                >
                  <div className="flex items-start justify-between gap-3">
                    <p className="min-w-0 break-words text-sm font-medium text-foreground">
                      {flow.source}
                      <span aria-hidden="true" className="text-muted-foreground">
                        {" → "}
                      </span>
                      <span className="sr-only"> to </span>
                      {flow.target}
                    </p>
                    <span className="shrink-0 text-sm font-medium tabular-nums text-foreground">
                      {formatBytes(flow.value_bytes)}
                    </span>
                  </div>
                  <p className="mt-1 text-xs tabular-nums text-muted-foreground">
                    {formatNumber(flow.closed_cnt)} closed sessions
                  </p>
                </li>
              ))}
            </ol>
          )}
        </div>
      )}
    </div>
  );
}
