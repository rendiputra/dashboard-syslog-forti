import { useState, type FormEvent } from "react";
import { useMutation } from "@tanstack/react-query";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { useHaGroups, useMergedDevices, useSites } from "@/lib/api/moduleQueries";
import { api } from "@/lib/api/client";
import type { DeviceMetadata } from "@/lib/api/types";
import type { MergedDeviceRow } from "@/lib/api/moduleTypes";
import { englishErrorHint } from "@/lib/error-message";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useToast } from "@/components/ui/toast";
import { ChartCard } from "@/components/primitives/ChartCard";
import { DataTable, type DataTableColumn } from "@/components/primitives/DataTable";
import { MonoText } from "@/components/primitives/MonoText";
import { StatusBadge } from "@/components/primitives/StatusBadge";
import { ConfirmDialog } from "@/components/crud/ConfirmDialog";
import { MegaDialog } from "@/components/crud/MegaDialog";
import { useInvalidateMetadata } from "./metadata-utils";

const NONE = "__none__";

interface DeleteTarget {
  devid: string;
  vd: string;
}

export function MetadataDevicesTab() {
  const sites = useSites();
  const haGroups = useHaGroups();
  const devices = useMergedDevices();
  const invalidate = useInvalidateMetadata([["metadata-devices"], ["executive-overview"]]);
  const { toast } = useToast();

  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<MergedDeviceRow | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget | null>(null);
  const [devid, setDevid] = useState("");
  const [vd, setVd] = useState("root");
  const [siteId, setSiteId] = useState("");
  const [haId, setHaId] = useState(NONE);
  const [label, setLabel] = useState("");
  const [error, setError] = useState<string | null>(null);

  const upsertMut = useMutation({
    mutationFn: (body: DeviceMetadata) => api.put<DeviceMetadata>("/metadata/devices", body),
    onSuccess: invalidate,
  });
  const deleteMut = useMutation({
    mutationFn: (target: DeleteTarget) =>
      api.delete<void>(
        `/metadata/devices?devid=${encodeURIComponent(target.devid)}&vd=${encodeURIComponent(target.vd)}`,
      ),
    onSuccess: invalidate,
  });

  const siteName = (id: number) => (sites.data ?? []).find((site) => site.id === id)?.name ?? `#${id}`;

  function openCreate() {
    setEditing(null);
    setDevid("");
    setVd("root");
    setSiteId("");
    setHaId(NONE);
    setLabel("");
    setError(null);
    setOpen(true);
  }

  function openEdit(row: MergedDeviceRow) {
    setEditing(row);
    setDevid(row.devid);
    setVd(row.vd);
    setSiteId(String(row.site_id));
    setHaId(row.ha_group_id ? String(row.ha_group_id) : NONE);
    setLabel(row.executive_label ?? "");
    setError(null);
    setOpen(true);
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!devid.trim() || !vd.trim() || !siteId) {
      setError("DevID, VDOM, and site are required.");
      return;
    }
    setError(null);
    const body: DeviceMetadata = {
      devid: devid.trim(),
      vd: vd.trim(),
      site_id: Number(siteId),
      ...(haId !== NONE ? { ha_group_id: Number(haId) } : {}),
      ...(label.trim() ? { executive_label: label.trim() } : {}),
    };
    try {
      await upsertMut.mutateAsync(body);
      toast({
        variant: "success",
        title: editing ? "Device mapping updated" : "Device mapping created",
        description: `${body.devid}/${body.vd}`,
      });
      setOpen(false);
      setEditing(null);
    } catch (err) {
      const message = englishErrorHint(err, "Couldn't save the device mapping. Try again.");
      setError(message);
      toast({ variant: "danger", title: "Couldn't save device mapping", description: message });
    }
  }

  async function onConfirmDelete() {
    if (!deleteTarget) return;
    try {
      await deleteMut.mutateAsync(deleteTarget);
      toast({
        variant: "success",
        title: "Device mapping deleted",
        description: `${deleteTarget.devid}/${deleteTarget.vd}`,
      });
      setDeleteTarget(null);
    } catch (err) {
      const message = englishErrorHint(err, "Couldn't delete the device mapping. Try again.");
      toast({ variant: "danger", title: "Couldn't delete device mapping", description: message });
      throw new Error(message);
    }
  }

  const columns: DataTableColumn<MergedDeviceRow>[] = [
    {
      key: "device",
      header: "Device / label",
      sortValue: (row) => row.executive_label || row.devid,
      cell: (row) => (
        <div className="min-w-36">
          <span className="font-medium text-foreground">{row.executive_label || row.devid}</span>
          <span className="mt-0.5 flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
            <MonoText value={row.devid} label="device" copyable />
            <span>· VDOM {row.vd}</span>
          </span>
        </div>
      ),
    },
    {
      key: "site",
      header: "Site",
      sortValue: (row) => siteName(row.site_id),
      cell: (row) => <span className="text-foreground">{siteName(row.site_id)}</span>,
    },
    {
      key: "active",
      header: "ClickHouse status",
      sortValue: (row) => (row.active_in_clickhouse ? 1 : 0),
      cell: (row) => (
        <StatusBadge
          status={row.active_in_clickhouse ? "ok" : "neutral"}
          label={row.active_in_clickhouse ? "Active in ClickHouse" : "Not detected"}
        />
      ),
    },
    {
      key: "actions",
      header: "Actions",
      cell: (row) => (
        <div className="flex flex-wrap justify-end gap-1">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => openEdit(row)}
            aria-label={`Edit device mapping ${row.devid}/${row.vd}`}
          >
            <Pencil className="h-4 w-4" aria-hidden="true" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => setDeleteTarget({ devid: row.devid, vd: row.vd })}
            aria-label={`Delete device mapping ${row.devid}/${row.vd}`}
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>
      ),
    },
  ];

  return (
    <section aria-label="Devices metadata">
      <ChartCard
        title="Devices"
        description="Device metadata merged with ClickHouse activity status. Press status reflects the latest dim_devices observation."
        action={
          <Button type="button" onClick={openCreate}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            Create device mapping
          </Button>
        }
      >
        <DataTable
          columns={columns}
          rows={devices.data ?? []}
          rowKey={(row) => `${row.devid}/${row.vd}`}
          caption="Device mappings with site and ClickHouse activity status"
          ariaLabel="Devices"
          isLoading={devices.isPending}
          isError={devices.isError}
          error={devices.error}
          onRetry={() => void devices.refetch()}
          emptyDescription="No device mappings exist yet. Map a device and VDOM to a site."
          emptyActionLabel="Create device mapping"
          onEmptyAction={openCreate}
        />
      </ChartCard>

      <MegaDialog
        open={open}
        onOpenChange={(nextOpen) => {
          setOpen(nextOpen);
          if (!nextOpen) setEditing(null);
        }}
        title={editing ? "Edit device mapping" : "Create device mapping"}
        description="Upserts by device ID and VDOM. The executive label is shown on business dashboards."
      >
        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="dev-devid">DevID</Label>
              <Input
                id="dev-devid"
                name="devid"
                value={devid}
                onChange={(event) => setDevid(event.target.value)}
                placeholder="e.g. FGT-01"
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? "dev-form-error" : undefined}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="dev-vd">VDOM</Label>
              <Input
                id="dev-vd"
                name="vd"
                value={vd}
                onChange={(event) => setVd(event.target.value)}
                placeholder="root"
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? "dev-form-error" : undefined}
              />
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="dev-site">Site</Label>
              <Select value={siteId} onValueChange={setSiteId}>
                <SelectTrigger id="dev-site" aria-label="Site">
                  <SelectValue placeholder="Select a site" />
                </SelectTrigger>
                <SelectContent>
                  {(sites.data ?? []).map((site) => (
                    <SelectItem key={site.id} value={String(site.id)}>
                      {site.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="dev-ha">HA group (optional)</Label>
              <Select value={haId} onValueChange={setHaId}>
                <SelectTrigger id="dev-ha" aria-label="HA group">
                  <SelectValue placeholder="No HA group" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE}>No HA group</SelectItem>
                  {(haGroups.data ?? []).map((group) => (
                    <SelectItem key={group.id} value={String(group.id)}>
                      {group.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="dev-label">Executive label</Label>
            <Input
              id="dev-label"
              name="executive_label"
              value={label}
              onChange={(event) => setLabel(event.target.value)}
              placeholder="e.g. Jakarta HQ"
            />
          </div>
          {error ? (
            <p
              id="dev-form-error"
              role="alert"
              className="rounded-md border border-danger-border bg-danger-bg px-3 py-2 text-sm text-danger-fg"
            >
              {error}
            </p>
          ) : null}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" isLoading={upsertMut.isPending}>
              Save changes
            </Button>
          </div>
        </form>
      </MegaDialog>

      <ConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) setDeleteTarget(null);
        }}
        title="Delete device mapping?"
        description={`Delete the mapping for ${deleteTarget?.devid ?? ""}/${deleteTarget?.vd ?? ""}?`}
        confirmLabel="Delete device mapping"
        busy={deleteMut.isPending}
        onConfirm={onConfirmDelete}
      />
    </section>
  );
}
