import { useState, type FormEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { useHaGroups, useInterfaces, useMergedDevices, useSites } from "@/lib/api/moduleQueries";
import { api, ApiError } from "@/lib/api/client";
import type { DeviceMetadata, HAGroup, InterfaceCapacity, Site } from "@/lib/api/types";
import { formatNumber } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ChartCard } from "@/components/primitives/ChartCard";
import { DataTableShell } from "@/components/primitives/DataTableShell";
import { ConfirmDialog } from "@/components/crud/ConfirmDialog";
import { MegaDialog } from "@/components/crud/MegaDialog";

function errMsg(error: unknown): string {
  return error instanceof ApiError ? error.hint : "Gagal memuat data. Coba lagi beberapa saat.";
}

type Tab = "sites" | "ha" | "devices" | "interfaces";

export function validateSiteInput(v: { code: string; name: string; timezone: string }): string | null {
  if (!v.code.trim()) return "Kode site wajib diisi.";
  if (!v.name.trim()) return "Nama site wajib diisi.";
  if (!v.timezone.trim()) return "Timezone wajib diisi.";
  return null;
}

export function validateInterfaceInput(v: { devid: string; vd: string; interface_name: string; capacity_mbps: number }): string | null {
  if (!v.devid.trim()) return "DevID wajib diisi.";
  if (!v.vd.trim()) return "VDOM wajib diisi.";
  if (!v.interface_name.trim()) return "Nama antarmuka wajib diisi.";
  if (!Number.isFinite(v.capacity_mbps) || v.capacity_mbps <= 0) return "Kapasitas harus lebih besar dari 0.";
  return null;
}

export function MetadataPage() {
  const [tab, setTab] = useState<Tab>("sites");
  const tabs: { id: Tab; label: string }[] = [
    { id: "sites", label: "Sites" },
    { id: "ha", label: "HA Groups" },
    { id: "devices", label: "Devices" },
    { id: "interfaces", label: "Interface / WAN" },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-balance">Metadata Jaringan</h1>
        <p className="mt-1 max-w-3xl text-sm text-muted-foreground text-pretty">
          Kelola site, HA group, pemetaan perangkat, dan kapasitas interface. Perubahan langsung memengaruhi label eksekutif dan utilisasi WAN.
        </p>
      </div>

      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Kategori metadata">
        {tabs.map((t) => (
          <Button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            variant={tab === t.id ? "default" : "outline"}
            size="sm"
            onClick={() => setTab(t.id)}
          >
            {t.label}
          </Button>
        ))}
      </div>

      {tab === "sites" ? <SitesTab /> : tab === "ha" ? <HaTab /> : tab === "devices" ? <DevicesTab /> : <InterfacesTab />}
    </div>
  );
}

function useInvalidate(keys: string[][]) {
  const qc = useQueryClient();
  return async () => {
    for (const k of keys) await qc.invalidateQueries({ queryKey: k });
  };
}

