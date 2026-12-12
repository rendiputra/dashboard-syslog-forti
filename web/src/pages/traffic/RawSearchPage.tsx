import { Fragment, useState, type FormEvent } from "react";
import { ChevronDown, ChevronUp, Search } from "lucide-react";
import { useGlobalFilters } from "@/hooks/useGlobalFilters";
import { useRawSearch, type RawSearchParams } from "@/lib/api/moduleQueries";
import type { RawLogRow } from "@/lib/api/moduleTypes";
import { formatBytes, formatDateTime, formatNumber } from "@/lib/format";
import { ApiError } from "@/lib/api/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { ChartCard } from "@/components/primitives/ChartCard";
import { CopyableMono } from "@/components/primitives/CopyableMono";
import { DataTableShell } from "@/components/primitives/DataTableShell";
import { PaginationBar } from "@/components/crud/PaginationBar";

const PAGE_LIMIT = 50;

export function RawSearchPage() {
  const filters = useGlobalFilters();
  const [srcip, setSrcip] = useState("");
  const [dhost, setDhost] = useState("");
  const [user, setUser] = useState("");
  const [offset, setOffset] = useState(0);
  const [submitted, setSubmitted] = useState<RawSearchParams | null>(null);
  const [expanded, setExpanded] = useState<number | null>(null);

  const params: RawSearchParams = {
    ...(submitted ?? {}),
    limit: PAGE_LIMIT,
    offset,
  };
  const query = useRawSearch(filters, params, submitted !== null);
  const rows = query.data ?? [];

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    setOffset(0);
    setExpanded(null);
    setSubmitted({
      ...(srcip.trim() ? { srcip: srcip.trim() } : {}),
      ...(dhost.trim() ? { dhost: dhost.trim() } : {}),
      ...(user.trim() ? { user: user.trim() } : {}),
    });
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-balance">Pencarian Log Mentah</h1>
        <p className="mt-1 max-w-3xl text-sm text-muted-foreground text-pretty">
          Forensik baris fgt_logs_raw (maks. 200 baris per permintaan backend). Rentang waktu mengikuti filter global.
        </p>
      </div>

      <form onSubmit={onSubmit} className="grid gap-3 rounded-xl border bg-card p-4 sm:grid-cols-2 xl:grid-cols-4" aria-label="Filter pencarian log mentah">
        <div className="space-y-1">
          <Label htmlFor="raw-srcip">IP sumber</Label>
          <Input id="raw-srcip" name="srcip" autoComplete="off" spellCheck={false} value={srcip} onChange={(e) => setSrcip(e.target.value)} placeholder="mis. 10.10.20.45…" />
        </div>
        <div className="space-y-1">
          <Label htmlFor="raw-dhost">Host tujuan</Label>
          <Input id="raw-dhost" name="dhost" autoComplete="off" spellCheck={false} value={dhost} onChange={(e) => setDhost(e.target.value)} placeholder="mis. example.com…" />
        </div>
        <div className="space-y-1">
          <Label htmlFor="raw-user">Pengguna</Label>
          <Input id="raw-user" name="user" autoComplete="off" spellCheck={false} value={user} onChange={(e) => setUser(e.target.value)} placeholder="mis. alice…" />
        </div>
        <div className="flex items-end">
          <Button type="submit" className="w-full">
            <Search className="h-4 w-4" aria-hidden="true" />
            Cari log
          </Button>
        </div>
      </form>

      <ChartCard
        title="Hasil Log Mentah"
        description="Klik tombol detail pada baris untuk membandingkan byte mentah vs efektif (anti double-count)."
        isLoading={query.isPending && submitted !== null}
        isError={query.isError}
        errorMessage={query.error instanceof ApiError ? query.error.hint : query.isError ? "Gagal memuat log mentah." : undefined}
        isEmpty={submitted !== null && !query.isPending && rows.length === 0}
        emptyMessage="Tidak ada log yang cocok pada rentang dan filter terpilih."
        onRetry={() => void query.refetch()}
      >
        {submitted === null ? (
          <p className="py-6 text-center text-sm text-muted-foreground">Pilih Cari log untuk menjalankan pencarian pada rentang global terpilih.</p>
        ) : (
          <div className="space-y-3">
            <DataTableShell isEmpty={rows.length === 0}>
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left text-muted-foreground">
                    <th scope="col" className="px-2 py-2 font-medium"><span className="sr-only">Detail</span></th>
                    <th scope="col" className="px-3 py-2 font-medium">Waktu / Log</th>
                    <th scope="col" className="px-3 py-2 font-medium">Sumber → Tujuan</th>
                    <th scope="col" className="px-3 py-2 font-medium">Aksi</th>
                    <th scope="col" className="px-3 py-2 text-right font-medium">Efektif (sent/rcvd)</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r, i) => (
                    <Fragment key={`${r.ts}-${r.sessionid}-${i}`}>
                      <tr className="border-b align-top last:border-0">
                        <td className="px-2 py-2">
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7"
                            onClick={() => setExpanded(expanded === i ? null : i)}
                            aria-expanded={expanded === i}
                            aria-label={expanded === i ? "Tutup detail log" : "Buka detail log"}
                          >
                            {expanded === i ? <ChevronUp className="h-4 w-4" aria-hidden="true" /> : <ChevronDown className="h-4 w-4" aria-hidden="true" />}
                          </Button>
                        </td>
                        <td className="px-3 py-2 text-xs tabular-nums">
                          {formatDateTime(r.ts)}
                          <span className="block text-muted-foreground">{r.type}/{r.subtype} · logid <CopyableMono value={r.logid} /></span>
                        </td>
                        <td className="px-3 py-2 text-xs">
                          <CopyableMono value={r.srcip} label="IP sumber" />
                          <span className="block text-muted-foreground">→ <CopyableMono value={r.dstip} label="IP tujuan" /> · {r.dstport}</span>
                          <span className="block text-muted-foreground">{r.dhost || "tanpa nama host"}</span>
                        </td>
                        <td className="px-3 py-2">
                          <Badge variant={r.action === "deny" || r.action === "blocked" ? "destructive" : "secondary"}>{r.action}</Badge>
                          <span className="mt-1 block text-xs text-muted-foreground">{r.user || "tanpa user"}</span>
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums">
                          {formatBytes(r.eff_sentbyte)} / {formatBytes(r.eff_rcvdbyte)}
                        </td>
                      </tr>
                      {expanded === i ? (
                        <tr className="border-b bg-muted/40 last:border-0">
                          <td colSpan={5} className="px-4 py-3">
                            <RawDetail row={r} />
                          </td>
                        </tr>
                      ) : null}
                    </Fragment>
                  ))}
                </tbody>
              </table>
            </DataTableShell>
            <PaginationBar
              rowsReturned={rows.length}
              limit={PAGE_LIMIT}
              offset={offset}
              onOffsetChange={(next) => {
                setOffset(next);
                setExpanded(null);
              }}
            />
          </div>
        )}
      </ChartCard>
    </div>
  );
}

