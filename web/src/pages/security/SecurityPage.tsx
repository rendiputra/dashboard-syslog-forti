import { useMemo, useState, type FormEvent } from "react";
import { Info, Search } from "lucide-react";
import { useGlobalFilters } from "@/hooks/useGlobalFilters";
import { useAuth } from "@/providers/AuthProvider";
import { ApiError } from "@/lib/api/client";
import {
  useAttackMap,
  useUtmCountries,
  useUtmEvents,
  useUtmSummary,
  useUtmTopDhost,
  type UtmEventParams,
} from "@/lib/api/moduleQueries";
import type { UtmCountryRow } from "@/lib/api/moduleTypes";
import { formatDateTime, formatNumber } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ChartCard } from "@/components/primitives/ChartCard";
import { CopyableMono } from "@/components/primitives/CopyableMono";
import { DataTableShell } from "@/components/primitives/DataTableShell";
import { KpiCard } from "@/components/primitives/KpiCard";
import { PaginationBar } from "@/components/crud/PaginationBar";
import { WorldChoropleth, type AttackPoint, type ChoroplethDatum } from "@/components/charts/WorldChoropleth";

function errMsg(error: unknown): string {
  return error instanceof ApiError ? error.hint : "Gagal memuat data. Coba lagi beberapa saat.";
}

