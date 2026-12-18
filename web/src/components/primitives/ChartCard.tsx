import { useState, type ReactNode } from "react";
import { Card, CardContent, CardDescription, CardHeader } from "@/components/ui/card";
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
import { SkeletonChart } from "@/components/feedback/SkeletonChart";
import { cn } from "@/lib/utils";

export interface ChartTableColumn {
  key: string;
  label: string;
  align?: "left" | "right";
  render?: (row: Record<string, ReactNode>) => ReactNode;
}

export interface ChartTableData {
  columns: ChartTableColumn[];
  rows: Array<Record<string, ReactNode>>;
  caption?: string;
}

export interface ChartCardProps {
  title: string;
  description?: string;
  summary?: string;
  info?: ReactNode;
  isLoading?: boolean;
  isError?: boolean;
  error?: unknown;
  errorCode?: string;
  errorMessage?: string;
  isEmpty?: boolean;
  emptyMessage?: string;
  emptyActionLabel?: string;
  onEmptyAction?: () => void;
  onRetry?: () => void;
  action?: ReactNode;
  tableFallback?: ReactNode;
  tableData?: ChartTableData;
  tableCaption?: string;
  children: ReactNode;
  className?: string;
}

function ChartDataTable({ data, caption }: { data: ChartTableData; caption: string }) {
  return (
    <Table aria-label={caption}>
      <TableCaption className="sr-only">{caption}</TableCaption>
      <TableHeader>
        <TableRow>
          {data.columns.map((column) => (
            <TableHead key={column.key} className={column.align === "right" ? "text-right" : "text-left"}>
              {column.label}
            </TableHead>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>
        {data.rows.map((row, rowIndex) => (
          <TableRow key={rowIndex}>
            {data.columns.map((column) => (
              <TableCell key={column.key} className={column.align === "right" ? "text-right tabular-nums" : "text-left"}>
                {column.render ? column.render(row) : row[column.key]}
              </TableCell>
            ))}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

export function ChartCard({
  title,
  description,
  summary,
  info,
  isLoading,
  isError,
  error,
  errorCode,
  errorMessage,
  isEmpty,
  emptyMessage = "No data for the selected range and filters.",
  emptyActionLabel,
  onEmptyAction,
  onRetry,
  action,
  tableFallback,
  tableData,
  tableCaption,
  children,
  className,
}: ChartCardProps) {
  const [showTable, setShowTable] = useState(false);
  const hasTable = Boolean(tableFallback || tableData);

  if (isLoading) return <SkeletonChart className={className} />;

  return (
    <Card className={cn("min-w-0", className)}>
      <CardHeader className="flex flex-col gap-3 space-y-0 pb-2 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 space-y-1">
          <h2 className="type-card-title">{title}</h2>
          {description ? <CardDescription>{description}</CardDescription> : null}
          {summary && summary !== description ? (
            <p className="text-xs text-muted-foreground text-pretty">{summary}</p>
          ) : null}
        </div>
        <div className="flex w-full flex-wrap items-center justify-end gap-2 sm:w-auto sm:shrink-0">
          {info}
          {action}
          {hasTable && !isError && !isEmpty ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              aria-pressed={showTable}
              onClick={() => setShowTable((previous) => !previous)}
            >
              {showTable ? "View as chart" : "View as table"}
            </Button>
          ) : null}
        </div>
      </CardHeader>
      <CardContent>
        {isError ? (
          <ErrorState
            error={error}
            errorCode={errorCode}
            errorMessage={errorMessage}
            onRetry={onRetry}
          />
        ) : isEmpty ? (
          <EmptyState
            description={emptyMessage}
            actionLabel={emptyActionLabel}
            onAction={onEmptyAction}
          />
        ) : showTable && hasTable ? (
          <div className="overflow-x-auto">
            {tableFallback ?? (tableData ? (
              <ChartDataTable
                data={tableData}
                caption={tableCaption ?? `${title} data table`}
              />
            ) : null)}
          </div>
        ) : (
          children
        )}
      </CardContent>
    </Card>
  );
}