function RawDetail({ row }: { row: RawLogRow }) {
  const deltaUsed = row.eff_sentbyte !== row.sentbyte || row.eff_rcvdbyte !== row.rcvdbyte;
  return (
    <div className="grid gap-4 text-sm md:grid-cols-2">
      <dl className="space-y-1.5 text-xs">
        <DetailTerm term="Waktu ingest (server)" value={formatDateTime(row.ingest_ts)} />
        <DetailTerm term="Perangkat" value={`${row.devid} · ${row.devname} · VDOM ${row.vd}`} />
        <DetailTerm term="Sesi" value={String(row.sessionid)} mono />
        <DetailTerm term="Antarmuka" value={`${row.srcintf} → ${row.dstintf}${row.vwlname ? ` · ${row.vwlname}` : ""}`} />
        <DetailTerm term="Policy" value={`${row.policyname || "—"} (#${row.policyid}) · ${row.level}`} />
        <DetailTerm term="Layanan/Aplikasi" value={`${row.service || "—"} · ${row.app || "—"} · risiko ${row.apprisk || "—"}`} />
        <DetailTerm term="Durasi" value={`${formatNumber(row.duration)} dtk`} />
        <div>
          <dt className="font-medium text-muted-foreground">MAC sumber (src/master/dst)</dt>
          <dd className="mt-0.5">
            <CopyableMono value={row.srcmac || "—"} label="MAC sumber" />
            <span className="mx-1 text-muted-foreground">/</span>
            <CopyableMono value={row.mastersrcmac || "—"} label="MAC master" />
            <span className="mx-1 text-muted-foreground">/</span>
            <CopyableMono value={row.dstmac || "—"} label="MAC tujuan" />
          </dd>
        </div>
      </dl>
      <dl className="space-y-1.5 text-xs">
        <div>
          <dt className="font-medium text-muted-foreground">Byte mentah vs efektif</dt>
          <dd className="mt-0.5 tabular-nums">
            sentbyte {formatNumber(row.sentbyte)} · rcvdbyte {formatNumber(row.rcvdbyte)}
            <span className="block">
              efektif sent {formatBytes(row.eff_sentbyte)} · rcvd {formatBytes(row.eff_rcvdbyte)}
            </span>
            {deltaUsed ? (
              <span className="mt-1 inline-flex">
                <Badge variant="secondary">Normalisasi delta/sesi-start diterapkan backend</Badge>
              </span>
            ) : (
              <span className="mt-1 inline-flex">
                <Badge variant="outline">Efektif = mentah</Badge>
              </span>
            )}
          </dd>
        </div>
        <div>
          <dt className="font-medium text-muted-foreground">Pesan</dt>
          <dd className="mt-0.5 break-words">{row.msg || "—"}</dd>
        </div>
        <p className="text-muted-foreground text-pretty">
          Catatan kejujuran kontrak: endpoint raw-search Fase 3 tidak mengirim sentdelta/has_delta/extra/raw_log/poluuid,
          sehingga panel ini hanya menampilkan field yang benar-benar tersedia dari backend.
        </p>
      </dl>
    </div>
  );
}

function DetailTerm({ term, value, mono }: { term: string; value: string; mono?: boolean }) {
  return (
    <div>
      <dt className="font-medium text-muted-foreground">{term}</dt>
      <dd className={mono ? "mt-0.5 font-mono tabular-nums" : "mt-0.5"} translate={mono ? "no" : undefined}>{value}</dd>
    </div>
  );
}
