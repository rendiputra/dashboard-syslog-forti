import { useState, type FormEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { useAuth } from "@/providers/AuthProvider";
import { useAlertRules } from "@/lib/api/moduleQueries";
import { api } from "@/lib/api/client";
import type { AlertRule } from "@/lib/api/types";
import type { AlertRuleInput } from "@/lib/api/moduleTypes";
import { englishErrorHint } from "@/lib/error-message";
import { formatDateTime } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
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
import { PageHeader } from "@/components/primitives/PageHeader";
import { SeverityBadge, type SeverityLevel } from "@/components/primitives/SeverityBadge";
import { StatusBadge } from "@/components/primitives/StatusBadge";
import { ConfirmDialog } from "@/components/crud/ConfirmDialog";
import { MegaDialog } from "@/components/crud/MegaDialog";

const SEVERITIES = ["info", "warning", "critical"] as const;

export function validateAlertInput(v: {
  name: string;
  module: string;
  severity: string;
  conditionText: string;
}): string | null {
  if (!v.name.trim()) return "Name is required.";
  if (!v.module.trim()) return "Module is required.";
  if (!SEVERITIES.includes(v.severity as (typeof SEVERITIES)[number])) {
    return "Severity must be Info, Warning, or Critical.";
  }
  try {
    const parsed: unknown = JSON.parse(v.conditionText || "{}");
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      return "Condition must be a JSON object.";
    }
  } catch {
    return "Condition is not valid JSON.";
  }
  return null;
}

function severityPresentation(value: string): { level: SeverityLevel; label: string } {
  const normalized = value.trim().toLowerCase();
  if (normalized === "critical") return { level: "critical", label: "Critical" };
  if (normalized === "warning") return { level: "medium", label: "Warning" };
  if (normalized === "info") return { level: "info", label: "Info" };
  return { level: "info", label: value || "Info" };
}

