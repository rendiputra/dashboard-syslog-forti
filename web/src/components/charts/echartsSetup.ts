import * as echarts from "echarts/core";
import { BarChart, LineChart } from "echarts/charts";
import { GridComponent, LegendComponent, TooltipComponent, VisualMapComponent } from "echarts/components";
import { CanvasRenderer } from "echarts/renderers";

/**
 * ECharts registration split by module need (revision D1):
 * - registerBaseCharts(): Line/Bar + common components only (initial/executive chunk).
 * - registerSankeyChart(): dynamic import of SankeyChart — Traffic chunk only.
 * - registerGeoMapCharts(): dynamic import of Map/Scatter — Security chunk only.
 * Calls are idempotent (safe to call repeatedly).
 */
let baseDone = false;
let sankeyPromise: Promise<void> | null = null;
let geoPromise: Promise<void> | null = null;

export function registerBaseCharts(): void {
  if (baseDone) return;
  echarts.use([LineChart, BarChart, GridComponent, TooltipComponent, LegendComponent, VisualMapComponent, CanvasRenderer]);
  baseDone = true;
}

export async function registerSankeyChart(): Promise<void> {
  registerBaseCharts();
  if (!sankeyPromise) {
    sankeyPromise = import("echarts/charts").then((m) => {
      echarts.use([m.SankeyChart]);
    });
  }
  await sankeyPromise;
}

export async function registerGeoMapCharts(): Promise<void> {
  registerBaseCharts();
  if (!geoPromise) {
    geoPromise = Promise.all([
      import("echarts/charts"),
      import("echarts/components"),
    ]).then(([charts, components]) => {
      echarts.use([
        charts.MapChart,
        charts.EffectScatterChart,
        charts.ScatterChart,
        components.GeoComponent,
      ]);
    });
  }
  await geoPromise;
}
