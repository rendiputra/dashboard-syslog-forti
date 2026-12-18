import { useRef, useState, type FormEvent } from "react";
import { useGlobalFilters } from "@/hooks/useGlobalFilters";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { useConfigAuditList, type ConfigAuditParams } from "@/lib/api/moduleQueries";
import type { ConfigAuditRow } from "@/lib/api/moduleTypes";
import { formatDateTime } from "@/lib/format";
import { Card, CardContent, CardDescription, CardHeader } from "@/components/ui/card";
import { DataTable, type DataTableColumn } from "@/components/primitives/DataTable";
import { InfoTooltip } from "@/components/primitives/InfoTooltip";
import { MonoText } from "@/components/primitives/MonoText";
import { PageHeader } from "@/components/primitives/PageHeader";
import { StatusBadge } from "@/components/primitives/StatusBadge";
import { PaginationBar } from "@/components/crud/PaginationBar";
import { ConfigAuditFilters } from "./components/ConfigAuditFilters";
import { ConfigDiffPanel } from "./components/ConfigDiffPanel";
import {
  emptyGuidanceForConfigAudit,
  validateAdminIp,
} from "./components/config-audit-utils";

const PAGE_LIMIT = 50;
const EMPTY_ROWS: ConfigAuditRow[] = [];

function buildColumns(): DataTableColumn<ConfigAuditRow>[] {
  return [
    {
      key: "time",
      header: "Time / admin",
      sortValue: (row) => row.ts,
      cell: (row) => (
        <div className="min-w-36">
          <span className="tabular-nums">{formatDateTime(row.ts)}</span>
          <span className="block text-xs text-muted-foreground">
            {row.admin_user || "System"} · {row.devid}/{row.vd}
          </span>
        </div>
      ),
    },
    {
      key: "path",
      header: "Path & object",
      sortValue: (row) => row.cfgpath,
      cell: (row) => (
        <div className="min-w-36">
          <span className="font-medium text-foreground">{row.cfgpath || "—"}</span>
          <span className="mt-0.5 block text-xs text-muted-foreground">
            object{" "}
            <MonoText
              value={row.cfgobj || "—"}
              label="config object"
              copyable={Boolean(row.cfgobj)}
            />
          </span>
        </div>
      ),
    },
    {
      key: "channel",
      header: "Channel / admin IP",
      sortValue: (row) => row.ui_channel || row.ui_raw,
      cell: (row) => (
        <div className="min-w-32">
          <span className="block text-foreground">{row.ui_channel || row.ui_raw || "—"}</span>
          <span className="mt-0.5 block text-xs text-muted-foreground">
            <MonoText
              value={row.admin_ip || "Not recorded"}
              label="admin IP"
              copyable={Boolean(row.admin_ip)}
            />
          </span>
        </div>
      ),
    },
    {
      key: "action",
      header: "Action",
      sortValue: (row) => row.action,
      cell: (row) => <span className="text-foreground">{row.action || "—"}</span>,
    },
    {
      key: "parse",
      header: "Parse status",
      sortValue: (row) => (row.cfgattr_parse_ok ? 1 : 0),
      cell: (row) => (
        <div className="flex flex-wrap gap-1">
          <StatusBadge
            status={row.cfgattr_parse_ok ? "ok" : "warning"}
            label={row.cfgattr_parse_ok ? "Parsed" : "Raw fallback"}
          />
          {row.is_system_event ? <StatusBadge status="neutral" label="System event" /> : null}
        </div>
      ),
    },
  ];
}

