import { useState, type FormEvent } from "react";
import { Search } from "lucide-react";
import { useGlobalFilters } from "@/hooks/useGlobalFilters";
import { useAuth } from "@/providers/AuthProvider";
import { useVpnBruteForce, useVpnEvents, useVpnSummary, type VpnEventParams } from "@/lib/api/moduleQueries";
import { formatDateTime, formatNumber } from "@/lib/format";
import { ApiError } from "@/lib/api/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ChartCard } from "@/components/primitives/ChartCard";
import { CopyableMono } from "@/components/primitives/CopyableMono";
import { DataTableShell } from "@/components/primitives/DataTableShell";
import { KpiCard } from "@/components/primitives/KpiCard";
import { PaginationBar } from "@/components/crud/PaginationBar";

function errMsg(error: unknown): string {
  return error instanceof ApiError ? error.hint : "Gagal memuat data. Coba lagi beberapa saat.";
}

export function VpnPage() {
  const filters = useGlobalFilters();
  const { user } = useAuth();
  const canEvents = user?.role === "admin" || user?.role === "network_engineer";

  const summary = useVpnSummary(filters);
  const brute = useVpnBruteForce(filters, 15);

  const [subtype, setSubtype] = useState("");
  const [action, setAction] = useState("");
  const [userFilter, setUserFilter] = useState("");
  const [offset, setOffset] = useState(0);
  const [submitted, setSubmitted] = useState<VpnEventParams | null>(null);
  const events = useVpnEvents(
    filters,
    { ...(submitted ?? {}), limit: 50, offset },
    canEvents && submitted !== null,
  );
  const eventRows = events.data ?? [];

  function onSearch(e: FormEvent) {
    e.preventDefault();
    setOffset(0);
    setSubmitted({
      ...(subtype.trim() ? { subtype: subtype.trim() } : {}),
      ...(action.trim() ? { action: action.trim() } : {}),
      ...(userFilter.trim() ? { user: userFilter.trim() } : {}),
    });
  }

  const total = (summary.data ?? []).reduce((a, r) => a + r.count, 0);
  const sslFails = (brute.data ?? []).reduce((a, r) => a + r.fails, 0);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-balance">VPN, Remote Access &amp; Auth</h1>
        <p className="mt-1 max-w-3xl text-sm text-muted-foreground text-pretty">
          Ringkasan SSL-VPN/IPsec, deteksi brute-force ssl-login-fail, dan event autentikasi terpaginasi.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <KpiCard title="Total Event VPN/Auth" value={formatNumber(total)} description="Semua subtype pada rentang terpilih" status="neutral" />
        <KpiCard
          title="Kegagalan Login SSL"
          value={formatNumber(sslFails)}
          description="Akumulasi fails pada panel brute-force (Top-15)"
          status={sslFails > 0 ? "warning" : "ok"}
          statusLabel={sslFails > 0 ? "Perlu perhatian" : "Tidak ada"}
        />
        <KpiCard
          title="Sumber Brute-Force"
          value={formatNumber(brute.data?.length ?? 0)}
          description="Kombinasi IP + pengguna terbanyak gagal login"
          status="neutral"
        />
      </div>

      <div className="grid gap-6 xl:grid-cols-2">
        <ChartCard
          title="Ringkasan per Subtype & Aksi"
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
                  <th scope="col" className="px-3 py-2 font-medium">Aksi</th>
                  <th scope="col" className="px-3 py-2 text-right font-medium">Jumlah</th>
                </tr>
              </thead>
              <tbody>
                {(summary.data ?? []).map((r, i) => (
                  <tr key={`${r.subtype}-${r.action}-${i}`} className="border-b last:border-0">
                    <td className="px-3 py-2 font-medium">{r.subtype}</td>
                    <td className="px-3 py-2">{r.action}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{formatNumber(r.count)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </DataTableShell>
        </ChartCard>

        <ChartCard
          title="Brute-Force Detection"
          description="ssl-login-fail per IP remote dan pengguna (action atau reason)."
          isLoading={brute.isPending}
          isError={brute.isError}
          errorMessage={brute.error ? errMsg(brute.error) : undefined}
          isEmpty={!brute.isPending && (brute.data?.length ?? 0) === 0}
          emptyMessage="Tidak ada kegagalan ssl-login-fail pada rentang terpilih."
          onRetry={() => void brute.refetch()}
        >
          <DataTableShell isEmpty={(brute.data?.length ?? 0) === 0}>
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left text-muted-foreground">
                  <th scope="col" className="px-3 py-2 font-medium">IP Remote</th>
                  <th scope="col" className="px-3 py-2 font-medium">Pengguna / Negara</th>
                  <th scope="col" className="px-3 py-2 text-right font-medium">Gagal</th>
                </tr>
              </thead>
              <tbody>
                {(brute.data ?? []).map((r, i) => (
                  <tr key={`${r.remip}-${r.user}-${i}`} className="border-b last:border-0">
                    <td className="px-3 py-2"><CopyableMono value={r.remip} label="IP remote" /></td>
                    <td className="px-3 py-2 text-xs">
                      {r.user || "tanpa user"}
                      <span className="block text-muted-foreground">
                        {r.remcountry}
                        {r.iso2 ? <Badge variant="outline" className="ml-2">{r.iso2}</Badge> : null}
                        {r.city ? <span className="ml-2">{r.city.city}, {r.city.country}</span> : null}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-right">
                      <Badge variant={r.fails >= 10 ? "destructive" : r.fails >= 3 ? "outline" : "secondary"} className="tabular-nums">
                        {formatNumber(r.fails)}
                      </Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </DataTableShell>
        </ChartCard>
      </div>

      {canEvents ? (
        <ChartCard
          title="Event VPN & Autentikasi"
          description="Berikutnya aktif hanya bila halaman penuh (50 baris)."
          isLoading={events.isPending && submitted !== null}
          isError={events.isError}
          errorMessage={events.error ? errMsg(events.error) : undefined}
          isEmpty={submitted !== null && eventRows.length === 0}
          emptyMessage="Tidak ada event yang cocok."
          onRetry={() => void events.refetch()}
          action={
            <form onSubmit={onSearch} className="flex flex-wrap items-end gap-2" aria-label="Filter event VPN">
              <div className="space-y-1">
                <Label htmlFor="vpn-subtype">Subtype</Label>
                <Input id="vpn-subtype" value={subtype} onChange={(e) => setSubtype(e.target.value)} placeholder="vpn…" className="h-8 w-28" />
              </div>
              <div className="space-y-1">
                <Label htmlFor="vpn-action">Aksi</Label>
                <Input id="vpn-action" value={action} onChange={(e) => setAction(e.target.value)} placeholder="ssl-login-fail…" className="h-8 w-36" />
              </div>
              <div className="space-y-1">
                <Label htmlFor="vpn-user">Pengguna</Label>
                <Input id="vpn-user" value={userFilter} onChange={(e) => setUserFilter(e.target.value)} placeholder="mis. bob…" className="h-8 w-32" />
              </div>
              <Button type="submit" size="sm">
                <Search className="h-3.5 w-3.5" aria-hidden="true" />
                Saring
              </Button>
            </form>
          }
        >
          {submitted === null ? (
            <p className="py-6 text-center text-sm text-muted-foreground">Pilih Saring untuk memuat event VPN.</p>
          ) : (
            <div className="space-y-3">
              <DataTableShell isEmpty={eventRows.length === 0}>
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b text-left text-muted-foreground">
                      <th scope="col" className="px-3 py-2 font-medium">Waktu</th>
                      <th scope="col" className="px-3 py-2 font-medium">Tunnel / Pengguna</th>
                      <th scope="col" className="px-3 py-2 font-medium">Remote</th>
                      <th scope="col" className="px-3 py-2 font-medium">Hasil</th>
                    </tr>
                  </thead>
                  <tbody>
                    {eventRows.map((e, i) => (
                      <tr key={`${e.ts}-${e.remip}-${i}`} className="border-b align-top last:border-0">
                        <td className="px-3 py-2 text-xs tabular-nums">{formatDateTime(e.ts)}</td>
                        <td className="px-3 py-2 text-xs">
                          <span className="font-medium text-foreground">{e.tunnelname || e.tunneltype || e.subtype}</span>
                          <span className="block text-muted-foreground">{e.user} · {e.user_group}</span>
                        </td>
                        <td className="px-3 py-2 text-xs">
                          <CopyableMono value={e.remip} label="IP remote" />
                          <span className="block text-muted-foreground">{e.remcountry} · tunnel {e.tunnelip}</span>
                        </td>
                        <td className="px-3 py-2 text-xs">
                          <Badge variant={e.action === "ssl-login-fail" || e.reason === "ssl-login-fail" ? "destructive" : "secondary"}>{e.action}</Badge>
                          {e.reason ? <span className="mt-1 block text-muted-foreground">{e.reason}</span> : null}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </DataTableShell>
              <PaginationBar rowsReturned={eventRows.length} limit={50} offset={offset} onOffsetChange={setOffset} />
            </div>
          )}
        </ChartCard>
      ) : (
        <p className="text-sm text-muted-foreground">
          Tabel event detail hanya untuk network_engineer/admin.
        </p>
      )}
    </div>
  );
}
