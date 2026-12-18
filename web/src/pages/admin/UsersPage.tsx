import { useState, type FormEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { useAuth } from "@/providers/AuthProvider";
import { useUsers } from "@/lib/api/moduleQueries";
import { api } from "@/lib/api/client";
import type { AppUser } from "@/lib/api/moduleTypes";
import type { Role } from "@/lib/api/types";
import { englishErrorHint } from "@/lib/error-message";
import { formatDateTime } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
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
import { PageHeader } from "@/components/primitives/PageHeader";
import { StatusBadge } from "@/components/primitives/StatusBadge";
import { ConfirmDialog } from "@/components/crud/ConfirmDialog";
import { MegaDialog } from "@/components/crud/MegaDialog";

export const USER_ROLES: Role[] = ["admin", "network_engineer", "executive"];

export const ROLE_LABELS: Record<Role, string> = {
  admin: "Administrator",
  network_engineer: "Network engineer",
  executive: "Executive",
};

export function validateUserForm(v: {
  username: string;
  password: string;
  requirePassword: boolean;
}): string | null {
  if (!v.username.trim()) return "Username is required.";
  if (v.requirePassword && !v.password) return "Password is required for a new user.";
  if (v.password && v.password.length < 8) return "Password must be at least 8 characters.";
  return null;
}

interface UserFormBody {
  username: string;
  role: Role;
  display_name: string;
  is_active: boolean;
  password?: string;
}

export function UsersPage() {
  const { user: currentUser } = useAuth();
  const canManage = currentUser?.role === "admin";
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const users = useUsers(canManage);
  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["admin-users"] });

  const createMut = useMutation({
    mutationFn: (body: Required<UserFormBody>) => api.post<AppUser>("/admin/users", body),
    onSuccess: invalidate,
  });
  const updateMut = useMutation({
    mutationFn: (args: { id: number; body: UserFormBody }) =>
      api.put<AppUser>(`/admin/users/${args.id}`, args.body),
    onSuccess: invalidate,
  });
  const deleteMut = useMutation({
    mutationFn: (id: number) => api.delete<void>(`/admin/users/${id}`),
    onSuccess: invalidate,
  });

  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<AppUser | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AppUser | null>(null);
  const [toggleTarget, setToggleTarget] = useState<AppUser | null>(null);
  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [role, setRole] = useState<Role>("executive");
  const [active, setActive] = useState(true);
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);

  function openCreate() {
    setEditing(null);
    setUsername("");
    setDisplayName("");
    setRole("executive");
    setActive(true);
    setPassword("");
    setError(null);
    setOpen(true);
  }

  function openEdit(target: AppUser) {
    setEditing(target);
    setUsername(target.username);
    setDisplayName(target.display_name ?? "");
    setRole(target.role);
    setActive(target.is_active);
    setPassword("");
    setError(null);
    setOpen(true);
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const validationError = validateUserForm({
      username,
      password,
      requirePassword: !editing,
    });
    if (validationError) {
      setError(validationError);
      return;
    }
    setError(null);
    try {
      if (editing) {
        const body: UserFormBody = {
          username: username.trim(),
          role,
          display_name: displayName.trim(),
          is_active: active,
          ...(password ? { password } : {}),
        };
        await updateMut.mutateAsync({ id: editing.id, body });
      } else {
        const body: Required<UserFormBody> = {
          username: username.trim(),
          password,
          role,
          display_name: displayName.trim(),
          is_active: active,
        };
        await createMut.mutateAsync(body);
      }
      toast({
        variant: "success",
        title: editing ? "User updated" : "User created",
        description: `${username.trim()} (${ROLE_LABELS[role]}) was saved.`,
      });
      setOpen(false);
      setEditing(null);
      setPassword("");
    } catch (err) {
      const message = englishErrorHint(err, "Couldn't save the user. Try again.");
      setError(message);
      toast({ variant: "danger", title: "Couldn't save user", description: message });
    }
  }

  async function onConfirmToggle() {
    if (!toggleTarget) return;
    const target = toggleTarget;
    const nextActive = !target.is_active;
    const body: UserFormBody = {
      username: target.username,
      role: target.role,
      display_name: target.display_name ?? "",
      is_active: nextActive,
    };
    try {
      await updateMut.mutateAsync({ id: target.id, body });
      toast({
        variant: "success",
        title: nextActive ? "User activated" : "User deactivated",
        description: target.username,
      });
      setToggleTarget(null);
    } catch (err) {
      const message = englishErrorHint(err, "Couldn't update the user. Try again.");
      toast({ variant: "danger", title: "Couldn't update user", description: message });
      throw new Error(message);
    }
  }

  async function onConfirmDelete() {
    if (!deleteTarget) return;
    const target = deleteTarget;
    try {
      await deleteMut.mutateAsync(target.id);
      toast({ variant: "success", title: "User deleted", description: target.username });
      setDeleteTarget(null);
    } catch (err) {
      const message = englishErrorHint(err, "Couldn't delete the user. Try again.");
      toast({ variant: "danger", title: "Couldn't delete user", description: message });
      throw new Error(message);
    }
  }

  const columns: DataTableColumn<AppUser>[] = [
    {
      key: "user",
      header: "User",
      sortValue: (row) => row.username,
      cell: (row) => (
        <div className="min-w-32">
          <span className="font-medium text-foreground">{row.username}</span>
          {row.display_name ? (
            <span className="mt-0.5 block text-xs text-muted-foreground">{row.display_name}</span>
          ) : null}
        </div>
      ),
    },
    {
      key: "role",
      header: "Role",
      sortValue: (row) => ROLE_LABELS[row.role] ?? row.role,
      cell: (row) => <Badge variant="secondary">{ROLE_LABELS[row.role] ?? row.role}</Badge>,
    },
    {
      key: "status",
      header: "Status",
      sortValue: (row) => (row.is_active ? 1 : 0),
      cell: (row) => (
        <StatusBadge
          status={row.is_active ? "ok" : "neutral"}
          label={row.is_active ? "Active" : "Inactive"}
        />
      ),
    },
    {
      key: "created",
      header: "Created",
      sortValue: (row) => row.created_at,
      cell: (row) => (
        <span className="text-xs tabular-nums text-muted-foreground">
          {formatDateTime(row.created_at)}
        </span>
      ),
    },
  ];

  if (canManage) {
    columns.push({
      key: "actions",
      header: "Actions",
      cell: (row) => (
        <div className="flex flex-wrap justify-end gap-1">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setToggleTarget(row)}
            aria-label={`${row.is_active ? "Deactivate" : "Activate"} user ${row.username}`}
          >
            {row.is_active ? "Deactivate" : "Activate"}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => openEdit(row)}
            aria-label={`Edit user ${row.username}`}
          >
            <Pencil className="h-4 w-4" aria-hidden="true" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => setDeleteTarget(row)}
            aria-label={`Delete user ${row.username}`}
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>
      ),
    });
  }

  if (!canManage) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="User management"
          subtitle="Manage application users, roles, and access status."
        />
        <p className="text-sm text-muted-foreground text-pretty" role="note">
          User management is available to administrators. Ask an administrator if you need to
          change a user account.
        </p>
      </div>
    );
  }

  const toggleActive = toggleTarget?.is_active === true;

  return (
    <div className="space-y-6">
      <PageHeader
        title="User management"
        subtitle="Create users, assign roles, reset passwords, and activate or deactivate access. Passwords and hashes are never displayed."
        actions={
          <Button type="button" onClick={openCreate}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            Create user
          </Button>
        }
      />

      <ChartCard
        title="Registered users"
        description="Roles map to exact backend values: administrator, network engineer, and executive."
      >
        <DataTable
          columns={columns}
          rows={users.data ?? []}
          rowKey={(row) => String(row.id)}
          caption="Application users with role, status and created date"
          ariaLabel="Users"
          isLoading={users.isPending}
          isError={users.isError}
          error={users.error}
          onRetry={() => void users.refetch()}
          emptyDescription="No users exist beyond the initial bootstrap account."
          emptyActionLabel="Create user"
          onEmptyAction={openCreate}
        />
      </ChartCard>

      <MegaDialog
        open={open}
        onOpenChange={(nextOpen) => {
          setOpen(nextOpen);
          if (!nextOpen) {
            setEditing(null);
            setPassword("");
            setError(null);
          }
        }}
        title={editing ? "Edit user" : "Create user"}
        description="Passwords are written once and never shown again. Leave the password blank when editing to keep the current password."
      >
        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="user-username">Username</Label>
              <Input
                id="user-username"
                name="username"
                autoComplete="off"
                autoCapitalize="off"
                spellCheck={false}
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                placeholder="e.g. alex"
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? "user-form-error" : undefined}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="user-display">Display name</Label>
              <Input
                id="user-display"
                name="display_name"
                value={displayName}
                onChange={(event) => setDisplayName(event.target.value)}
                placeholder="Full name (optional)"
              />
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="user-role">Role</Label>
              <Select value={role} onValueChange={(value) => setRole(value as Role)}>
                <SelectTrigger id="user-role" aria-label="Role">
                  <SelectValue placeholder="Select a role" />
                </SelectTrigger>
                <SelectContent>
                  {USER_ROLES.map((item) => (
                    <SelectItem key={item} value={item}>
                      {ROLE_LABELS[item]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex items-end gap-2 pb-1">
              <Checkbox
                id="user-active"
                checked={active}
                onCheckedChange={(value) => setActive(value === true)}
                aria-label="Active user"
              />
              <Label htmlFor="user-active" className="cursor-pointer">
                Active
              </Label>
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="user-password">
              {editing ? "New password (leave blank to keep current)" : "Password"}
            </Label>
            <Input
              id="user-password"
              name="password"
              type="password"
              autoComplete="new-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder={
                editing ? "Leave blank to keep the current password" : "At least 8 characters"
              }
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? "user-form-error" : undefined}
            />
          </div>
          {error ? (
            <p
              id="user-form-error"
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
              Save user
            </Button>
          </div>
        </form>
      </MegaDialog>

      <ConfirmDialog
        open={toggleTarget !== null}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) setToggleTarget(null);
        }}
        title={toggleActive ? "Deactivate user?" : "Activate user?"}
        description={
          toggleActive
            ? `Deactivate "${toggleTarget?.username ?? ""}"? They will no longer be able to sign in until reactivated.`
            : `Activate "${toggleTarget?.username ?? ""}"? They will be able to sign in again.`
        }
        confirmLabel={toggleActive ? "Deactivate user" : "Activate user"}
        destructive={toggleActive}
        busy={updateMut.isPending}
        onConfirm={onConfirmToggle}
      />

      <ConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) setDeleteTarget(null);
        }}
        title="Delete user?"
        description={`Delete "${deleteTarget?.username ?? ""}" permanently? This cannot be undone.`}
        confirmLabel="Delete user"
        busy={deleteMut.isPending}
        onConfirm={onConfirmDelete}
      />
    </div>
  );
}
