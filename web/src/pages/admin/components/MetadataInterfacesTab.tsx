import { useState, type FormEvent } from "react";
import { useMutation } from "@tanstack/react-query";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { useInterfaces } from "@/lib/api/moduleQueries";
import { api } from "@/lib/api/client";
import type { InterfaceCapacity } from "@/lib/api/types";
import { englishErrorHint } from "@/lib/error-message";
import { formatNumber } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/components/ui/toast";
import { ChartCard } from "@/components/primitives/ChartCard";
import { DataTable, type DataTableColumn } from "@/components/primitives/DataTable";
import { StatusBadge } from "@/components/primitives/StatusBadge";
import { ConfirmDialog } from "@/components/crud/ConfirmDialog";
import { MegaDialog } from "@/components/crud/MegaDialog";
import { useInvalidateMetadata, validateInterfaceInput } from "./metadata-utils";

export function MetadataInterfacesTab() {
  const interfaces = useInterfaces(false);
  const invalidate = useInvalidateMetadata([["metadata-interfaces"], ["executive-overview"]]);
  const { toast } = useToast();

  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<InterfaceCapacity | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<InterfaceCapacity | null>(null);
  const [devid, setDevid] = useState("");
  const [vd, setVd] = useState("root");
  const [interfaceName, setInterfaceName] = useState("");
  const [vwlname, setVwlname] = useState("");
  const [capacity, setCapacity] = useState("");
  const [displayLabel, setDisplayLabel] = useState("");
  const [isWan, setIsWan] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const upsertMut = useMutation({
    mutationFn: (body: InterfaceCapacity) =>
      api.put<InterfaceCapacity>("/metadata/interfaces", body),
    onSuccess: invalidate,
  });
  const deleteMut = useMutation({
    mutationFn: (row: InterfaceCapacity) =>
      api.delete<void>(
        `/metadata/interfaces?devid=${encodeURIComponent(row.devid)}&vd=${encodeURIComponent(row.vd)}&interface_name=${encodeURIComponent(row.interface_name)}`,
      ),
    onSuccess: invalidate,
  });

  function openCreate() {
    setEditing(null);
    setDevid("");
    setVd("root");
    setInterfaceName("");
    setVwlname("");
    setCapacity("");
    setDisplayLabel("");
    setIsWan(true);
    setError(null);
    setOpen(true);
  }

  function openEdit(row: InterfaceCapacity) {
    setEditing(row);
    setDevid(row.devid);
    setVd(row.vd);
    setInterfaceName(row.interface_name);
    setVwlname(row.vwlname ?? "");
    setCapacity(String(row.capacity_mbps));
    setDisplayLabel(row.display_label ?? "");
    setIsWan(row.is_wan);
    setError(null);
    setOpen(true);
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsedCapacity = Number(capacity);
    const validationError = validateInterfaceInput({
      devid,
      vd,
      interface_name: interfaceName,
      capacity_mbps: parsedCapacity,
    });
    if (validationError) {
      setError(validationError);
      return;
    }
    setError(null);
    const body: InterfaceCapacity = {
      devid: devid.trim(),
      vd: vd.trim(),
      interface_name: interfaceName.trim(),
      ...(vwlname.trim() ? { vwlname: vwlname.trim() } : {}),
      capacity_mbps: parsedCapacity,
      ...(displayLabel.trim() ? { display_label: displayLabel.trim() } : {}),
      is_wan: isWan,
    };
    try {
      await upsertMut.mutateAsync(body);
      toast({
        variant: "success",
        title: editing ? "Interface capacity updated" : "Interface capacity created",
        description: `${body.devid}/${body.vd}/${body.interface_name}`,
      });
      setOpen(false);
      setEditing(null);
    } catch (err) {
      const message = englishErrorHint(err, "Couldn't save the interface capacity. Try again.");
      setError(message);
      toast({ variant: "danger", title: "Couldn't save interface capacity", description: message });
    }
  }

  async function onConfirmDelete() {
    if (!deleteTarget) return;
    try {
      await deleteMut.mutateAsync(deleteTarget);
      toast({
        variant: "success",
        title: "Interface capacity deleted",
        description: `${deleteTarget.devid}/${deleteTarget.vd}/${deleteTarget.interface_name}`,
      });
      setDeleteTarget(null);
    } catch (err) {
      const message = englishErrorHint(err, "Couldn't delete the interface capacity. Try again.");
      toast({ variant: "danger", title: "Couldn't delete interface capacity", description: message });
      throw new Error(message);
    }
  }

  const columns: DataTableColumn<InterfaceCapacity>[] = [
    {
      key: "interface",
      header: "Interface / label",
      sortValue: (row) => row.display_label || row.interface_name,
      cell: (row) => (
        <div className="min-w-36">
          <span className="font-medium text-foreground">
            {row.display_label || row.interface_name}
          </span>
          <span className="block text-xs text-muted-foreground">
            {row.devid}/{row.vd} · {row.interface_name}
          </span>
        </div>
      ),
    },
    {
      key: "vwlname",
      header: "SD-WAN rule",
      sortValue: (row) => row.vwlname ?? "",
      cell: (row) => <span className="text-foreground">{row.vwlname || "—"}</span>,
    },
    {
      key: "capacity",
      header: "Capacity",
      align: "right",
      sortValue: (row) => row.capacity_mbps,
      cell: (row) => <span className="tabular-nums">{formatNumber(row.capacity_mbps)} Mbps</span>,
    },
    {
      key: "type",
      header: "Type",
      sortValue: (row) => (row.is_wan ? 1 : 0),
      cell: (row) => (
        <StatusBadge status={row.is_wan ? "info" : "neutral"} label={row.is_wan ? "WAN" : "LAN"} />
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
            aria-label={`Edit capacity ${row.interface_name}`}
          >
            <Pencil className="h-4 w-4" aria-hidden="true" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => setDeleteTarget(row)}
            aria-label={`Delete capacity ${row.interface_name}`}
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>
      ),
    },
  ];

  return (
    <section aria-label="Interface capacity metadata">
      <ChartCard
        title="Interfaces / WAN capacities"
        description="Provisioned Mbps capacity is used to calculate executive WAN utilization. The capacity unit is Mbps."
        action={
          <Button type="button" onClick={openCreate}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            Create capacity
          </Button>
        }
      >
        <DataTable
          columns={columns}
          rows={interfaces.data ?? []}
          rowKey={(row) => `${row.devid}/${row.vd}/${row.interface_name}`}
          caption="Interface and WAN capacities with SD-WAN rule and type"
          ariaLabel="Interface capacities"
          isLoading={interfaces.isPending}
          isError={interfaces.isError}
          error={interfaces.error}
          onRetry={() => void interfaces.refetch()}
          emptyDescription="No interface capacities exist yet. Add WAN capacity so utilization can be calculated."
          emptyActionLabel="Create capacity"
          onEmptyAction={openCreate}
        />
      </ChartCard>

      <MegaDialog
        open={open}
        onOpenChange={(nextOpen) => {
          setOpen(nextOpen);
          if (!nextOpen) setEditing(null);
        }}
        title={editing ? "Edit interface capacity" : "Create interface capacity"}
        description="Upserts by device ID, VDOM, and interface name. Capacity must be greater than zero."
      >
        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="if-devid">DevID</Label>
              <Input
                id="if-devid"
                name="devid"
                value={devid}
                onChange={(event) => setDevid(event.target.value)}
                placeholder="e.g. FGT-01"
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? "if-form-error" : undefined}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="if-vd">VDOM</Label>
              <Input
                id="if-vd"
                name="vd"
                value={vd}
                onChange={(event) => setVd(event.target.value)}
                placeholder="root"
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? "if-form-error" : undefined}
              />
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="if-name">Interface</Label>
              <Input
                id="if-name"
                name="interface_name"
                value={interfaceName}
                onChange={(event) => setInterfaceName(event.target.value)}
                placeholder="e.g. wan1"
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? "if-form-error" : undefined}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="if-vwl">SD-WAN rule (optional)</Label>
              <Input
                id="if-vwl"
                name="vwlname"
                value={vwlname}
                onChange={(event) => setVwlname(event.target.value)}
                placeholder="e.g. INET-HQ"
              />
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="if-cap">Capacity (Mbps)</Label>
              <Input
                id="if-cap"
                name="capacity_mbps"
                type="number"
                min="0"
                step="any"
                inputMode="decimal"
                value={capacity}
                onChange={(event) => setCapacity(event.target.value)}
                placeholder="1000"
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? "if-form-error" : undefined}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="if-label">Display label</Label>
              <Input
                id="if-label"
                name="display_label"
                value={displayLabel}
                onChange={(event) => setDisplayLabel(event.target.value)}
                placeholder="e.g. Jakarta HQ — Primary ISP"
              />
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Checkbox
              id="if-wan"
              checked={isWan}
              onCheckedChange={(value) => setIsWan(value === true)}
              aria-label="WAN interface"
            />
            <Label htmlFor="if-wan" className="cursor-pointer">
              WAN interface (used for executive utilization)
            </Label>
          </div>
          {error ? (
            <p
              id="if-form-error"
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
        title="Delete interface capacity?"
        description={`Delete capacity for ${deleteTarget?.interface_name ?? ""} on ${deleteTarget?.devid ?? ""}?`}
        confirmLabel="Delete capacity"
        busy={deleteMut.isPending}
        onConfirm={onConfirmDelete}
      />
    </section>
  );
}
