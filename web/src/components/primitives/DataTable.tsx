import { Fragment, useId, useMemo, useState, type ReactNode } from "react";
import { ArrowUpDown, ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { EmptyState } from "@/components/feedback/EmptyState";
import { ErrorState } from "@/components/feedback/ErrorState";
import { SkeletonTable } from "@/components/feedback/SkeletonTable";
import { ExpandableRow } from "@/components/primitives/ExpandableRow";
import { cn } from "@/lib/utils";

type SortDirection = "ascending" | "descending";

export interface DataTableColumn<T> {
  key: string;
  header: string;
  cell: (row: T) => ReactNode;
  sortValue?: (row: T) => string | number;
  align?: "left" | "center" | "right";
  headerClassName?: string;
  cellClassName?: string;
}

export interface DataTableProps<T> {
  columns: DataTableColumn<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  caption?: string;
  ariaLabel?: string;
  isLoading?: boolean;
  isError?: boolean;
  error?: unknown;
  errorCode?: string;
  errorMessage?: string;
  onRetry?: () => void;
  emptyTitle?: string;
  emptyDescription?: string;
  emptyActionLabel?: string;
  onEmptyAction?: () => void;
  initialSort?: { key: string; direction: SortDirection };
  stickyHeader?: boolean;
  renderExpanded?: (row: T) => ReactNode;
  className?: string;
}

const alignClassName = {
  left: "text-left",
  center: "text-center",
  right: "text-right",
} as const;

export function DataTable<T>({
  columns,
  rows,
  rowKey,
  caption,
  ariaLabel,
  isLoading = false,
  isError = false,
  error,
  errorCode,
  errorMessage,
  onRetry,
  emptyTitle,
  emptyDescription = "No data matches the current filters.",
  emptyActionLabel,
  onEmptyAction,
  initialSort,
  stickyHeader = true,
  renderExpanded,
  className,
}: DataTableProps<T>) {
  const [sort, setSort] = useState<{ key: string; direction: SortDirection } | null>(
    initialSort ?? null,
  );
  const [expandedKeys, setExpandedKeys] = useState<Set<string>>(new Set());
  const tableId = useId();

  const sortedRows = useMemo(() => {
    if (!sort) return rows;
    const column = columns.find((item) => item.key === sort.key);
    if (!column?.sortValue) return rows;
    const getValue = column.sortValue;
    return [...rows].sort((left, right) => {
      const leftValue = getValue(left);
      const rightValue = getValue(right);
      const order =
        typeof leftValue === "number" && typeof rightValue === "number"
          ? leftValue - rightValue
          : String(leftValue).localeCompare(String(rightValue));
      return sort.direction === "ascending" ? order : -order;
    });
  }, [columns, rows, sort]);

  function toggleSort(key: string) {
    setSort((previous) => {
      if (previous?.key === key) {
        return {
          key,
          direction: previous.direction === "ascending" ? "descending" : "ascending",
        };
      }
      return { key, direction: "ascending" };
    });
  }

  function toggleExpanded(key: string) {
    setExpandedKeys((previous) => {
      const next = new Set(previous);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  if (isLoading) {
    return (
      <SkeletonTable
        columns={columns.length + (renderExpanded ? 1 : 0)}
        rows={6}
        className={className}
      />
    );
  }

  if (isError) {
    return (
      <ErrorState
        error={error}
        errorCode={errorCode}
        errorMessage={errorMessage}
        onRetry={onRetry}
        className={className}
      />
    );
  }

  if (rows.length === 0) {
    return (
      <EmptyState
        title={emptyTitle}
        description={emptyDescription}
        actionLabel={emptyActionLabel}
        onAction={onEmptyAction}
        className={className}
      />
    );
  }

  const accessibleLabel = ariaLabel ?? caption ?? "Data table";
  const columnCount = columns.length + (renderExpanded ? 1 : 0);

  return (
    <div className={cn("min-w-0 space-y-3", className)}>
      <div
        className="hidden overflow-hidden rounded-lg border border-border bg-card sm:block"
        data-testid="data-table-desktop"
      >
        <Table aria-label={accessibleLabel}>
          {caption ? <TableCaption className="sr-only">{caption}</TableCaption> : null}
          <TableHeader sticky={stickyHeader}>
            <TableRow>
              {columns.map((column) => {
                const isSortable = Boolean(column.sortValue);
                const isActive = sort?.key === column.key;
                return (
                  <TableHead
                    key={column.key}
                    aria-sort={
                      isSortable ? (isActive ? sort?.direction ?? "none" : "none") : undefined
                    }
                    className={cn(
                      alignClassName[column.align ?? "left"],
                      column.headerClassName,
                    )}
                  >
                    {isSortable ? (
                      <button
                        type="button"
                        onClick={() => toggleSort(column.key)}
                        className="inline-flex min-h-11 min-w-11 items-center gap-1 rounded-sm text-left font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                      >
                        <span>{column.header}</span>
                        <ArrowUpDown className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      </button>
                    ) : (
                      column.header
                    )}
                  </TableHead>
                );
              })}
              {renderExpanded ? (
                <TableHead className="w-12 text-right">
                  <span className="sr-only">Details</span>
                </TableHead>
              ) : null}
            </TableRow>
          </TableHeader>
          <TableBody>
            {sortedRows.map((row, index) => {
              const key = rowKey(row);
              const expanded = expandedKeys.has(key);
              const detailId = `${tableId}-detail-${index}`;
              return (
                <Fragment key={key}>
                  <TableRow className="last:border-0">
                    {columns.map((column) => (
                      <TableCell
                        key={column.key}
                        className={cn(alignClassName[column.align ?? "left"], column.cellClassName)}
                      >
                        {column.cell(row)}
                      </TableCell>
                    ))}
                    {renderExpanded ? (
                      <TableCell className="text-right">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label={expanded ? "Hide row details" : "Show row details"}
                          aria-expanded={expanded}
                          aria-controls={detailId}
                          onClick={() => toggleExpanded(key)}
                        >
                          <ChevronDown
                            className={cn("h-4 w-4 transition-transform", expanded && "rotate-180")}
                            aria-hidden="true"
                          />
                        </Button>
                      </TableCell>
                    ) : null}
                  </TableRow>
                  {renderExpanded && expanded ? (
                    <TableRow className="hover:bg-transparent">
                      <TableCell colSpan={columnCount}>
                        <div id={detailId}>{renderExpanded(row)}</div>
                      </TableCell>
                    </TableRow>
                  ) : null}
                </Fragment>
              );
            })}
          </TableBody>
        </Table>
      </div>

      <ul
        className="space-y-3 sm:hidden"
        data-testid="data-table-mobile"
        aria-label={`${accessibleLabel} mobile cards`}
      >
        {sortedRows.map((row) => {
          const key = rowKey(row);
          const expanded = expandedKeys.has(key);
          return (
            <li key={key} className="rounded-lg border border-border bg-card p-4">
              <dl className="space-y-2">
                {columns.map((column) => (
                  <div key={column.key} className="flex items-start justify-between gap-3">
                    <dt className="text-xs font-medium text-muted-foreground">{column.header}</dt>
                    <dd className={cn("min-w-0 text-right text-sm", column.cellClassName)}>
                      {column.cell(row)}
                    </dd>
                  </div>
                ))}
              </dl>
              {renderExpanded ? (
                <ExpandableRow
                  className="mt-3"
                  summary="Row details"
                  open={expanded}
                  onOpenChange={() => toggleExpanded(key)}
                >
                  {renderExpanded(row)}
                </ExpandableRow>
              ) : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
