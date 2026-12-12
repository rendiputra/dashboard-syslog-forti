import { useState, type FormEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { useAuth } from "@/providers/AuthProvider";
import { useAlertRules } from "@/lib/api/moduleQueries";
import { api, ApiError } from "@/lib/api/client";
import type { AlertRule } from "@/lib/api/types";
import type { AlertRuleInput } from "@/lib/api/moduleTypes";
import { formatDateTime } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ChartCard } from "@/components/primitives/ChartCard";
import { MegaDialog } from "@/components/crud/MegaDialog";
import { ConfirmDialog } from "@/components/crud/ConfirmDialog";
import { DataTableShell } from "@/components/primitives/DataTableShell";

const SEVERITIES = ["info", "warning", "critical"] as const;

export function validateAlertInput(v: { name: string; module: string; severity: string; conditionText: string }): string | null {
  if (!v.name.trim()) return "Nama alert wajib diisi.";
  if (!v.module.trim()) return "Modul wajib diisi.";
  if (!SEVERITIES.includes(v.severity as (typeof SEVERITIES)[number])) return "Severity harus info, warning, atau critical.";
  try {
    const parsed: unknown = JSON.parse(v.conditionText || "{}");
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return "Kondisi harus berupa objek JSON.";
  } catch {
    return "Kondisi bukan JSON yang valid.";
  }
  return null;
}

