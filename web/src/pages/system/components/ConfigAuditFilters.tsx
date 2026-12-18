import type { FormEvent, RefObject } from "react";
import { RotateCcw, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ExpandableRow } from "@/components/primitives/ExpandableRow";

export interface ConfigAuditFiltersProps {
  isDesktop: boolean;
  hideSystem: boolean;
  adminUser: string;
  uiChannel: string;
  adminIp: string;
  cfgpath: string;
  adminIpError: string | null;
  adminIpRef: RefObject<HTMLInputElement | null>;
  onHideSystemChange: (checked: boolean) => void;
  onAdminUserChange: (value: string) => void;
  onUiChannelChange: (value: string) => void;
  onAdminIpChange: (value: string) => void;
  onCfgpathChange: (value: string) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onClear: () => void;
}

export function ConfigAuditFilters({
  isDesktop,
  hideSystem,
  adminUser,
  uiChannel,
  adminIp,
  cfgpath,
  adminIpError,
  adminIpRef,
  onHideSystemChange,
  onAdminUserChange,
  onUiChannelChange,
  onAdminIpChange,
  onCfgpathChange,
  onSubmit,
  onClear,
}: ConfigAuditFiltersProps) {
  const adminIpField = (
    <div className="space-y-2">
      <Label htmlFor="cfg-admin-ip">Admin IP</Label>
      <Input
        id="cfg-admin-ip"
        ref={adminIpRef}
        name="admin_ip"
        autoComplete="off"
        spellCheck={false}
        inputMode="decimal"
        value={adminIp}
        onChange={(event) => onAdminIpChange(event.target.value)}
        placeholder="e.g. 10.10.1.50"
        aria-invalid={adminIpError ? true : undefined}
        aria-describedby={adminIpError ? "cfg-admin-ip-error" : undefined}
      />
      {adminIpError ? (
        <p id="cfg-admin-ip-error" role="alert" className="text-xs text-danger-fg">
          {adminIpError}
        </p>
      ) : null}
    </div>
  );

  const advancedFields = (
    <>
      <div className="space-y-2">
        <Label htmlFor="cfg-channel">UI channel</Label>
        <Input
          id="cfg-channel"
          name="ui_channel"
          autoComplete="off"
          spellCheck={false}
          value={uiChannel}
          onChange={(event) => onUiChannelChange(event.target.value)}
          placeholder="e.g. GUI"
        />
      </div>
      {adminIpField}
      <div className="space-y-2">
        <Label htmlFor="cfg-cfgpath">Config path</Label>
        <Input
          id="cfg-cfgpath"
          name="cfgpath"
          autoComplete="off"
          spellCheck={false}
          value={cfgpath}
          onChange={(event) => onCfgpathChange(event.target.value)}
          placeholder="e.g. firewall.policy"
        />
      </div>
    </>
  );

  return (
    <form
      onSubmit={onSubmit}
      aria-label="Config audit filters"
      className="space-y-4 rounded-lg border border-border bg-card p-4"
      noValidate
    >
      <div
        className={
          isDesktop
            ? "grid gap-4 sm:grid-cols-2 lg:grid-cols-5 lg:items-start"
            : "grid gap-4 sm:grid-cols-2"
        }
      >
        <div className="flex items-center gap-2 pt-2">
          <Checkbox
            id="hide-system"
            checked={hideSystem}
            onCheckedChange={(value) => onHideSystemChange(value === true)}
            aria-label="Hide system events"
          />
          <Label htmlFor="hide-system" className="cursor-pointer text-sm">
            Hide system events
          </Label>
        </div>
        <div className="space-y-2">
          <Label htmlFor="cfg-admin">Admin user</Label>
          <Input
            id="cfg-admin"
            name="user"
            autoComplete="off"
            spellCheck={false}
            value={adminUser}
            onChange={(event) => onAdminUserChange(event.target.value)}
            placeholder="e.g. admin"
          />
        </div>
        {isDesktop ? advancedFields : null}
      </div>

      {!isDesktop ? (
        <ExpandableRow summary="More filters" toggleLabel="More filters">
          <div className="grid gap-4 sm:grid-cols-2">{advancedFields}</div>
        </ExpandableRow>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit">
          <Search className="h-4 w-4" aria-hidden="true" />
          Apply filters
        </Button>
        <Button type="button" variant="outline" onClick={onClear}>
          <RotateCcw className="h-4 w-4" aria-hidden="true" />
          Clear filters
        </Button>
        <p className="text-xs text-muted-foreground text-pretty">
          Admin IP must be a valid IPv4 address. Filters are sent as backend query parameters.
        </p>
      </div>
    </form>
  );
}
