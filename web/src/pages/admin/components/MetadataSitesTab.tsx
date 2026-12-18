import { useState, type FormEvent } from "react";
import { useMutation } from "@tanstack/react-query";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { useSites } from "@/lib/api/moduleQueries";
import { api } from "@/lib/api/client";
import type { Site } from "@/lib/api/types";
import { englishErrorHint } from "@/lib/error-message";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/components/ui/toast";
import { ChartCard } from "@/components/primitives/ChartCard";
import { DataTable, type DataTableColumn } from "@/components/primitives/DataTable";
import { MonoText } from "@/components/primitives/MonoText";
import { StatusBadge } from "@/components/primitives/StatusBadge";
import { ConfirmDialog } from "@/components/crud/ConfirmDialog";
import { MegaDialog } from "@/components/crud/MegaDialog";
import { useInvalidateMetadata, validateSiteInput } from "./metadata-utils";

export function MetadataSitesTab() {
  const sites = useSites();
  const invalidate = useInvalidateMetadata([
    ["metadata-sites"],
    ["metadata-ha-groups"],
    ["metadata-devices"],
  ]);
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Site | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Site | null>(null);
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [timezone, setTimezone] = useState("Asia/Jakarta");
  const [active, setActive] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const createMut = useMutation({
    mutationFn: (body: Partial<Site>) => api.post<Site>("/metadata/sites", body),
    onSuccess: invalidate,
  });
  const updateMut = useMutation({
    mutationFn: (args: { id: number; body: Partial<Site> }) =>
      api.put<Site>(`/metadata/sites/${args.id}`, args.body),
    onSuccess: invalidate,
  });
  const deleteMut = useMutation({
    mutationFn: (id: number) => api.delete<void>(`/metadata/sites/${id}`),
    onSuccess: invalidate,
  });

  function openCreate() {
    setEditing(null);
    setCode("");
    setName("");
    setTimezone("Asia/Jakarta");
    setActive(true);
    setError(null);
    setOpen(true);
  }

  function openEdit(site: Site) {
    setEditing(site);
    setCode(site.code);
    setName(site.name);
    setTimezone(site.timezone);
    setActive(site.is_active);
    setError(null);
    setOpen(true);
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const validationError = validateSiteInput({ code, name, timezone });
    if (validationError) {
      setError(validationError);
      return;
    }
    setError(null);
    const body: Partial<Site> = {
      code: code.trim(),
      name: name.trim(),
      timezone: timezone.trim(),
      is_active: active,
    };
    try {
      if (editing) await updateMut.mutateAsync({ id: editing.id, body });
      else await createMut.mutateAsync(body);
      toast({
        variant: "success",
        title: editing ? "Site updated" : "Site created",
        description: `${body.name} was saved.`,
      });
      setOpen(false);
      setEditing(null);
    } catch (err) {
      const message = englishErrorHint(err, "Couldn't save the site. Try again.");
      setError(message);
      toast({ variant: "danger", title: "Couldn't save site", description: message });
    }
  }

  async function onConfirmDelete() {
    if (!deleteTarget) return;
    try {
      await deleteMut.mutateAsync(deleteTarget.id);
      toast({ variant: "success", title: "Site deleted", description: deleteTarget.name });
      setDeleteTarget(null);
    } catch (err) {
      const message = englishErrorHint(err, "Couldn't delete the site. Try again.");
      toast({ variant: "danger", title: "Couldn't delete site", description: message });
      throw new Error(message);
    }
  }

  const columns: DataTableColumn<Site>[] = [
    {
      key: "name",
      header: "Code / name",
      sortValue: (row) => row.name,
      cell: (row) => (
        <div className="min-w-32">
          <span className="font-medium text-foreground">{row.name}</span>
          <span className="mt-0.5 block">
            <MonoText value={row.code} label="site code" copyable />
          </span>
        </div>
      ),
    },
    {
      key: "timezone",
      header: "Timezone",
      sortValue: (row) => row.timezone,
      cell: (row) => <span className="text-foreground">{row.timezone}</span>,
    },
    {
      key: "status",
      header: "Status",
      sortValue: (row) => (row.is_active ? 1 : 0),
      cell: (row) => (
        <StatusBadge status={row.is_active ? "ok" : "neutral"} label={row.is_active ? "Active" : "Inactive"} />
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
            aria-label={`Edit site ${row.name}`}
          >
            <Pencil className="h-4 w-4" aria-hidden="true" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => setDeleteTarget(row)}
            aria-label={`Delete site ${row.name}`}
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>
      ),
    },
  ];

  return (
    <section aria-label="Sites metadata">
      <ChartCard
        title="Sites"
        description="Unique site codes, names, timezones, and active status used for business labels."
        action={
          <Button type="button" onClick={openCreate}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            Create site
          </Button>
        }
      >
        <DataTable
          columns={columns}
          rows={sites.data ?? []}
          rowKey={(row) => String(row.id)}
          caption="Sites with code, timezone and active status"
          ariaLabel="Sites"
          isLoading={sites.isPending}
          isError={sites.isError}
          error={sites.error}
          onRetry={() => void sites.refetch()}
          emptyDescription="No sites exist yet. Create the first site to label devices and dashboards."
          emptyActionLabel="Create site"
          onEmptyAction={openCreate}
        />
      </ChartCard>

      <MegaDialog
        open={open}
        onOpenChange={(nextOpen) => {
          setOpen(nextOpen);
          if (!nextOpen) setEditing(null);
        }}
        title={editing ? "Edit site" : "Create site"}
        description="Site code and name are required. Timezone uses an IANA identifier such as Asia/Jakarta."
      >
        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="site-code">Code</Label>
              <Input
                id="site-code"
                name="code"
                value={code}
                onChange={(event) => setCode(event.target.value)}
                placeholder="e.g. JKT"
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? "site-form-error" : undefined}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="site-name">Name</Label>
              <Input
                id="site-name"
                name="name"
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="e.g. Jakarta HQ"
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? "site-form-error" : undefined}
              />
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="site-tz">Timezone</Label>
            <Input
              id="site-tz"
              name="timezone"
              value={timezone}
              onChange={(event) => setTimezone(event.target.value)}
              placeholder="Asia/Jakarta"
            />
          </div>
          <div className="flex items-center gap-2">
            <Checkbox
              id="site-active"
              checked={active}
              onCheckedChange={(value) => setActive(value === true)}
              aria-label="Active site"
            />
            <Label htmlFor="site-active" className="cursor-pointer">
              Active
            </Label>
          </div>
          {error ? (
            <p
              id="site-form-error"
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
            <Button type="submit" isLoading={createMut.isPending || updateMut.isPending}>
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
        title="Delete site?"
        description={`Delete site "${deleteTarget?.name ?? ""}"? Device mappings that reference it may fail in the future.`}
        confirmLabel="Delete site"
        busy={deleteMut.isPending}
        onConfirm={onConfirmDelete}
      />
    </section>
  );
}
