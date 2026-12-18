import { useState, type FormEvent } from "react";
import { useMutation } from "@tanstack/react-query";
import { Plus, Trash2 } from "lucide-react";
import { useHaGroups, useSites } from "@/lib/api/moduleQueries";
import { api } from "@/lib/api/client";
import type { HAGroup } from "@/lib/api/types";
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
import { ConfirmDialog } from "@/components/crud/ConfirmDialog";
import { MegaDialog } from "@/components/crud/MegaDialog";
import { useInvalidateMetadata } from "./metadata-utils";

export function MetadataHaGroupsTab() {
  const sites = useSites();
  const groups = useHaGroups();
  const invalidate = useInvalidateMetadata([["metadata-ha-groups"], ["metadata-devices"]]);
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<HAGroup | null>(null);
  const [siteId, setSiteId] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);

  const createMut = useMutation({
    mutationFn: (body: { site_id: number; name: string }) =>
      api.post<HAGroup>("/metadata/ha-groups", body),
    onSuccess: invalidate,
  });
  const deleteMut = useMutation({
    mutationFn: (id: number) => api.delete<void>(`/metadata/ha-groups/${id}`),
    onSuccess: invalidate,
  });

  const siteName = (id: number) => (sites.data ?? []).find((site) => site.id === id)?.name ?? `#${id}`;

  function openCreate() {
    setSiteId("");
    setName("");
    setError(null);
    setOpen(true);
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsedSiteId = Number(siteId);
    if (!parsedSiteId || !name.trim()) {
      setError("Site and name are required.");
      return;
    }
    setError(null);
    try {
      await createMut.mutateAsync({ site_id: parsedSiteId, name: name.trim() });
      toast({ variant: "success", title: "HA group created", description: name.trim() });
      setOpen(false);
      setName("");
      setSiteId("");
    } catch (err) {
      const message = englishErrorHint(err, "Couldn't save the HA group. Try again.");
      setError(message);
      toast({ variant: "danger", title: "Couldn't save HA group", description: message });
    }
  }

  async function onConfirmDelete() {
    if (!deleteTarget) return;
    try {
      await deleteMut.mutateAsync(deleteTarget.id);
      toast({ variant: "success", title: "HA group deleted", description: deleteTarget.name });
      setDeleteTarget(null);
    } catch (err) {
      const message = englishErrorHint(err, "Couldn't delete the HA group. Try again.");
      toast({ variant: "danger", title: "Couldn't delete HA group", description: message });
      throw new Error(message);
    }
  }

  const columns: DataTableColumn<HAGroup>[] = [
    {
      key: "name",
      header: "Name",
      sortValue: (row) => row.name,
      cell: (row) => <span className="font-medium text-foreground">{row.name}</span>,
    },
    {
      key: "site",
      header: "Site",
      sortValue: (row) => siteName(row.site_id),
      cell: (row) => <span className="text-foreground">{siteName(row.site_id)}</span>,
    },
    {
      key: "actions",
      header: "Actions",
      cell: (row) => (
        <div className="flex justify-end">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => setDeleteTarget(row)}
            aria-label={`Delete HA group ${row.name}`}
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>
      ),
    },
  ];

  return (
    <section aria-label="HA groups metadata">
      <ChartCard
        title="HA groups"
        description="High-availability groups belong to a site and can be assigned to device mappings."
        action={
          <Button type="button" onClick={openCreate}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            Create HA group
          </Button>
        }
      >
        <DataTable
          columns={columns}
          rows={groups.data ?? []}
          rowKey={(row) => String(row.id)}
          caption="HA groups with parent site"
          ariaLabel="HA groups"
          isLoading={groups.isPending}
          isError={groups.isError}
          error={groups.error}
          onRetry={() => void groups.refetch()}
          emptyDescription="No HA groups exist yet. Create a group and assign it to a site."
          emptyActionLabel="Create HA group"
          onEmptyAction={openCreate}
        />
      </ChartCard>

      <MegaDialog
        open={open}
        onOpenChange={setOpen}
        title="Create HA group"
        description="Select the owning site and enter a group name."
      >
        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          <div className="space-y-2">
            <Label htmlFor="ha-site">Site</Label>
            <Select value={siteId} onValueChange={setSiteId}>
              <SelectTrigger id="ha-site" aria-label="Site">
                <SelectValue placeholder="Select a site" />
              </SelectTrigger>
              <SelectContent>
                {(sites.data ?? []).map((site) => (
                  <SelectItem key={site.id} value={String(site.id)}>
                    {site.name} ({site.code})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="ha-name">Name</Label>
            <Input
              id="ha-name"
              name="name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="e.g. HQ-HA"
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? "ha-form-error" : undefined}
            />
          </div>
          {error ? (
            <p
              id="ha-form-error"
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
            <Button type="submit" isLoading={createMut.isPending}>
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
        title="Delete HA group?"
        description={`Delete HA group "${deleteTarget?.name ?? ""}"? Devices assigned to it will keep their mapping without a group.`}
        confirmLabel="Delete HA group"
        busy={deleteMut.isPending}
        onConfirm={onConfirmDelete}
      />
    </section>
  );
}
