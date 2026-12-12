import { useState, type FormEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { useAuth } from "@/providers/AuthProvider";
import { useUsers } from "@/lib/api/moduleQueries";
import { api, ApiError } from "@/lib/api/client";
import type { AppUser } from "@/lib/api/moduleTypes";
import type { Role } from "@/lib/api/types";
import { formatDateTime } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ChartCard } from "@/components/primitives/ChartCard";
import { DataTableShell } from "@/components/primitives/DataTableShell";
import { ConfirmDialog } from "@/components/crud/ConfirmDialog";
import { MegaDialog } from "@/components/crud/MegaDialog";

const ROLES: Role[] = ["admin", "network_engineer", "executive"];

export function validateUserForm(v: { username: string; password: string; requirePassword: boolean }): string | null {
  if (!v.username.trim()) return "Nama pengguna wajib diisi.";
  if (v.requirePassword && !v.password) return "Kata sandi wajib diisi untuk pengguna baru.";
  if (v.password && v.password.length < 8) return "Kata sandi minimal 8 karakter.";
  return null;
}

export function UsersPage() {
  const { user: currentUser } = useAuth();
  const isAdmin = currentUser?.role === "admin";
  const qc = useQueryClient();
  const users = useUsers(isAdmin);
  const invalidate = () => qc.invalidateQueries({ queryKey: ["admin-users"] });

  const createMut = useMutation({
    mutationFn: (b: { username: string; password: string; role: Role; display_name: string; is_active: boolean }) =>
      api.post<AppUser>("/admin/users", b),
    onSuccess: invalidate,
  });
  const updateMut = useMutation({
    mutationFn: (a: { id: number; b: { username: string; role: Role; display_name: string; is_active: boolean; password?: string } }) =>
      api.put<AppUser>(`/admin/users/${a.id}`, a.b),
    onSuccess: invalidate,
  });
  const deleteMut = useMutation({
    mutationFn: (id: number) => api.delete<void>(`/admin/users/${id}`),
    onSuccess: invalidate,
  });

  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<AppUser | null>(null);
  const [del, setDel] = useState<AppUser | null>(null);
  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [role, setRole] = useState<Role>("executive");
  const [active, setActive] = useState(true);
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);

  function openCreate() {
    setEditing(null);
    setUsername(""); setDisplayName(""); setRole("executive"); setActive(true); setPassword(""); setError(null); setOpen(true);
  }
  function openEdit(u: AppUser) {
    setEditing(u);
    setUsername(u.username); setDisplayName(u.display_name ?? ""); setRole(u.role); setActive(u.is_active); setPassword(""); setError(null); setOpen(true);
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const verr = validateUserForm({ username, password, requirePassword: !editing });
    if (verr) { setError(verr); return; }
    setError(null);
    try {
      if (editing) {
        await updateMut.mutateAsync({
          id: editing.id,
          b: {
            username: username.trim(), role, display_name: displayName.trim(), is_active: active,
            ...(password ? { password } : {}),
          },
        });
      } else {
        await createMut.mutateAsync({ username: username.trim(), password, role, display_name: displayName.trim(), is_active: active });
      }
      setOpen(false);
      setEditing(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.hint : "Simpan pengguna gagal.");
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-balance">Manajemen Pengguna</h1>
        <p className="mt-1 max-w-3xl text-sm text-muted-foreground text-pretty">
          Kelola pengguna dan peran. Kata sandi/hash tidak pernah ditampilkan; bidang kata sandi kosong saat mengubah berarti tidak mengganti sandi.
        </p>
      </div>

      <ChartCard
        title="Pengguna Terdaftar"
        isLoading={users.isPending}
        isError={users.isError}
        errorMessage={users.error instanceof ApiError ? users.error.hint : users.isError ? "Gagal memuat pengguna." : undefined}
        isEmpty={!users.isPending && (users.data?.length ?? 0) === 0}
        emptyMessage="Belum ada pengguna selain bootstrap."
        onRetry={() => void users.refetch()}
        action={isAdmin ? <Button type="button" size="sm" onClick={openCreate}><Plus className="h-4 w-4" aria-hidden="true" /> Pengguna baru</Button> : undefined}
      >
        <DataTableShell isEmpty={(users.data?.length ?? 0) === 0}>
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left text-muted-foreground">
                <th scope="col" className="px-3 py-2 font-medium">Pengguna</th>
                <th scope="col" className="px-3 py-2 font-medium">Peran</th>
                <th scope="col" className="px-3 py-2 font-medium">Status</th>
                <th scope="col" className="px-3 py-2 font-medium">Dibuat</th>
                {isAdmin ? <th scope="col" className="px-3 py-2 font-medium"><span className="sr-only">Aksi</span></th> : null}
              </tr>
            </thead>
            <tbody>
              {(users.data ?? []).map((u) => (
                <tr key={u.id} className="border-b last:border-0">
                  <td className="px-3 py-2">
                    <span className="font-medium">{u.username}</span>
                    {u.display_name ? <span className="block text-xs text-muted-foreground">{u.display_name}</span> : null}
                  </td>
                  <td className="px-3 py-2"><Badge variant="secondary">{u.role}</Badge></td>
                  <td className="px-3 py-2"><Badge variant={u.is_active ? "default" : "outline"}>{u.is_active ? "Aktif" : "Nonaktif"}</Badge></td>
                  <td className="px-3 py-2 text-xs tabular-nums">{formatDateTime(u.created_at)}</td>
                  {isAdmin ? (
                    <td className="px-3 py-2">
                      <div className="flex gap-1">
                        <Button type="button" variant="ghost" size="icon" className="h-8 w-8" onClick={() => openEdit(u)} aria-label={`Ubah pengguna ${u.username}`}>
                          <Pencil className="h-4 w-4" aria-hidden="true" />
                        </Button>
                        <Button type="button" variant="ghost" size="icon" className="h-8 w-8 text-destructive" onClick={() => setDel(u)} aria-label={`Hapus pengguna ${u.username}`}>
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

      <MegaDialog open={open} onOpenChange={(o) => { setOpen(o); if (!o) setEditing(null); }} title={editing ? "Ubah pengguna" : "Buat pengguna baru"} description="Kata sandi hanya ditulis sekali dan tidak pernah ditampilkan kembali.">
        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="user-username">Nama pengguna</Label>
              <Input id="user-username" name="username" autoComplete="off" autoCapitalize="off" spellCheck={false} value={username} onChange={(e) => setUsername(e.target.value)} placeholder="mis. budi…" required />
            </div>
            <div className="space-y-1">
              <Label htmlFor="user-display">Nama tampilan</Label>
              <Input id="user-display" name="display_name" value={displayName} onChange={(e) => setDisplayName(e.target.value)} placeholder="Nama lengkap (opsional)…" />
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="user-role">Peran</Label>
              <select
                id="user-role"
                aria-label="Peran pengguna"
                className="h-9 w-full rounded-md border border-input bg-transparent px-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                value={role}
                onChange={(e) => setRole(e.target.value as Role)}
              >
                {ROLES.map((r) => <option key={r} value={r}>{r}</option>)}
              </select>
            </div>
            <div className="flex items-end gap-2 pb-1">
              <Checkbox id="user-active" checked={active} onCheckedChange={(v) => setActive(v === true)} aria-label="Pengguna aktif" />
              <Label htmlFor="user-active" className="cursor-pointer">Aktif</Label>
            </div>
          </div>
          <div className="space-y-1">
            <Label htmlFor="user-password">{editing ? "Kata sandi baru (kosongkan bila tetap)" : "Kata sandi"}</Label>
            <Input id="user-password" name="password" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder={editing ? "Kosongkan bila tidak diganti…" : "Minimal 8 karakter…"} />
          </div>
          {error ? <p role="alert" className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p> : null}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>Batal</Button>
            <Button type="submit" disabled={createMut.isPending || updateMut.isPending}>Simpan</Button>
          </div>
        </form>
      </MegaDialog>

      <ConfirmDialog
        open={del !== null}
        onOpenChange={(o) => { if (!o) setDel(null); }}
        title="Hapus pengguna?"
        description={`Pengguna "${del?.username ?? ""}" akan dihapus permanen dan tidak dapat login lagi.`}
        confirmLabel="Ya, hapus"
        busy={deleteMut.isPending}
        onConfirm={async () => { if (del) await deleteMut.mutateAsync(del.id); setDel(null); }}
      />
    </div>
  );
}