export function SecurityPage() {
  const filters = useGlobalFilters();
  const { user } = useAuth();
  const canEvents = user?.role === "admin" || user?.role === "network_engineer";

  const summary = useUtmSummary(filters);
  const topDhost = useUtmTopDhost(filters, 10);
  const countries = useUtmCountries(filters);
  const attackMap = useAttackMap(filters, 30);

  const [subtype, setSubtype] = useState("");
  const [severity, setSeverity] = useState("");
  const [offset, setOffset] = useState(0);
  const [submitted, setSubmitted] = useState<UtmEventParams | null>(null);
  const eventParams: UtmEventParams = {
    ...(submitted ?? {}),
    limit: 50,
    offset,
  };
  const events = useUtmEvents(filters, eventParams, canEvents && submitted !== null);

  const { choropleth, reservedRows } = useMemo(() => {
    const map = new Map<string, ChoroplethDatum>();
    const reserved: UtmCountryRow[] = [];
    for (const c of countries.data ?? []) {
      if (c.iso3) {
        const prev = map.get(c.iso3);
        map.set(c.iso3, {
          iso3: c.iso3,
          name: c.country_name,
          value: (prev?.value ?? 0) + c.count,
        });
      } else {
        reserved.push(c);
      }
    }
    return { choropleth: [...map.values()], reservedRows: reserved };
  }, [countries.data]);

  const attackPoints: AttackPoint[] = useMemo(
    () =>
      (attackMap.data ?? [])
        .filter((p) => p.city)
        .map((p) => ({
          name: `${p.srcip} — ${p.city?.city ?? ""}, ${p.city?.country ?? ""}`,
          value: [p.city!.lon, p.city!.lat, p.count] as [number, number, number],
        })),
    [attackMap.data],
  );

  const totalThreats = (summary.data ?? []).reduce((a, r) => a + r.count, 0);
  const highCritical = (summary.data ?? [])
    .filter((r) => r.severity === "high" || r.severity === "critical")
    .reduce((a, r) => a + r.count, 0);

  function onSearch(e: FormEvent) {
    e.preventDefault();
    setOffset(0);
    setSubmitted({
      ...(subtype ? { subtype } : {}),
      ...(severity ? { severity } : {}),
    });
  }

  const eventsRows = events.data ?? [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-balance">Keamanan / UTM</h1>
        <p className="mt-1 max-w-3xl text-sm text-muted-foreground text-pretty">
          Ancaman per subtype dan severity, asal negara ISO, peta serangan GeoIP, domain terblokir, dan event detail.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <KpiCard title="Total Event UTM" value={formatNumber(totalThreats)} description="Semua subtype pada rentang terpilih" status="neutral" />
        <KpiCard
          title="High / Critical"
          value={formatNumber(highCritical)}
          description="Event severity high atau critical"
          status={highCritical > 0 ? "critical" : "ok"}
          statusLabel={highCritical > 0 ? "Perlu perhatian" : "Tidak ada"}
        />
        <KpiCard
          title="Negara Asal Terpantau"
          value={formatNumber(countries.data?.length ?? 0)}
          description={`${formatNumber(reservedRows.reduce((a, r) => a + r.count, 0))} event Reserved/tidak diketahui`}
          status="neutral"
        />
      </div>

      <ChartCard
        title="Distribusi per Subtype & Severity"
        isLoading={summary.isPending}
        isError={summary.isError}
        errorMessage={summary.error ? errMsg(summary.error) : undefined}
        isEmpty={!summary.isPending && (summary.data?.length ?? 0) === 0}
        onRetry={() => void summary.refetch()}
      >
        <DataTableShell isEmpty={(summary.data?.length ?? 0) === 0}>
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left text-muted-foreground">
                <th scope="col" className="px-3 py-2 font-medium">Subtype</th>
                <th scope="col" className="px-3 py-2 font-medium">Severity</th>
                <th scope="col" className="px-3 py-2 text-right font-medium">Jumlah</th>
              </tr>
            </thead>
            <tbody>
              {(summary.data ?? []).map((r, i) => (
                <tr key={`${r.subtype}-${r.severity}-${i}`} className="border-b last:border-0">
                  <td className="px-3 py-2 font-medium">{r.subtype}</td>
                  <td className="px-3 py-2">
                    <Badge variant={r.severity === "critical" || r.severity === "high" ? "destructive" : r.severity === "medium" ? "outline" : "secondary"}>
                      {r.severity}
                    </Badge>
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">{formatNumber(r.count)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </DataTableShell>
      </ChartCard>

      <div className="grid gap-6 xl:grid-cols-2">
        <ChartCard
          title="Peta Dunia Ancaman per Negara"
          description="Choropleth ISO-3 dari backend; dataset peta lokal offline."
          isLoading={countries.isPending}
          isError={countries.isError}
          errorMessage={countries.error ? errMsg(countries.error) : undefined}
          onRetry={() => void countries.refetch()}
        >
          <WorldChoropleth data={choropleth} points={attackPoints} />
          {reservedRows.length > 0 ? (
            <p className="mt-3 text-xs text-muted-foreground">
              Reserved / tidak diketahui:{" "}
              {reservedRows.map((r) => `${r.country_name || "(kosong)"} (${formatNumber(r.count)})`).join(" · ")}
            </p>
          ) : null}
          {attackMap.data && attackMap.data.length > 0 ? (
            <p className="mt-2 text-xs text-muted-foreground">
              {attackPoints.length} titik kota GeoIP dari {attackMap.data.length} IP teratas.
            </p>
          ) : null}
        </ChartCard>

        <div className="space-y-6">
          <GeoBanner />
          <ChartCard
            title="Top Blocked Domains"
            isLoading={topDhost.isPending}
            isError={topDhost.isError}
            errorMessage={topDhost.error ? errMsg(topDhost.error) : undefined}
            isEmpty={!topDhost.isPending && (topDhost.data?.length ?? 0) === 0}
            onRetry={() => void topDhost.refetch()}
          >
            <DataTableShell isEmpty={(topDhost.data?.length ?? 0) === 0}>
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left text-muted-foreground">
                    <th scope="col" className="px-3 py-2 font-medium">Domain</th>
                    <th scope="col" className="px-3 py-2 font-medium">Kategori</th>
                    <th scope="col" className="px-3 py-2 font-medium">Severity</th>
                    <th scope="col" className="px-3 py-2 text-right font-medium">Jumlah</th>
                  </tr>
                </thead>
                <tbody>
                  {(topDhost.data ?? []).map((r, i) => (
                    <tr key={`${r.dhost}-${r.severity}-${i}`} className="border-b last:border-0">
                      <td className="px-3 py-2"><CopyableMono value={r.dhost} label="Domain terblokir" /></td>
                      <td className="px-3 py-2">{r.category}</td>
                      <td className="px-3 py-2">{r.severity}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{formatNumber(r.count)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </DataTableShell>
          </ChartCard>
        </div>
      </div>

      {canEvents ? (
        <ChartCard
          title="Event UTM Detail"
          description="Telusuri event per baris. Berikutnya aktif hanya bila halaman penuh (50 baris)."
          isLoading={events.isPending && submitted !== null}
          isError={events.isError}
          errorMessage={events.error ? errMsg(events.error) : undefined}
          isEmpty={submitted !== null && eventsRows.length === 0}
          emptyMessage="Tidak ada event UTM yang cocok."
          onRetry={() => void events.refetch()}
          action={
            <form onSubmit={onSearch} className="flex flex-wrap items-end gap-2" aria-label="Filter event UTM">
              <div className="space-y-1">
                <Label htmlFor="utm-subtype">Subtype</Label>
                <Input id="utm-subtype" value={subtype} onChange={(e) => setSubtype(e.target.value)} placeholder="ips…" className="h-8 w-28" />
              </div>
              <div className="space-y-1">
                <Label htmlFor="utm-severity">Severity</Label>
                <Input id="utm-severity" value={severity} onChange={(e) => setSeverity(e.target.value)} placeholder="high…" className="h-8 w-28" />
              </div>
              <Button type="submit" size="sm">
                <Search className="h-3.5 w-3.5" aria-hidden="true" />
                Saring
              </Button>
            </form>
          }
        >
          {submitted === null ? (
            <p className="py-6 text-center text-sm text-muted-foreground">Pilih Saring untuk memuat event detail.</p>
          ) : (
            <div className="space-y-3">
              <DataTableShell isEmpty={eventsRows.length === 0}>
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b text-left text-muted-foreground">
                      <th scope="col" className="px-3 py-2 font-medium">Waktu</th>
                      <th scope="col" className="px-3 py-2 font-medium">Serangan / Kategori</th>
                      <th scope="col" className="px-3 py-2 font-medium">Sumber</th>
                      <th scope="col" className="px-3 py-2 font-medium">Host/URL</th>
                    </tr>
                  </thead>
                  <tbody>
                    {eventsRows.map((e, i) => (
                      <tr key={`${e.ts}-${e.sessionid}-${i}`} className="border-b align-top last:border-0">
                        <td className="px-3 py-2 text-xs tabular-nums">{formatDateTime(e.ts)}</td>
                        <td className="px-3 py-2">
                          <span className="font-medium">{e.attack_name || e.category || e.subtype}</span>
                          <span className="block text-xs text-muted-foreground">
                            {e.cve ? `CVE: ${e.cve} · ` : ""}{e.severity} · {e.action}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-xs">
                          <CopyableMono value={e.srcip} label="IP sumber" />
                          <span className="block text-muted-foreground">{e.srccountry} → {e.dstcountry} · {e.user || "tanpa user"}</span>
                        </td>
                        <td className="px-3 py-2 text-xs">
                          <span className="block break-all">{e.dhost || "—"}</span>
                          {e.url ? <span className="block break-all text-muted-foreground">{e.url}</span> : null}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </DataTableShell>
              <PaginationBar rowsReturned={eventsRows.length} limit={50} offset={offset} onOffsetChange={setOffset} />
            </div>
          )}
        </ChartCard>
      ) : (
        <p className="text-sm text-muted-foreground">
          Tabel event detail hanya untuk network_engineer/admin. Ringkasan, peta, dan top domain tetap dapat dilihat.
        </p>
      )}
    </div>
  );
}

/** Banner informatif bila .mmdb kota belum terpasang (meta geoip_city_available=false). */
function GeoBanner() {
  const filters = useGlobalFilters();
  const q = useAttackMap(filters, 1);
  // useAttackMap memakai ApiClient (envelope.data); ketersediaan kota dibaca dari
  // keberadaan koordinat pada hasil: bila tidak ada satu pun city, anggap banner relevan
  // hanya bila endpoint sukses tetapi semua city null. Bila query gagal, banner tidak ditampilkan
  // (panel peta sendiri yang menampilkan error).
  if (q.isPending || q.isError) return null;
  const rows = q.data ?? [];
  const anyCity = rows.some((r) => r.city !== null);
  if (anyCity) return null;
  return (
    <div className="flex items-start gap-3 rounded-xl border border-amber-600/40 bg-amber-50 px-4 py-3 text-sm dark:bg-amber-950/30" role="status">
      <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-300" aria-hidden="true" />
      <p className="text-pretty">
        <span className="font-medium">Koordinat kota belum tersedia.</span> File GeoIP City (.mmdb) belum terpasang di
        server, sehingga overlay serangan disembunyikan. Choropleth negara tetap bekerja penuh.
      </p>
    </div>
  );
}