export function AlertsPage() {
  const { user } = useAuth();
  const canWrite = user?.role === "admin" || user?.role === "network_engineer";
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const rules = useAlertRules();
  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["alert-rules"] });

  const createMut = useMutation({
    mutationFn: (body: AlertRuleInput) => api.post<AlertRule>("/alerts/rules", body),
    onSuccess: invalidate,
  });
  const updateMut = useMutation({
    mutationFn: (args: { id: number; body: AlertRuleInput }) =>
      api.put<AlertRule>(`/alerts/rules/${args.id}`, args.body),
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
  const [severity, setSeverity] = useState("warning");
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

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const validationError = validateAlertInput({
      name,
      module: moduleName,
      severity,
      conditionText,
    });
    if (validationError) {
      setFormError(validationError);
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
      toast({
        variant: "success",
        title: editing ? "Alert rule updated" : "Alert rule created",
        description: `${body.name} was saved.`,
      });
      setDialogOpen(false);
      setEditing(null);
    } catch (error) {
      const message = englishErrorHint(error, "Couldn't save the alert rule. Try again.");
      setFormError(message);
      toast({ variant: "danger", title: "Couldn't save alert rule", description: message });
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
    try {
      await updateMut.mutateAsync({ id: rule.id, body });
      toast({
        variant: "success",
        title: rule.is_enabled ? "Alert rule disabled" : "Alert rule enabled",
        description: rule.name,
      });
    } catch (error) {
      toast({
        variant: "danger",
        title: "Couldn't update alert rule",
        description: englishErrorHint(error, "Try again."),
      });
    }
  }

  async function onConfirmDelete() {
    if (!deleteTarget) return;
    try {
      await deleteMut.mutateAsync(deleteTarget.id);
      toast({
        variant: "success",
        title: "Alert rule deleted",
        description: deleteTarget.name,
      });
      setDeleteTarget(null);
    } catch (error) {
      const message = englishErrorHint(error, "Couldn't delete the alert rule. Try again.");
      toast({ variant: "danger", title: "Couldn't delete alert rule", description: message });
      throw new Error(message);
    }
  }

  const columns: DataTableColumn<AlertRule>[] = [
    {
      key: "name",
      header: "Alert rule",
      sortValue: (row) => row.name,
      cell: (row) => (
        <div className="min-w-36">
          <span className="font-medium text-foreground">{row.name}</span>
          <span className="block text-xs text-muted-foreground">
            {row.module} · created {formatDateTime(row.created_at)}
          </span>
        </div>
      ),
    },
    {
      key: "severity",
      header: "Severity",
      sortValue: (row) => row.severity,
      cell: (row) => {
        const presentation = severityPresentation(row.severity);
        return <SeverityBadge severity={presentation.level} label={presentation.label} />;
      },
    },
    {
      key: "condition",
      header: "Condition",
      sortValue: (row) => JSON.stringify(row.condition ?? {}),
      cell: (row) => (
        <MonoText value={JSON.stringify(row.condition ?? {})} label="condition" copyable />
      ),
    },
    {
      key: "status",
      header: "Status",
      sortValue: (row) => (row.is_enabled ? 1 : 0),
      cell: (row) => (
        <StatusBadge
          status={row.is_enabled ? "ok" : "neutral"}
          label={row.is_enabled ? "Enabled" : "Disabled"}
        />
      ),
    },
  ];

  if (canWrite) {
    columns.push({
      key: "actions",
      header: "Actions",
      cell: (row) => (
        <div className="flex flex-wrap justify-end gap-1">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={updateMut.isPending}
            onClick={() => void onToggle(row)}
            aria-label={row.is_enabled ? `Disable alert rule ${row.name}` : `Enable alert rule ${row.name}`}
          >
            {row.is_enabled ? "Disable" : "Enable"}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => openEdit(row)}
            aria-label={`Edit alert rule ${row.name}`}
          >
            <Pencil className="h-4 w-4" aria-hidden="true" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => setDeleteTarget(row)}
            aria-label={`Delete alert rule ${row.name}`}
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>
      ),
    });
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Alert rules"
        subtitle={
          canWrite
            ? "Create, edit, toggle, and delete alert rules. Updates send the full rule payload to match the backend contract."
            : "Read-only view of alert rules. Creating or editing rules requires the network engineer or administrator role."
        }
        actions={
          canWrite ? (
            <Button type="button" onClick={openCreate}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Create alert rule
            </Button>
          ) : null
        }
      />

      <ChartCard
        title="Alert rule list"
        description="Rules evaluated against streaming telemetry. Conditions are stored as JSON objects."
      >
        <DataTable
          columns={columns}
          rows={rules.data ?? []}
          rowKey={(row) => String(row.id)}
          caption="Alert rules with severity, condition and enabled status"
          ariaLabel="Alert rules"
          isLoading={rules.isPending}
          isError={rules.isError}
          error={rules.error}
          onRetry={() => void rules.refetch()}
          emptyDescription="No alert rules exist yet. Create the first rule if you have write permission."
          emptyActionLabel={canWrite ? "Create alert rule" : "Refresh data"}
          onEmptyAction={canWrite ? openCreate : () => void rules.refetch()}
        />
      </ChartCard>

      <MegaDialog
        open={dialogOpen}
        onOpenChange={(open) => {
          setDialogOpen(open);
          if (!open) setEditing(null);
        }}
        title={editing ? "Edit alert rule" : "Create alert rule"}
        description="Name, module, and severity are required. Condition must be a JSON object."
      >
        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          <div className="space-y-2">
            <Label htmlFor="alert-name">Name</Label>
            <Input
              id="alert-name"
              name="name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="e.g. UTM high spike"
              aria-invalid={formError ? true : undefined}
              aria-describedby={formError ? "alert-form-error" : undefined}
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="alert-module">Module</Label>
              <Input
                id="alert-module"
                name="module"
                value={moduleName}
                onChange={(event) => setModuleName(event.target.value)}
                placeholder="e.g. security"
                aria-invalid={formError ? true : undefined}
                aria-describedby={formError ? "alert-form-error" : undefined}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="alert-severity">Severity</Label>
              <Select value={severity} onValueChange={setSeverity}>
                <SelectTrigger id="alert-severity" aria-label="Severity">
                  <SelectValue placeholder="Select severity" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="info">Info</SelectItem>
                  <SelectItem value="warning">Warning</SelectItem>
                  <SelectItem value="critical">Critical</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="alert-condition">Condition (JSON object)</Label>
            <textarea
              id="alert-condition"
              name="condition"
              rows={5}
              value={conditionText}
              onChange={(event) => setConditionText(event.target.value)}
              className="min-h-28 w-full rounded-md border border-input bg-background px-3 py-2 font-mono text-base text-foreground shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background aria-[invalid=true]:border-danger-border aria-[invalid=true]:ring-2 aria-[invalid=true]:ring-danger-border"
              spellCheck={false}
              aria-invalid={formError ? true : undefined}
              aria-describedby={formError ? "alert-form-error" : undefined}
            />
          </div>
          <div className="flex items-center gap-2">
            <Checkbox
              id="alert-enabled"
              checked={enabled}
              onCheckedChange={(value) => setEnabled(value === true)}
              aria-label="Enabled"
            />
            <Label htmlFor="alert-enabled" className="cursor-pointer">
              Enabled
            </Label>
          </div>
          {formError ? (
            <p
              id="alert-form-error"
              role="alert"
              className="rounded-md border border-danger-border bg-danger-bg px-3 py-2 text-sm text-danger-fg"
            >
              {formError}
            </p>
          ) : null}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" isLoading={createMut.isPending || updateMut.isPending}>
              Save rule
            </Button>
          </div>
        </form>
      </MegaDialog>

      <ConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title="Delete alert rule?"
        description={`Delete "${deleteTarget?.name ?? ""}" permanently? This cannot be undone.`}
        confirmLabel="Delete alert rule"
        busy={deleteMut.isPending}
        onConfirm={onConfirmDelete}
      />
    </div>
  );
}