function SitesTab() {
  const qc = useQueryClient();
  const invalidate = useInvalidate([["metadata-sites"], ["metadata-ha-groups"], ["metadata-devices"]]);
  const sites = useSites();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Site | null>(null);
  const [del, setDel] = useState<Site | null>(null);
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [timezone, setTimezone] = useState("Asia/Jakarta");
  const [active, setActive] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const createMut = useMutation({ mutationFn: (b: Partial<Site>) => api.post<Site>("/metadata/sites", b), onSuccess: invalidate });
  const updateMut = useMutation({ mutationFn: (a: { id: number; b: Partial<Site> }) => api.put<Site>(`/metadata/sites/${a.id}`, a.b), onSuccess: invalidate });
  const deleteMut = useMutation({ mutationFn: (id: number) => api.delete<void>(`/metadata/sites/${id}`), onSuccess: invalidate });

  function openCreate() {
    setEditing(null); setCode(""); setName(""); setTimezone("Asia/Jakarta"); setActive(true); setError(null); setOpen(true);
  }
  function openEdit(s: Site) {
    setEditing(s); setCode(s.code); setName(s.name); setTimezone(s.timezone); setActive(s.is_active); setError(null); setOpen(true);
  }
  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const v = validateSiteInput({ code, name, timezone });
    if (v) { setError(v); return; }
    setError(null);
    const body: Partial<Site> = { code: code.trim(), name: name.trim(), timezone: timezone.trim(), is_active: active };
    try {
      if (editing) await updateMut.mutateAsync({ id: editing.id, b: body });
      else await createMut.mutateAsync(body);
      setOpen(false); setEditing(null);
    } catch (err) { setError(err instanceof ApiError ? err.hint : "Simpan site gagal."); }
  }

  return (
    <ChartCard
      title="Sites"
      description="Kode harus unik (backend mengembalikan conflict bila duplikat)."
      isLoading={sites.isPending}
      isError={sites.isError}
      errorMessage={sites.error ? errMsg(sites.error) : undefined}
      isEmpty={!sites.isPending && (sites.data?.length ?? 0) === 0}
      emptyMessage="Belum ada site. Tambahkan site pertama."
      onRetry={() => void sites.refetch()}
      action={<Button type="button" size="sm" onClick={openCreate}><Plus className="h-4 w-4" aria-hidden="true" /> Site baru</Button>}
    >
      <DataTableShell isEmpty={(sites.data?.length ?? 0) === 0}>
        <table className="w-full text-sm">
          <thead><tr className="border-b text-left text-muted-foreground"><th scope="col" className="px-3 py-2 font-medium">Kode / Nama</th><th scope="col" className="px-3 py-2 font-medium">Timezone</th><th scope="col" className="px-3 py-2 font-medium">Status</th><th scope="col" className="px-3 py-2 font-medium"><span className="sr-only">Aksi</span></th></tr></thead>
          <tbody>
            {(sites.data ?? []).map((s) => (
              <tr key={s.id} className="border-b last:border-0">
                <td className="px-3 py-2"><span className="font-medium">{s.name}</span><span className="block text-xs text-muted-foreground">{s.code}</span></td>
                <td className="px-3 py-2">{s.timezone}</td>
                <td className="px-3 py-2"><Badge variant={s.is_active ? "secondary" : "outline"}>{s.is_active ? "Aktif" : "Nonaktif"}</Badge></td>
                <td className="px-3 py-2"><div className="flex gap-1">
                  <Button type="button" variant="ghost" size="icon" className="h-8 w-8" onClick={() => openEdit(s)} aria-label={`Ubah site ${s.name}`}><Pencil className="h-4 w-4" aria-hidden="true" /></Button>
                  <Button type="button" variant="ghost" size="icon" className="h-8 w-8 text-destructive" onClick={() => setDel(s)} aria-label={`Hapus site ${s.name}`}><Trash2 className="h-4 w-4" aria-hidden="true" /></Button>
                </div></td>
              </tr>
            ))}
          </tbody>
        </table>
      </DataTableShell>
      <MegaDialog open={open} onOpenChange={(o) => { setOpen(o); if (!o) setEditing(null); }} title={editing ? "Ubah site" : "Buat site baru"} description="Kode dan nama wajib; timezone mengikuti format IANA.">
        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1"><Label htmlFor="site-code">Kode</Label><Input id="site-code" name="code" value={code} onChange={(e) => setCode(e.target.value)} placeholder="mis. JKT-01…" /></div>
            <div className="space-y-1"><Label htmlFor="site-name">Nama</Label><Input id="site-name" name="name" value={name} onChange={(e) => setName(e.target.value)} placeholder="mis. Jakarta HQ…" /></div>
          </div>
          <div className="space-y-1"><Label htmlFor="site-tz">Timezone</Label><Input id="site-tz" name="timezone" value={timezone} onChange={(e) => setTimezone(e.target.value)} placeholder="Asia/Jakarta…" /></div>
          <div className="flex items-center gap-2"><Checkbox id="site-active" checked={active} onCheckedChange={(v) => setActive(v === true)} aria-label="Site aktif" /><Label htmlFor="site-active" className="cursor-pointer">Aktif</Label></div>
          {error ? <p role="alert" className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p> : null}
          <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={() => setOpen(false)}>Batal</Button><Button type="submit" disabled={createMut.isPending || updateMut.isPending}>Simpan</Button></div>
        </form>
      </MegaDialog>
      <ConfirmDialog open={del !== null} onOpenChange={(o) => { if (!o) setDel(null); }} title="Hapus site?" description={`Site "${del?.name ?? ""}" akan dihapus. Pemetaan perangkat yang menunjuk ke site ini dapat gagal di masa mendatang.`} confirmLabel="Ya, hapus" busy={deleteMut.isPending} onConfirm={async () => { if (del) await deleteMut.mutateAsync(del.id); setDel(null); }} />
      <span className="sr-only">{qc ? "" : ""}</span>
    </ChartCard>
  );
}

