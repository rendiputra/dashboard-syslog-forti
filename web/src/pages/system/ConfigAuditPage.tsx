import { Fragment, useState, type FormEvent } from "react";
import { ChevronDown, ChevronUp, Search } from "lucide-react";
import { useGlobalFilters } from "@/hooks/useGlobalFilters";
import { useConfigAuditList, type ConfigAuditParams } from "@/lib/api/moduleQueries";
import type { ConfigAuditRow } from "@/lib/api/moduleTypes";
import { formatDateTime } from "@/lib/format";
import { ApiError } from "@/lib/api/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ChartCard } from "@/components/primitives/ChartCard";
import { CopyableMono } from "@/components/primitives/CopyableMono";
import { DataTableShell } from "@/components/primitives/DataTableShell";
import { PaginationBar } from "@/components/crud/PaginationBar";

function errMsg(error: unknown): string {
  return error instanceof ApiError ? error.hint : "Gagal memuat data. Coba lagi beberapa saat.";
}

export function ConfigAuditPage() {
  const filters = useGlobalFilters();
  const [hideSystem, setHideSystem] = useState(true);
  const [adminUser, setAdminUser] = useState("");
  const [uiChannel, setUiChannel] = useState("");
  const [adminIp, setAdminIp] = useState("");
  const [cfgpath, setCfgpath] = useState("");
  const [offset, setOffset] = useState(0);
  const [expanded, setExpanded] = useState<number | null>(null);
  const [submitted, setSubmitted] = useState<ConfigAuditParams>({ hideSystem: true });

  const params: ConfigAuditParams = { ...submitted, limit: 50, offset };
  const query = useConfigAuditList(filters, params, true);
  const rows = query.data ?? [];

  function onSearch(e: FormEvent) {
    e.preventDefault();
    setOffset(0);
    setExpanded(null);
    setSubmitted({
      hideSystem,
      ...(adminUser.trim() ? { user: adminUser.trim() } : {}),
      ...(uiChannel.trim() ? { uiChannel: uiChannel.trim() } : {}),
      ...(adminIp.trim() ? { adminIp: adminIp.trim() } : {}),
      ...(cfgpath.trim() ? { cfgpath: cfgpath.trim() } : {}),
    });
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-balance">Audit Konfigurasi</h1>
        <p className="mt-1 max-w-3xl text-sm text-muted-foreground text-pretty">
          Jejak perubahan konfigurasi dengan diff Before vs After. Event sistem disembunyikan secara default.
        </p>
      </div>

      <form onSubmit={onSearch} className="flex flex-wrap items-end gap-4 rounded-xl border bg-card p-4" aria-label="Filter audit konfigurasi">
        <div className="flex items-center gap-2 pb-1">
          <Checkbox
            id="hide-system"
            checked={hideSystem}
            onCheckedChange={(v) => {
              const next = v === true;
              setHideSystem(next);
              setSubmitted((prev) => ({ ...prev, hideSystem: next }));
              setOffset(0);
            }}
            aria-label="Sembunyikan event sistem"
          />
          <Label htmlFor="hide-system" className="cursor-pointer">Sembunyikan event sistem</Label>
        </div>
        <div className="space-y-1">
          <Label htmlFor="cfg-admin">Admin</Label>
          <Input id="cfg-admin" value={adminUser} onChange={(e) => setAdminUser(e.target.value)} placeholder="mis. admin…" className="h-9 w-44" autoComplete="off" spellCheck={false} />
        </div>
        <div className="space-y-1">
          <Label htmlFor="cfg-channel">Kanal UI</Label>
          <Input id="cfg-channel" value={uiChannel} onChange={(e) => setUiChannel(e.target.value)} placeholder="mis. GUI" className="h-9 w-36" autoComplete="off" spellCheck={false} />
        </div>
        <div className="space-y-1">
          <Label htmlFor="cfg-admin-ip">IP Admin</Label>
          <Input id="cfg-admin-ip" value={adminIp} onChange={(e) => setAdminIp(e.target.value)} placeholder="mis. 10.10.1.50" className="h-9 w-36" autoComplete="off" spellCheck={false} inputMode="decimal" />
        </div>
        <div className="space-y-1">
          <Label htmlFor="cfg-cfgpath">Jalur Konfigurasi</Label>
          <Input id="cfg-cfgpath" value={cfgpath} onChange={(e) => setCfgpath(e.target.value)} placeholder="mis. firewall.policy" className="h-9 w-44" autoComplete="off" spellCheck={false} />
        </div>
        <Button type="submit" size="sm">
          <Search className="h-3.5 w-3.5" aria-hidden="true" />
          Terapkan
        </Button>
        <p className="text-xs text-muted-foreground">
          Filter kanal UI, IP admin (IPv4), dan jalur konfigurasi diterapkan sebagai parameter backend.
        </p>
      </form>

      <ChartCard
        title="Daftar Perubahan Konfigurasi"
        description="Buka baris untuk melihat diff. Bila cfgattr_parse_ok=false, blok cfgattr_raw mentah ditampilkan utuh."
        isLoading={query.isPending}
        isError={query.isError}
        errorMessage={query.error ? errMsg(query.error) : undefined}
        isEmpty={!query.isPending && rows.length === 0}
        onRetry={() => void query.refetch()}
      >
        <div className="space-y-3">
          <DataTableShell isEmpty={rows.length === 0}>
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left text-muted-foreground">
                  <th scope="col" className="px-2 py-2 font-medium"><span className="sr-only">Detail</span></th>
                  <th scope="col" className="px-3 py-2 font-medium">Waktu / Admin</th>
                  <th scope="col" className="px-3 py-2 font-medium">Jalur & Objek</th>
                  <th scope="col" className="px-3 py-2 font-medium">Kanal</th>
                  <th scope="col" className="px-3 py-2 font-medium">Parse</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r, i) => (
                  <Fragment key={`${r.ts}-${r.devid}-${r.cfgobj}-${i}`}>
                    <tr className="border-b align-top last:border-0">
                      <td className="px-2 py-2">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7"
                          onClick={() => setExpanded(expanded === i ? null : i)}
                          aria-expanded={expanded === i}
                          aria-label={expanded === i ? "Tutup diff konfigurasi" : "Buka diff konfigurasi"}
                        >
                          {expanded === i ? <ChevronUp className="h-4 w-4" aria-hidden="true" /> : <ChevronDown className="h-4 w-4" aria-hidden="true" />}
                        </Button>
                      </td>
                      <td className="px-3 py-2 text-xs tabular-nums">
                        {formatDateTime(r.ts)}
                        <span className="block text-muted-foreground">{r.admin_user || "sistem"} · {r.devid}/{r.vd}</span>
                      </td>
                      <td className="px-3 py-2 text-xs">
                        <span className="font-medium text-foreground">{r.cfgpath || "—"}</span>
                        <span className="block text-muted-foreground">objek <CopyableMono value={r.cfgobj || "—"} /></span>
                      </td>
                      <td className="px-3 py-2 text-xs">
                        {r.ui_channel || r.ui_raw || "—"}
                        <span className="block text-muted-foreground"><CopyableMono value={r.admin_ip} label="IP admin" /></span>
                      </td>
                      <td className="px-3 py-2">
                        {r.cfgattr_parse_ok ? (
                          <Badge variant="secondary">Terurai</Badge>
                        ) : (
                          <Badge variant="destructive">Fallback mentah</Badge>
                        )}
                        {r.is_system_event ? <Badge variant="outline" className="ml-2">Sistem</Badge> : null}
                      </td>
                    </tr>
                    {expanded === i ? (
                      <tr className="border-b bg-muted/40 last:border-0">
                        <td colSpan={5} className="px-4 py-3">
                          <ConfigDiffPanel row={r} />
                        </td>
                      </tr>
                    ) : null}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </DataTableShell>
          <PaginationBar rowsReturned={rows.length} limit={50} offset={offset} onOffsetChange={setOffset} />
        </div>
      </ChartCard>
    </div>
  );
}

