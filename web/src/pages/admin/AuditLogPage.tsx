import { useState } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import { useAuditLog } from "@/lib/api/moduleQueries";
import { ApiError } from "@/lib/api/client";
import { formatDateTime, formatNumber } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { ChartCard } from "@/components/primitives/ChartCard";
import { CopyableMono } from "@/components/primitives/CopyableMono";
import { DataTableShell } from "@/components/primitives/DataTableShell";

const PAGE_LIMIT = 100;

export function formatDetails(details: unknown): string {
  if (details === undefined || details === null) return "{}";
  if (typeof details === "string") return details;
  try {
    return JSON.stringify(details, null, 2);
  } catch {
    return String(details);
  }
}

export function AuditLogPage() {
  const [limit, setLimit] = useState(PAGE_LIMIT);
  const [expanded, setExpanded] = useState<number | null>(null);
  const query = useAuditLog(limit, true);
  const rows = query.data ?? [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-balance">Log Audit Aplikasi</h1>
        <p className="mt-1 max-w-3xl text-sm text-muted-foreground text-pretty">
          Jejak aksi mutasi beserta aktor, target, dan IP klien. Backend membatasi limit maksimal 500; kontrol Berikutnya
          menggandakan batas pengambilan karena endpoint tidak mengirim total.
        </p>
      </div>

      <ChartCard
        title="Aksi Mutasi Terbaru"
        description="Detail JSON dapat dibuka per baris. Tidak ada kata sandi/hash pada details."
        isLoading={query.isPending}
        isError={query.isError}
        errorMessage={query.error instanceof ApiError ? query.error.hint : query.isError ? "Gagal memuat audit log." : undefined}
        isEmpty={!query.isPending && rows.length === 0}
        emptyMessage="Belum ada aksi mutasi yang tercatat."
        onRetry={() => void query.refetch()}
      >
        <div className="space-y-3">
          <DataTableShell isEmpty={rows.length === 0}>
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left text-muted-foreground">
                  <th scope="col" className="px-2 py-2 font-medium"><span className="sr-only">Detail</span></th>
                  <th scope="col" className="px-3 py-2 font-medium">Waktu / Aktor</th>
                  <th scope="col" className="px-3 py-2 font-medium">Aksi</th>
                  <th scope="col" className="px-3 py-2 font-medium">Target</th>
                  <th scope="col" className="px-3 py-2 font-medium">IP Klien</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={`${r.id ?? i}-${r.created_at ?? ""}`} className="border-b align-top last:border-0">
                    <td className="px-2 py-2">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7"
                        onClick={() => setExpanded(expanded === i ? null : i)}
                        aria-expanded={expanded === i}
                        aria-label={expanded === i ? "Tutup detail audit" : "Buka detail audit"}
                      >
                        {expanded === i ? <ChevronUp className="h-4 w-4" aria-hidden="true" /> : <ChevronDown className="h-4 w-4" aria-hidden="true" />}
                      </Button>
                    </td>
                    <td className="px-3 py-2 text-xs tabular-nums">
                      {formatDateTime(r.created_at)}
                      <span className="block text-muted-foreground">user #{r.user_id ?? "—"}</span>
                    </td>
                    <td className="px-3 py-2 font-mono text-xs break-all" translate="no">{r.action}</td>
                    <td className="px-3 py-2 text-xs">
                      {r.target_type || "—"}
                      {r.target_id ? <span className="block text-muted-foreground"><CopyableMono value={r.target_id} /></span> : null}
                    </td>
                    <td className="px-3 py-2 text-xs"><CopyableMono value={r.ip || "—"} label="IP klien" /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </DataTableShell>

          {expanded !== null && rows[expanded] ? (
            <div className="rounded-lg border bg-muted/40 p-3">
              <p className="mb-1 text-xs font-medium text-muted-foreground">Details (JSON)</p>
              <pre className="max-h-64 overflow-auto whitespace-pre-wrap break-all font-mono text-xs" translate="no">
                {formatDetails(rows[expanded].details)}
              </pre>
            </div>
          ) : null}

          <div className="flex items-center justify-between gap-3">
            <p className="text-xs text-muted-foreground tabular-nums" aria-live="polite">
              Menampilkan {formatNumber(rows.length)} dari batas {formatNumber(limit)} baris
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={rows.length < limit || limit >= 500}
              onClick={() => setLimit((v) => Math.min(500, v * 2))}
              aria-label="Muat lebih banyak audit"
            >
              Muat lebih banyak
            </Button>
          </div>
        </div>
      </ChartCard>
    </div>
  );
}