function HaTab() {
  const invalidate = useInvalidate([["metadata-ha-groups"]]);
  const sites = useSites();
  const groups = useHaGroups();
  const [open, setOpen] = useState(false);
  const [del, setDel] = useState<HAGroup | null>(null);
  const [siteId, setSiteId] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const createMut = useMutation({ mutationFn: (b: { site_id: number; name: string }) => api.post<HAGroup>("/metadata/ha-groups", b), onSuccess: invalidate });
  const deleteMut = useMutation({ mutationFn: (id: number) => api.delete<void>(`/metadata/ha-groups/${id}`), onSuccess: invalidate });
  const siteName = (id: number) => (sites.data ?? []).find((s) => s.id === id)?.name ?? `#${id}`;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const sid = Number(siteId);
    if (!sid || !name.trim()) { setError("Site dan nama HA group wajib diisi."); return; }
    setError(null);
    try { await createMut.mutateAsync({ site_id: sid, name: name.trim() }); setOpen(false); setName(""); setSiteId(""); }
    catch (err) { setError(err instanceof ApiError ? err.hint : "Simpan HA group gagal."); }
  }

  return (
    <ChartCard title="HA Groups" isLoading={groups.isPending} isError={groups.isError} errorMessage={groups.error ? errMsg(groups.error) : undefined} isEmpty={!groups.isPending && (groups.data?.length ?? 0) === 0} emptyMessage="Belum ada HA group." onRetry={() => void groups.refetch()}
      action={<Button type="button" size="sm" onClick={() => setOpen(true)}><Plus className="h-4 w-4" aria-hidden="true" /> HA group baru</Button>}>
      <DataTableShell isEmpty={(groups.data?.length ?? 0) === 0}>
        <table className="w-full text-sm">
          <thead><tr className="border-b text-left text-muted-foreground"><th scope="col" className="px-3 py-2 font-medium">Nama</th><th scope="col" className="px-3 py-2 font-medium">Site</th><th scope="col" className="px-3 py-2 font-medium"><span className="sr-only">Aksi</span></th></tr></thead>
          <tbody>
            {(groups.data ?? []).map((g) => (
              <tr key={g.id} className="border-b last:border-0">
                <td className="px-3 py-2 font-medium">{g.name}</td>
                <td className="px-3 py-2">{siteName(g.site_id)}</td>
                <td className="px-3 py-2"><Button type="button" variant="ghost" size="icon" className="h-8 w-8 text-destructive" onClick={() => setDel(g)} aria-label={`Hapus HA group ${g.name}`}><Trash2 className="h-4 w-4" aria-hidden="true" /></Button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </DataTableShell>
      <MegaDialog open={open} onOpenChange={setOpen} title="Buat HA group baru" description="Pilih site pemilik lalu isi nama grup.">
        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          <div className="space-y-1">
            <Label htmlFor="ha-site">Site</Label>
            <select id="ha-site" aria-label="Site pemilik HA group" className="h-9 w-full rounded-md border border-input bg-transparent px-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" value={siteId} onChange={(e) => setSiteId(e.target.value)} required>
              <option value="">Pilih site…</option>
              {(sites.data ?? []).map((s) => <option key={s.id} value={s.id}>{s.name} ({s.code})</option>)}
            </select>
          </div>
          <div className="space-y-1"><Label htmlFor="ha-name">Nama HA group</Label><Input id="ha-name" name="name" value={name} onChange={(e) => setName(e.target.value)} placeholder="mis. HA-Primary…" /></div>
          {error ? <p role="alert" className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p> : null}
          <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={() => setOpen(false)}>Batal</Button><Button type="submit" disabled={createMut.isPending}>Simpan</Button></div>
        </form>
      </MegaDialog>
      <ConfirmDialog open={del !== null} onOpenChange={(o) => { if (!o) setDel(null); }} title="Hapus HA group?" description={`Grup "${del?.name ?? ""}" akan dihapus.`} confirmLabel="Ya, hapus" busy={deleteMut.isPending} onConfirm={async () => { if (del) await deleteMut.mutateAsync(del.id); setDel(null); }} />
    </ChartCard>
  );
}

function DevicesTab() {
  const invalidate = useInvalidate([["metadata-devices"]]);
  const sites = useSites();
  const groups = useHaGroups();
  const devices = useMergedDevices();
  const [open, setOpen] = useState(false);
  const [del, setDel] = useState<{ devid: string; vd: string } | null>(null);
  const [devid, setDevid] = useState("");
  const [vd, setVd] = useState("root");
  const [siteId, setSiteId] = useState("");
  const [haId, setHaId] = useState("");
  const [label, setLabel] = useState("");
  const [error, setError] = useState<string | null>(null);
  const upsertMut = useMutation({ mutationFn: (b: DeviceMetadata) => api.put<DeviceMetadata>("/metadata/devices", b), onSuccess: invalidate });
  const deleteMut = useMutation({ mutationFn: (a: { devid: string; vd: string }) => api.delete<void>(`/metadata/devices?devid=${encodeURIComponent(a.devid)}&vd=${encodeURIComponent(a.vd)}`), onSuccess: invalidate });
  const siteName = (id: number) => (sites.data ?? []).find((s) => s.id === id)?.name ?? `#${id}`;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!devid.trim() || !vd.trim() || !siteId) { setError("DevID, VDOM, dan site wajib diisi."); return; }
    setError(null);
    const body: DeviceMetadata = {
      devid: devid.trim(), vd: vd.trim(), site_id: Number(siteId),
      ...(haId ? { ha_group_id: Number(haId) } : {}),
      ...(label.trim() ? { executive_label: label.trim() } : {}),
    };
    try { await upsertMut.mutateAsync(body); setOpen(false); }
    catch (err) { setError(err instanceof ApiError ? err.hint : "Simpan pemetaan perangkat gagal."); }
  }

  return (
    <ChartCard title="Devices Metadata" description="Status aktif berasal dari dim_devices ClickHouse (argMax), bukan PG semata." isLoading={devices.isPending} isError={devices.isError} errorMessage={devices.error ? errMsg(devices.error) : undefined} isEmpty={!devices.isPending && (devices.data?.length ?? 0) === 0} emptyMessage="Belum ada pemetaan perangkat. Tambahkan mapping devid/VDOM ke site." onRetry={() => void devices.refetch()}
      action={<Button type="button" size="sm" onClick={() => { setError(null); setOpen(true); }}><Plus className="h-4 w-4" aria-hidden="true" /> Petakan perangkat</Button>}>
      <DataTableShell isEmpty={(devices.data?.length ?? 0) === 0}>
        <table className="w-full text-sm">
          <thead><tr className="border-b text-left text-muted-foreground"><th scope="col" className="px-3 py-2 font-medium">Perangkat / Label</th><th scope="col" className="px-3 py-2 font-medium">Site</th><th scope="col" className="px-3 py-2 font-medium">Aktif di ClickHouse</th><th scope="col" className="px-3 py-2 font-medium"><span className="sr-only">Aksi</span></th></tr></thead>
          <tbody>
            {(devices.data ?? []).map((d) => (
              <tr key={`${d.devid}/${d.vd}`} className="border-b last:border-0">
                <td className="px-3 py-2"><span className="font-medium">{d.executive_label || d.devid}</span><span className="block text-xs text-muted-foreground">{d.devid} · VDOM {d.vd}</span></td>
                <td className="px-3 py-2">{siteName(d.site_id)}</td>
                <td className="px-3 py-2"><Badge variant={d.active_in_clickhouse ? "secondary" : "outline"}>{d.active_in_clickhouse ? "Aktif" : "Tidak terdeteksi"}</Badge></td>
                <td className="px-3 py-2"><Button type="button" variant="ghost" size="icon" className="h-8 w-8 text-destructive" onClick={() => setDel({ devid: d.devid, vd: d.vd })} aria-label={`Hapus pemetaan ${d.devid}/${d.vd}`}><Trash2 className="h-4 w-4" aria-hidden="true" /></Button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </DataTableShell>
      <MegaDialog open={open} onOpenChange={setOpen} title="Petakan perangkat" description="Upsert berdasarkan (devid, vd).">
        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1"><Label htmlFor="dev-devid">DevID</Label><Input id="dev-devid" name="devid" value={devid} onChange={(e) => setDevid(e.target.value)} placeholder="mis. FG200F…" /></div>
            <div className="space-y-1"><Label htmlFor="dev-vd">VDOM</Label><Input id="dev-vd" name="vd" value={vd} onChange={(e) => setVd(e.target.value)} placeholder="root…" /></div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1"><Label htmlFor="dev-site">Site</Label>
              <select id="dev-site" aria-label="Site perangkat" className="h-9 w-full rounded-md border border-input bg-transparent px-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" value={siteId} onChange={(e) => setSiteId(e.target.value)} required>
                <option value="">Pilih site…</option>{(sites.data ?? []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select></div>
            <div className="space-y-1"><Label htmlFor="dev-ha">HA group (opsional)</Label>
              <select id="dev-ha" aria-label="HA group perangkat" className="h-9 w-full rounded-md border border-input bg-transparent px-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" value={haId} onChange={(e) => setHaId(e.target.value)}>
                <option value="">—</option>{(groups.data ?? []).map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
              </select></div>
          </div>
          <div className="space-y-1"><Label htmlFor="dev-label">Label eksekutif</Label><Input id="dev-label" name="executive_label" value={label} onChange={(e) => setLabel(e.target.value)} placeholder="mis. Kantor Pusat Jakarta…" /></div>
          {error ? <p role="alert" className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p> : null}
          <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={() => setOpen(false)}>Batal</Button><Button type="submit" disabled={upsertMut.isPending}>Simpan</Button></div>
        </form>
      </MegaDialog>
      <ConfirmDialog open={del !== null} onOpenChange={(o) => { if (!o) setDel(null); }} title="Hapus pemetaan perangkat?" description={`Pemetaan ${del?.devid ?? ""}/${del?.vd ?? ""} akan dihapus.`} confirmLabel="Ya, hapus" busy={deleteMut.isPending} onConfirm={async () => { if (del) await deleteMut.mutateAsync(del); setDel(null); }} />
    </ChartCard>
  );
}

function InterfacesTab() {
  const invalidate = useInvalidate([["metadata-interfaces"]]);
  const ifaces = useInterfaces(false);
  const [open, setOpen] = useState(false);
  const [del, setDel] = useState<InterfaceCapacity | null>(null);
  const [devid, setDevid] = useState("");
  const [vd, setVd] = useState("root");
  const [iface, setIface] = useState("");
  const [vwlname, setVwlname] = useState("");
  const [capacity, setCapacity] = useState("");
  const [displayLabel, setDisplayLabel] = useState("");
  const [isWan, setIsWan] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const upsertMut = useMutation({ mutationFn: (b: InterfaceCapacity) => api.put<InterfaceCapacity>("/metadata/interfaces", b), onSuccess: invalidate });
  const deleteMut = useMutation({ mutationFn: (c: InterfaceCapacity) => api.delete<void>(`/metadata/interfaces?devid=${encodeURIComponent(c.devid)}&vd=${encodeURIComponent(c.vd)}&interface_name=${encodeURIComponent(c.interface_name)}`), onSuccess: invalidate });

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const cap = Number(capacity);
    const v = validateInterfaceInput({ devid, vd, interface_name: iface, capacity_mbps: cap });
    if (v) { setError(v); return; }
    setError(null);
    const body: InterfaceCapacity = {
      devid: devid.trim(), vd: vd.trim(), interface_name: iface.trim(),
      ...(vwlname.trim() ? { vwlname: vwlname.trim() } : {}),
      capacity_mbps: cap,
      ...(displayLabel.trim() ? { display_label: displayLabel.trim() } : {}),
      is_wan: isWan,
    };
    try { await upsertMut.mutateAsync(body); setOpen(false); }
    catch (err) { setError(err instanceof ApiError ? err.hint : "Simpan kapasitas gagal."); }
  }

  return (
    <ChartCard title="Interface / WAN Capacities" description="Kapasitas Mbps dipakai menghitung utilisasi WAN eksekutif (hanya is_wan)." isLoading={ifaces.isPending} isError={ifaces.isError} errorMessage={ifaces.error ? errMsg(ifaces.error) : undefined} isEmpty={!ifaces.isPending && (ifaces.data?.length ?? 0) === 0} emptyMessage="Belum ada kapasitas. Tambahkan kapasitas WAN agar utilisasi dapat dihitung." onRetry={() => void ifaces.refetch()}
      action={<Button type="button" size="sm" onClick={() => { setError(null); setOpen(true); }}><Plus className="h-4 w-4" aria-hidden="true" /> Kapasitas baru</Button>}>
      <DataTableShell isEmpty={(ifaces.data?.length ?? 0) === 0}>
        <table className="w-full text-sm">
          <thead><tr className="border-b text-left text-muted-foreground"><th scope="col" className="px-3 py-2 font-medium">Antarmuka / Label</th><th scope="col" className="px-3 py-2 font-medium">SD-WAN</th><th scope="col" className="px-3 py-2 text-right font-medium">Kapasitas</th><th scope="col" className="px-3 py-2 font-medium">Jenis</th><th scope="col" className="px-3 py-2 font-medium"><span className="sr-only">Aksi</span></th></tr></thead>
          <tbody>
            {(ifaces.data ?? []).map((c, i) => (
              <tr key={`${c.devid}/${c.vd}/${c.interface_name}/${i}`} className="border-b last:border-0">
                <td className="px-3 py-2"><span className="font-medium">{c.display_label || c.interface_name}</span><span className="block text-xs text-muted-foreground">{c.devid}/{c.vd} · {c.interface_name}</span></td>
                <td className="px-3 py-2">{c.vwlname || "—"}</td>
                <td className="px-3 py-2 text-right tabular-nums">{formatNumber(c.capacity_mbps)} Mbps</td>
                <td className="px-3 py-2"><Badge variant={c.is_wan ? "default" : "outline"}>{c.is_wan ? "WAN" : "LAN"}</Badge></td>
                <td className="px-3 py-2"><Button type="button" variant="ghost" size="icon" className="h-8 w-8 text-destructive" onClick={() => setDel(c)} aria-label={`Hapus kapasitas ${c.interface_name}`}><Trash2 className="h-4 w-4" aria-hidden="true" /></Button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </DataTableShell>
      <MegaDialog open={open} onOpenChange={setOpen} title="Kapasitas antarmuka" description="Upsert berdasarkan (devid, vd, interface_name).">
        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1"><Label htmlFor="if-devid">DevID</Label><Input id="if-devid" name="devid" value={devid} onChange={(e) => setDevid(e.target.value)} placeholder="mis. FG200F…" /></div>
            <div className="space-y-1"><Label htmlFor="if-vd">VDOM</Label><Input id="if-vd" name="vd" value={vd} onChange={(e) => setVd(e.target.value)} placeholder="root…" /></div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1"><Label htmlFor="if-name">Antarmuka</Label><Input id="if-name" name="interface_name" value={iface} onChange={(e) => setIface(e.target.value)} placeholder="mis. wan1…" /></div>
            <div className="space-y-1"><Label htmlFor="if-vwl">SD-WAN vwlname (opsional)</Label><Input id="if-vwl" name="vwlname" value={vwlname} onChange={(e) => setVwlname(e.target.value)} placeholder="mis. ISP1…" /></div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1"><Label htmlFor="if-cap">Kapasitas (Mbps)</Label><Input id="if-cap" name="capacity_mbps" type="number" min="0" step="any" inputMode="decimal" value={capacity} onChange={(e) => setCapacity(e.target.value)} placeholder="1000…" /></div>
            <div className="space-y-1"><Label htmlFor="if-label">Label tampilan</Label><Input id="if-label" name="display_label" value={displayLabel} onChange={(e) => setDisplayLabel(e.target.value)} placeholder="ISP Primary 1Gbps…" /></div>
          </div>
          <div className="flex items-center gap-2"><Checkbox id="if-wan" checked={isWan} onCheckedChange={(v) => setIsWan(v === true)} aria-label="Antarmuka WAN" /><Label htmlFor="if-wan" className="cursor-pointer">Antarmuka WAN (untuk utilisasi eksekutif)</Label></div>
          {error ? <p role="alert" className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p> : null}
          <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={() => setOpen(false)}>Batal</Button><Button type="submit" disabled={upsertMut.isPending}>Simpan</Button></div>
        </form>
      </MegaDialog>
      <ConfirmDialog open={del !== null} onOpenChange={(o) => { if (!o) setDel(null); }} title="Hapus kapasitas?" description={`Kapasitas ${del?.interface_name ?? ""} pada ${del?.devid ?? ""} akan dihapus.`} confirmLabel="Ya, hapus" busy={deleteMut.isPending} onConfirm={async () => { if (del) await deleteMut.mutateAsync(del); setDel(null); }} />
    </ChartCard>
  );
}