export function ConfigDiffPanel({ row }: { row: ConfigAuditRow }) {
  return (
    <div className="space-y-3 text-sm">
      <div className="flex flex-wrap gap-2 text-xs text-muted-foreground">
        <span>Aksi: <span className="font-medium text-foreground">{row.action}</span></span>
        <span>LogID: <span className="font-mono" translate="no">{row.logid}</span></span>
        <span>Ingest: {formatDateTime(row.ingest_ts)}</span>
      </div>

      {row.cfgattr_parse_ok ? (
        row.changes.length > 0 ? (
          <div className="overflow-x-auto rounded-lg border">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b bg-muted/60 text-left">
                  <th scope="col" className="px-3 py-2 font-medium">Atribut</th>
                  <th scope="col" className="px-3 py-2 font-medium">Before (lama)</th>
                  <th scope="col" className="px-3 py-2 font-medium">After (baru)</th>
                </tr>
              </thead>
              <tbody>
                {row.changes.map((c, i) => (
                  <tr key={`${c.attr}-${i}`} className="border-b last:border-0 align-top">
                    <td className="px-3 py-2 font-medium" translate="no">{c.attr}</td>
                    <td className="px-3 py-2 break-all bg-red-50 text-red-800 dark:bg-red-950/30 dark:text-red-200">{c.old_val || "—"}</td>
                    <td className="px-3 py-2 break-all bg-emerald-50 text-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-200">{c.new_val || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-xs text-muted-foreground">Tidak ada perubahan atribut yang terurai pada event ini.</p>
        )
      ) : (
        <div className="space-y-2" role="alert">
          <Badge variant="destructive">Parse gagal — menampilkan cfgattr mentah</Badge>
          <pre className="max-h-64 overflow-auto whitespace-pre-wrap break-all rounded-lg border bg-background p-3 font-mono text-xs" translate="no">
            {row.cfgattr_raw || "(kosong)"}
          </pre>
        </div>
      )}

      {row.cli_command ? (
        <div>
          <p className="text-xs font-medium text-muted-foreground">Perintah CLI</p>
          <pre className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap break-all rounded-lg border bg-background p-3 font-mono text-xs" translate="no">
            {row.cli_command}
          </pre>
        </div>
      ) : null}
      {row.msg ? <p className="text-xs text-muted-foreground">{row.msg}</p> : null}
    </div>
  );
}
