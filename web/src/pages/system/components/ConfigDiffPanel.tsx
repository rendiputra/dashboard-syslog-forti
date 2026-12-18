import type { ConfigAuditRow, ConfigChange } from "@/lib/api/moduleTypes";
import { formatDateTime } from "@/lib/format";
import { CopyButton } from "@/components/primitives/CopyButton";
import { MonoText } from "@/components/primitives/MonoText";
import { StatusBadge } from "@/components/primitives/StatusBadge";
import { cn } from "@/lib/utils";

export interface ConfigDiffPanelProps {
  row: ConfigAuditRow;
  /** Side-by-side diff at >=1024px; unified stacked diff below 1024px. */
  isDesktop: boolean;
}

function CopyableBlock({
  heading,
  copyLabel,
  value,
}: {
  heading: string;
  copyLabel: string;
  value: string;
}) {
  return (
    <div className="min-w-0 rounded-md border border-border bg-background">
      <div className="flex items-center justify-between gap-2 border-b border-border px-3 py-2">
        <span className="text-xs font-medium text-muted-foreground">{heading}</span>
        <CopyButton value={value} label={copyLabel} />
      </div>
      <pre
        className="max-h-64 overflow-auto whitespace-pre-wrap break-all p-3 font-mono text-xs text-foreground"
        translate="no"
      >
        {value || "(empty)"}
      </pre>
    </div>
  );
}

function DiffValue({
  kind,
  label,
  value,
}: {
  kind: "removed" | "added";
  label: string;
  value: string;
}) {
  return (
    <div className="flex items-start justify-between gap-2">
      <div className="min-w-0 space-y-1">
        <span className="text-xs font-medium">{label}</span>
        <code className="type-mono-data block whitespace-pre-wrap break-all">{value || "—"}</code>
      </div>
      <CopyButton value={value} label={kind === "removed" ? "before value" : "after value"} />
    </div>
  );
}

function DesktopDiff({ changes }: { changes: ConfigChange[] }) {
  return (
    <div className="overflow-x-auto rounded-lg border border-border">
      <table aria-label="Before and after configuration diff" className="w-full text-xs">
        <thead>
          <tr className="border-b border-border bg-muted/50 text-left">
            <th scope="col" className="px-3 py-2 font-medium">
              Attribute
            </th>
            <th scope="col" className="px-3 py-2 font-medium">
              Before
            </th>
            <th scope="col" className="px-3 py-2 font-medium">
              After
            </th>
          </tr>
        </thead>
        <tbody>
          {changes.map((change, index) => (
            <tr
              key={`${change.attr}-${index}`}
              className="border-b border-border align-top last:border-0"
            >
              <td className="px-3 py-2">
                <MonoText value={change.attr || "—"} label="attribute" />
              </td>
              <td className="bg-diff-removed-bg px-3 py-2 text-diff-removed-fg">
                <DiffValue kind="removed" label="- Before" value={change.old_val} />
              </td>
              <td className="bg-diff-added-bg px-3 py-2 text-diff-added-fg">
                <DiffValue kind="added" label="+ After" value={change.new_val} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function UnifiedDiff({ changes }: { changes: ConfigChange[] }) {
  return (
    <ul aria-label="Unified configuration diff" className="space-y-3">
      {changes.map((change, index) => (
        <li
          key={`${change.attr}-${index}`}
          className="overflow-hidden rounded-lg border border-border"
        >
          <div className="border-b border-border bg-muted/50 px-3 py-2">
            <MonoText value={change.attr || "—"} label="attribute" />
          </div>
          <div
            className={cn(
              "bg-diff-removed-bg px-3 py-2 text-diff-removed-fg",
            )}
          >
            <DiffValue kind="removed" label="- Before" value={change.old_val} />
          </div>
          <div
            className={cn(
              "bg-diff-added-bg px-3 py-2 text-diff-added-fg",
            )}
          >
            <DiffValue kind="added" label="+ After" value={change.new_val} />
          </div>
        </li>
      ))}
    </ul>
  );
}

export function ConfigDiffPanel({ row, isDesktop }: ConfigDiffPanelProps) {
  return (
    <div className="space-y-4 text-sm" data-testid="config-diff-panel">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
        <span>
          Action: <span className="font-medium text-foreground">{row.action || "—"}</span>
        </span>
        <span className="inline-flex items-center gap-1">
          Log ID: <MonoText value={row.logid || "—"} label="log ID" copyable={Boolean(row.logid)} />
        </span>
        <span>Ingested: {formatDateTime(row.ingest_ts)}</span>
        <span>
          Device: {row.devid}/{row.vd} ({row.devname || "—"})
        </span>
        <span>
          Path: {row.cfgpath || "—"} · object {row.cfgobj || "—"}
        </span>
      </div>

      {row.cfgattr_parse_ok ? (
        row.changes.length > 0 ? (
          isDesktop ? (
            <DesktopDiff changes={row.changes} />
          ) : (
            <UnifiedDiff changes={row.changes} />
          )
        ) : (
          <p className="text-xs text-muted-foreground">
            No parsed attribute changes were recorded for this event.
          </p>
        )
      ) : (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge status="warning" label="Raw fallback" />
            <p className="text-xs text-muted-foreground text-pretty">
              The attribute payload could not be parsed as before/after changes. Showing the raw
              cfgattr_raw payload.
            </p>
          </div>
          <CopyableBlock
            heading="Raw cfgattr payload (cfgattr_raw)"
            copyLabel="raw cfgattr payload"
            value={row.cfgattr_raw}
          />
        </div>
      )}

      {row.cli_command ? (
        <CopyableBlock
          heading="CLI command (cli_command)"
          copyLabel="CLI command"
          value={row.cli_command}
        />
      ) : null}

      {row.msg ? <p className="text-xs text-muted-foreground text-pretty">{row.msg}</p> : null}
    </div>
  );
}