export function AlertsPage() {
  const { user } = useAuth();
  const canWrite = user?.role === "admin" || user?.role === "network_engineer";
  const queryClient = useQueryClient();
  const rules = useAlertRules();
  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["alert-rules"] });

  const createMut = useMutation({
    mutationFn: (body: AlertRuleInput) => api.post<AlertRule>("/alerts/rules", body),
    onSuccess: invalidate,
  });
  const updateMut = useMutation({
    mutationFn: (args: { id: number; body: AlertRuleInput }) => api.put<AlertRule>(`/alerts/rules/${args.id}`, args.body),
    onSuccess: invalidate,
  });
  const deleteMut = useMutation({
    mutationFn: (id: number) => api.delete<void>(`/alerts/rules/${id}`),
    onSuccess: invalidate,
  });

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<AlertRule | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AlertRule | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const [name, setName] = useState("");
  const [moduleName, setModuleName] = useState("");
  const [severity, setSeverity] = useState<string>("warning");
  const [enabled, setEnabled] = useState(true);
  const [conditionText, setConditionText] = useState("{}");

  function openCreate() {
    setEditing(null);
    setName("");
    setModuleName("");
    setSeverity("warning");
    setEnabled(true);
    setConditionText("{}");
    setFormError(null);
    setDialogOpen(true);
  }

  function openEdit(rule: AlertRule) {
    setEditing(rule);
    setName(rule.name);
    setModuleName(rule.module);
    setSeverity(rule.severity);
    setEnabled(rule.is_enabled);
    setConditionText(JSON.stringify(rule.condition ?? {}, null, 2));
    setFormError(null);
    setDialogOpen(true);
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const err = validateAlertInput({ name, module: moduleName, severity, conditionText });
    if (err) {
      setFormError(err);
      return;
    }
    setFormError(null);
    const body: AlertRuleInput = {
      name: name.trim(),
      module: moduleName.trim(),
      condition: JSON.parse(conditionText || "{}") as Record<string, unknown>,
      severity,
      is_enabled: enabled,
    };
    try {
      if (editing) await updateMut.mutateAsync({ id: editing.id, body });
      else await createMut.mutateAsync(body);
      setDialogOpen(false);
      setEditing(null);
    } catch (err2) {
      setFormError(err2 instanceof ApiError ? err2.hint : "Simpan alert gagal. Coba lagi.");
    }
  }

  async function onToggle(rule: AlertRule) {
    const body: AlertRuleInput = {
      name: rule.name,
      module: rule.module,
      condition: rule.condition ?? {},
      severity: rule.severity,
      is_enabled: !rule.is_enabled,
    };
    await updateMut.mutateAsync({ id: rule.id, body });
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-balance">Aturan Alert</h1>
          <p className="mt-1 max-w-3xl text-sm text-muted-foreground text-pretty">
            {canWrite
              ? "Kelola aturan alert. Perubahan antarmuka memakai PUT payload lengkap sesuai kontrak backend."
              : "Anda memiliki akses baca saja. Pembuatan dan perubahan aturan memerlukan role engineer/admin."}
          </p>
        </div>
        {canWrite ? (
          <Button type="button" onClick={openCreate}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            Alert baru
          </Button>
        ) : null}
      </div>

      <ChartCard
        title="Daftar Aturan"
        isLoading={rules.isPending}
        isError={rules.isError}
        errorMessage={rules.error instanceof ApiError ? rules.error.hint : rules.isError ? "Gagal memuat aturan alert." : undefined}
        isEmpty={!rules.isPending && (rules.data?.length ?? 0) === 0}
        emptyMessage="Belum ada aturan alert. Buat aturan pertama bila Anda memiliki izin tulis."
        onRetry={() => void rules.refetch()}
      >
        <DataTableShell isEmpty={(rules.data?.length ?? 0) === 0}>
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left text-muted-foreground">
                <th scope="col" className="px-3 py-2 font-medium">Nama / Modul</th>
                <th scope="col" className="px-3 py-2 font-medium">Severity</th>
                <th scope="col" className="px-3 py-2 font-medium">Kondisi</th>
                <th scope="col" className="px-3 py-2 font-medium">Status</th>
                {canWrite ? <th scope="col" className="px-3 py-2 font-medium"><span className="sr-only">Aksi</span></th> : null}
              </tr>
            </thead>
            <tbody>
              {(rules.data ?? []).map((r) => (
                <tr key={r.id} className="border-b align-top last:border-0">
                  <td className="px-3 py-2">
                    <span className="font-medium">{r.name}</span>
                    <span className="block text-xs text-muted-foreground">{r.module} · dibuat {formatDateTime(r.created_at)}</span>
                  </td>
                  <td className="px-3 py-2">
                    <Badge variant={r.severity === "critical" ? "destructive" : r.severity === "warning" ? "outline" : "secondary"}>{r.severity}</Badge>
                  </td>
                  <td className="px-3 py-2">
                    <code className="block max-w-md truncate font-mono text-xs" translate="no" title={JSON.stringify(r.condition)}>
                      {JSON.stringify(r.condition)}
                    </code>
                  </td>
                  <td className="px-3 py-2">
                    <Badge variant={r.is_enabled ? "default" : "outline"}>{r.is_enabled ? "Aktif" : "Nonaktif"}</Badge>
                  </td>
                  {canWrite ? (
                    <td className="px-3 py-2">
                      <div className="flex gap-1">
                        <Button type="button" variant="ghost" size="sm" onClick={() => void onToggle(r)} aria-label={r.is_enabled ? `Nonaktifkan ${r.name}` : `Aktifkan ${r.name}`}>
                          {r.is_enabled ? "Nonaktifkan" : "Aktifkan"}
                        </Button>
                        <Button type="button" variant="ghost" size="icon" className="h-8 w-8" onClick={() => openEdit(r)} aria-label={`Ubah ${r.name}`}>
                          <Pencil className="h-4 w-4" aria-hidden="true" />
                        </Button>
                        <Button type="button" variant="ghost" size="icon" className="h-8 w-8 text-destructive" onClick={() => setDeleteTarget(r)} aria-label={`Hapus ${r.name}`}>
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </Button>
                      </div>
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
        </DataTableShell>
      </ChartCard>

      <MegaDialog
        open={dialogOpen}
        onOpenChange={(o) => {
          setDialogOpen(o);
          if (!o) setEditing(null);
        }}
        title={editing ? "Ubah aturan alert" : "Buat aturan alert baru"}
        description="Nama, modul, dan severity wajib. Kondisi adalah objek JSON."
      >
        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          <div className="space-y-1">
            <Label htmlFor="alert-name">Nama</Label>
            <Input id="alert-name" name="name" value={name} onChange={(e) => setName(e.target.value)} placeholder="mis. UTM High Spike…" required />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="alert-module">Modul</Label>
              <Input id="alert-module" name="module" value={moduleName} onChange={(e) => setModuleName(e.target.value)} placeholder="mis. security…" required />
            </div>
            <div className="space-y-1">
              <Label htmlFor="alert-severity">Severity</Label>
              <select
                id="alert-severity"
                aria-label="Severity alert"
                className="h-9 w-full rounded-md border border-input bg-transparent px-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                value={severity}
                onChange={(e) => setSeverity(e.target.value)}
              >
                {SEVERITIES.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </div>
          </div>
          <div className="space-y-1">
            <Label htmlFor="alert-condition">Kondisi (JSON)</Label>
            <textarea
              id="alert-condition"
              name="condition"
              rows={5}
              value={conditionText}
              onChange={(e) => setConditionText(e.target.value)}
              className="w-full rounded-md border border-input bg-transparent px-3 py-2 font-mono text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              spellCheck={false}
              aria-invalid={formError ? true : undefined}
            />
          </div>
          <div className="flex items-center gap-2">
            <Checkbox id="alert-enabled" checked={enabled} onCheckedChange={(v) => setEnabled(v === true)} aria-label="Alert aktif" />
            <Label htmlFor="alert-enabled" className="cursor-pointer">Aktif</Label>
          </div>
          {formError ? (
            <p role="alert" className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">{formError}</p>
          ) : null}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>Batal</Button>
            <Button type="submit" disabled={createMut.isPending || updateMut.isPending}>
              {createMut.isPending || updateMut.isPending ? "Menyimpan…" : "Simpan"}
            </Button>
          </div>
        </form>
      </MegaDialog>

      <ConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={(o) => {
          if (!o) setDeleteTarget(null);
        }}
        title="Hapus aturan alert?"
        description={`Aturan "${deleteTarget?.name ?? ""}" beserta konfigurasinya akan dihapus permanen.`}
        confirmLabel="Ya, hapus"
        busy={deleteMut.isPending}
        onConfirm={async () => {
          if (deleteTarget) await deleteMut.mutateAsync(deleteTarget.id);
          setDeleteTarget(null);
        }}
      />
    </div>
  );
}