export function ConfigAuditPage() {
  const filters = useGlobalFilters();
  const isDesktop = useMediaQuery("(min-width: 1024px)");
  const adminIpRef = useRef<HTMLInputElement>(null);

  const [hideSystem, setHideSystem] = useState(true);
  const [adminUser, setAdminUser] = useState("");
  const [uiChannel, setUiChannel] = useState("");
  const [adminIp, setAdminIp] = useState("");
  const [cfgpath, setCfgpath] = useState("");
  const [adminIpError, setAdminIpError] = useState<string | null>(null);
  const [offset, setOffset] = useState(0);
  const [submitted, setSubmitted] = useState<ConfigAuditParams>({ hideSystem: true });

  const params: ConfigAuditParams = { ...submitted, limit: PAGE_LIMIT, offset };
  const query = useConfigAuditList(filters, params, true);
  const rows = query.data ?? EMPTY_ROWS;
  const guidance = emptyGuidanceForConfigAudit(filters, () => void query.refetch());

  function handleHideSystemChange(checked: boolean) {
    setHideSystem(checked);
    setOffset(0);
    setSubmitted((previous) => ({ ...previous, hideSystem: checked }));
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const checkedIp = validateAdminIp(adminIp);
    if (!checkedIp.ok) {
      setAdminIpError(checkedIp.error ?? "Enter a valid IPv4 address for Admin IP.");
      adminIpRef.current?.focus();
      return;
    }
    setAdminIpError(null);
    setAdminIp(checkedIp.value);
    setOffset(0);
    setSubmitted({
      hideSystem,
      ...(adminUser.trim() ? { user: adminUser.trim() } : {}),
      ...(uiChannel.trim() ? { uiChannel: uiChannel.trim() } : {}),
      ...(checkedIp.value ? { adminIp: checkedIp.value } : {}),
      ...(cfgpath.trim() ? { cfgpath: cfgpath.trim() } : {}),
    });
  }

  function handleClear() {
    setHideSystem(true);
    setAdminUser("");
    setUiChannel("");
    setAdminIp("");
    setCfgpath("");
    setAdminIpError(null);
    setOffset(0);
    setSubmitted({ hideSystem: true });
  }

  const showPagination =
    !query.isPending && !query.isError && (rows.length > 0 || offset > 0);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Config audit"
        subtitle="Configuration change trail with before-and-after diffs. System events are hidden by default."
        metadata={
          <InfoTooltip
            label="About config audit diffs"
            content="Parsed cfgattr payloads are shown as before-and-after changes. When cfgattr_parse_ok is false, the raw cfgattr_raw payload and CLI command are shown instead."
          />
        }
      />

      <ConfigAuditFilters
        isDesktop={isDesktop}
        hideSystem={hideSystem}
        adminUser={adminUser}
        uiChannel={uiChannel}
        adminIp={adminIp}
        cfgpath={cfgpath}
        adminIpError={adminIpError}
        adminIpRef={adminIpRef}
        onHideSystemChange={handleHideSystemChange}
        onAdminUserChange={setAdminUser}
        onUiChannelChange={setUiChannel}
        onAdminIpChange={(value) => {
          setAdminIp(value);
          if (adminIpError) setAdminIpError(null);
        }}
        onCfgpathChange={setCfgpath}
        onSubmit={handleSubmit}
        onClear={handleClear}
      />

      <section aria-label="Config audit results">
        <Card>
          <CardHeader className="pb-2">
            <h2 className="type-card-title">Configuration changes</h2>
            <CardDescription>
              Newest configuration changes first. Expand a row to inspect parsed before/after
              changes or the raw fallback payload.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <DataTable
              columns={buildColumns()}
              rows={rows}
              rowKey={(row) =>
                `${row.ts}-${row.devid}-${row.vd}-${row.logid}-${row.cfgobj}-${row.admin_user}`
              }
              caption="Configuration changes with before and after diff"
              ariaLabel="Configuration changes"
              isLoading={query.isPending}
              isError={query.isError}
              error={query.error}
              onRetry={() => void query.refetch()}
              emptyDescription="No configuration changes matched the selected range and filters."
              emptyActionLabel={guidance.label}
              onEmptyAction={guidance.onAction}
              renderExpanded={(row) => <ConfigDiffPanel row={row} isDesktop={isDesktop} />}
            />
            {showPagination ? (
              <PaginationBar
                rowsReturned={rows.length}
                limit={PAGE_LIMIT}
                offset={offset}
                onOffsetChange={setOffset}
              />
            ) : null}
          </CardContent>
        </Card>
      </section>
    </div>
  );
}

export { ConfigDiffPanel } from "./components/ConfigDiffPanel";
