import { Suspense, lazy, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";
import { api } from "@/lib/api/client";
import type { DeviceMetadata, Site } from "@/lib/api/types";
import { useGlobalFilters, RANGE_PRESETS, type RangePreset, type RefreshInterval } from "@/hooks/useGlobalFilters";
import { browserTimezone } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
// Select Radix dimuat lazy agar tidak berada di jalur awal.
const Select = lazy(() => import("@/components/ui/select").then((m) => ({ default: m.Select })));
const SelectTrigger = lazy(() => import("@/components/ui/select").then((m) => ({ default: m.SelectTrigger })));
const SelectValue = lazy(() => import("@/components/ui/select").then((m) => ({ default: m.SelectValue })));
const SelectContent = lazy(() => import("@/components/ui/select").then((m) => ({ default: m.SelectContent })));
const SelectItem = lazy(() => import("@/components/ui/select").then((m) => ({ default: m.SelectItem })));

function NativeSelectFallback({
  id,
  label,
  value,
  onChange,
  options,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: { value: string; label: string }[];
}) {
  return (
    <select
      id={id}
      aria-label={label}
      className="h-9 w-36 rounded-md border border-input bg-transparent px-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      value={value}
      onChange={(e) => onChange(e.target.value)}
    >
      {options.map((o) => (
        <option key={o.value} value={o.value}>{o.label}</option>
      ))}
    </select>
  );
}

const ALL = "__all__";

/**
 * Bilah filter global tersinkron URL (blueprint §8.2):
 * - Preset menulis ?range= (from/to dihitung dinamis — sliding window).
 * - Custom menulis ?from&to dan mem-pause auto-refresh.
 * - Site -> Device -> VDOM berjenjang dengan cascading reset.
 * - Auto-Refresh Off/30s/1m/5m + refresh manual (invalidateQueries).
 */
export function GlobalFilterBar() {
  const filters = useGlobalFilters();
  const queryClient = useQueryClient();
  const [showCustom, setShowCustom] = useState(false);
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");

  const sitesQuery = useQuery({
    queryKey: ["metadata-sites"],
    queryFn: ({ signal }) => api.get<Site[]>("/metadata/sites", undefined, signal),
    staleTime: 60_000,
  });
  const devicesQuery = useQuery({
    queryKey: ["metadata-devices"],
    queryFn: ({ signal }) => api.get<DeviceMetadata[]>("/metadata/devices", undefined, signal),
    staleTime: 30_000,
  });

  const sites = sitesQuery.data ?? [];
  const devicesAll = devicesQuery.data ?? [];
  // DeviceMetadata backend tidak membawa site_id terverifikasi di semua baris;
  // daftar device diturunkan apa adanya, site dipilih dari PG sites.
  const deviceOptions = devicesAll;

  function onPresetChange(value: string) {
    if (value === "custom") {
      setShowCustom(true);
      return;
    }
    setShowCustom(false);
    filters.setPreset(value as RangePreset);
  }

  function applyCustom() {
    if (!customFrom || !customTo) return;
    const fromIso = new Date(customFrom).toISOString();
    const toIso = new Date(customTo).toISOString();
    filters.setCustomRange(fromIso, toIso);
    setShowCustom(false);
  }

  return (
    <section aria-label="Filter global" className="space-y-3 border-b bg-card px-4 py-3">
      <div className="flex flex-wrap items-end gap-3">
        <div className="space-y-1">
          <Label htmlFor="filter-range">Rentang waktu</Label>
          <Suspense
            fallback={
              <NativeSelectFallback
                id="filter-range"
                label="Rentang waktu preset"
                value={filters.isPreset && filters.rangePreset ? filters.rangePreset : "custom"}
                onChange={onPresetChange}
                options={[
                  ...RANGE_PRESETS.map((p) => ({ value: p.value, label: `${p.label} terakhir` })),
                  { value: "custom", label: "Rentang khusus…" },
                ]}
              />
            }
          >
            <Select value={filters.isPreset && filters.rangePreset ? filters.rangePreset : "custom"} onValueChange={onPresetChange}>
              <SelectTrigger id="filter-range" className="w-36" aria-label="Rentang waktu preset">
                <SelectValue placeholder="Pilih rentang" />
              </SelectTrigger>
              <SelectContent>
                {RANGE_PRESETS.map((p) => (
                  <SelectItem key={p.value} value={p.value}>
                    {p.label} terakhir
                  </SelectItem>
                ))}
                <SelectItem value="custom">Rentang khusus…</SelectItem>
              </SelectContent>
            </Select>
          </Suspense>
        </div>

        <div className="space-y-1">
          <Label htmlFor="filter-site">Site</Label>
          <Select
            value={filters.site || ALL}
            onValueChange={(v) => filters.setSite(v === ALL ? "" : v)}
          >
            <SelectTrigger id="filter-site" className="w-44" aria-label="Filter site">
              <SelectValue placeholder="Semua site" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>Semua site</SelectItem>
              {sites.map((s) => (
                <SelectItem key={s.id} value={s.name}>
                  {s.name} ({s.code})
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1">
          <Label htmlFor="filter-device">Perangkat</Label>
          <Select
            value={filters.devid || ALL}
            onValueChange={(v) => filters.setDevid(v === ALL ? "" : v)}
          >
            <SelectTrigger id="filter-device" className="w-44" aria-label="Filter perangkat">
              <SelectValue placeholder="Semua perangkat" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>Semua perangkat</SelectItem>
              {deviceOptions.map((d) => (
                <SelectItem key={`${d.devid}/${d.vd}`} value={d.devid}>
                  {d.executive_label || d.devid} ({d.devid})
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1">
          <Label htmlFor="filter-vd">VDOM</Label>
          <Select value={filters.vd || ALL} onValueChange={(v) => filters.setVd(v === ALL ? "" : v)}>
            <SelectTrigger id="filter-vd" className="w-36" aria-label="Filter VDOM">
              <SelectValue placeholder="Semua VDOM" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>Semua VDOM</SelectItem>
              {[...new Set(devicesAll.map((d) => d.vd).filter(Boolean))].map((vd) => (
                <SelectItem key={vd} value={vd}>
                  {vd}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1">
          <Label htmlFor="filter-refresh">Muat ulang otomatis</Label>
          <Select
            value={String(filters.refreshSeconds)}
            onValueChange={(v) => filters.setRefresh(Number(v) as RefreshInterval)}
          >
            <SelectTrigger id="filter-refresh" className="w-36" aria-label="Interval muat ulang otomatis">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="0">Mati</SelectItem>
              <SelectItem value="30">30 detik</SelectItem>
              <SelectItem value="60">1 menit</SelectItem>
              <SelectItem value="300">5 menit</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <Button
          type="button"
          variant="outline"
          onClick={() => void queryClient.invalidateQueries()}
          aria-label="Muat ulang data sekarang"
        >
          <RefreshCw className="h-4 w-4" aria-hidden="true" />
          Muat ulang
        </Button>

        <p className="ml-auto text-xs text-muted-foreground">
          Zona waktu browser: <span translate="no">{browserTimezone()}</span> · rentang aktif{" "}
          {filters.isPreset ? `${filters.rangePreset} terakhir` : "khusus"}
          {!filters.isPreset ? " (auto-refresh dijeda)" : ""}
        </p>
      </div>

      {showCustom ? (
        <form
          className="flex flex-wrap items-end gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            applyCustom();
          }}
        >
          <div className="space-y-1">
            <Label htmlFor="filter-from">Dari</Label>
            <input
              id="filter-from"
              type="datetime-local"
              value={customFrom}
              onChange={(e) => setCustomFrom(e.target.value)}
              className="h-9 rounded-md border border-input bg-transparent px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              aria-label="Waktu mulai rentang khusus"
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="filter-to">Sampai</Label>
            <input
              id="filter-to"
              type="datetime-local"
              value={customTo}
              onChange={(e) => setCustomTo(e.target.value)}
              className="h-9 rounded-md border border-input bg-transparent px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              aria-label="Waktu selesai rentang khusus"
            />
          </div>
          <Button type="submit" size="sm">
            Terapkan rentang
          </Button>
          <Button type="button" variant="ghost" size="sm" onClick={() => setShowCustom(false)}>
            Batal
          </Button>
        </form>
      ) : null}
    </section>
  );
}
