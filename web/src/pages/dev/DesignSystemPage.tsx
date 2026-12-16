import { useState } from "react";
import { useTheme } from "@/providers/ThemeProvider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Sheet, SheetContent, SheetTrigger } from "@/components/ui/sheet";
import { Toaster, ToastProvider, useToast } from "@/components/ui/toast";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { ChartCard } from "@/components/primitives/ChartCard";
import { CopyButton } from "@/components/primitives/CopyButton";
import { DataTable, type DataTableColumn } from "@/components/primitives/DataTable";
import { ExpandableRow } from "@/components/primitives/ExpandableRow";
import { InfoTooltip } from "@/components/primitives/InfoTooltip";
import { KpiCard } from "@/components/primitives/KpiCard";
import { MetricMethodologyBadge } from "@/components/primitives/MetricMethodologyBadge";
import { MonoText } from "@/components/primitives/MonoText";
import { PageHeader } from "@/components/primitives/PageHeader";
import { Section } from "@/components/primitives/Section";
import { SeverityBadge, type SeverityLevel } from "@/components/primitives/SeverityBadge";
import { StatusBadge } from "@/components/primitives/StatusBadge";
import { ConfirmDialog } from "@/components/crud/ConfirmDialog";
import { MegaDialog } from "@/components/crud/MegaDialog";
import { PaginationBar } from "@/components/crud/PaginationBar";
import { EmptyState } from "@/components/feedback/EmptyState";
import { ErrorState } from "@/components/feedback/ErrorState";
import { LastUpdated } from "@/components/feedback/LastUpdated";
import { SkeletonChart } from "@/components/feedback/SkeletonChart";
import { SkeletonKpi } from "@/components/feedback/SkeletonKpi";
import { SkeletonList } from "@/components/feedback/SkeletonList";
import { SkeletonTable } from "@/components/feedback/SkeletonTable";

interface DemoRow {
  id: string;
  source: string;
  destination: string;
  action: string;
  bytes: number;
}

const DEMO_ROWS: DemoRow[] = [
  { id: "1", source: "10.10.20.45", destination: "example.com", action: "allow", bytes: 120400 },
  { id: "2", source: "10.10.20.46", destination: "cdn.example.net", action: "blocked", bytes: 84200 },
  { id: "3", source: "10.10.30.12", destination: "updates.example.org", action: "allow", bytes: 320900 },
];

const DEMO_COLUMNS: DataTableColumn<DemoRow>[] = [
  { key: "source", header: "Source", cell: (row) => <MonoText value={row.source} copyable label="source IP" />, sortValue: (row) => row.source },
  { key: "destination", header: "Destination", cell: (row) => row.destination, sortValue: (row) => row.destination },
  { key: "action", header: "Action", cell: (row) => <Badge variant={row.action === "blocked" ? "danger" : "secondary"}>{row.action}</Badge> },
  { key: "bytes", header: "Bytes", align: "right", cell: (row) => row.bytes.toLocaleString("en-US"), sortValue: (row) => row.bytes },
];

const SEVERITIES: SeverityLevel[] = ["critical", "high", "medium", "low", "info"];

function ToastDemo() {
  const { toast } = useToast();
  return (
    <div className="flex flex-wrap gap-2">
      <Button type="button" onClick={() => toast({ title: "Saved", description: "Alert rule updated." })}>
        Show success toast
      </Button>
      <Button
        type="button"
        variant="destructive"
        onClick={() => toast({ title: "Save failed", description: "Try again.", variant: "danger" })}
      >
        Show error toast
      </Button>
    </div>
  );
}

export function DesignSystemPage() {
  return (
    <ToastProvider>
      <DesignSystemContent />
    </ToastProvider>
  );
}

function DesignSystemContent() {
  const { theme, toggle } = useTheme();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [invalidValue, setInvalidValue] = useState("not-an-ip");
  const [selectValue, setSelectValue] = useState("24h");
  const [checked, setChecked] = useState(true);
  const [pageOffset, setPageOffset] = useState(0);
  const [demoUpdatedAt] = useState(() => Date.now());

  return (
    <div className="mx-auto max-w-7xl space-y-8 p-4 sm:p-6 lg:p-8">
      <PageHeader
        title="Design system"
        subtitle="Development-only showcase of tokens, primitives, and data states in Light and Dark themes."
        metadata={
          <>
            <Badge variant="info">Dev only</Badge>
            <Badge variant="outline">Theme: {theme}</Badge>
          </>
        }
        actions={
          <Button type="button" variant="outline" onClick={toggle}>
            Toggle theme
          </Button>
        }
      />

      <Section title="Buttons & controls" description="Default, hover, focus-visible, active, disabled, loading, selected, and invalid states.">
        <Card>
          <CardContent className="space-y-4 p-6">
            <div className="flex flex-wrap gap-3">
              <Button type="button">Save changes</Button>
              <Button type="button" variant="secondary">Secondary</Button>
              <Button type="button" variant="outline">Outline</Button>
              <Button type="button" variant="ghost">Ghost</Button>
              <Button type="button" variant="outline" aria-pressed="true" className="bg-accent text-accent-foreground">
                Selected filter
              </Button>
              <Button type="button" variant="destructive">Delete rule</Button>
              <Button type="button" variant="link">Open details</Button>
              <Button type="button" disabled>Disabled</Button>
              <Button type="button" isLoading>Loading</Button>
              <Button type="button" size="icon" aria-label="Add item">+</Button>
            </div>
            <Separator />
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <div className="space-y-2">
                <Label htmlFor="demo-input">Source IP</Label>
                <Input id="demo-input" defaultValue="10.10.20.45" />
              </div>
              <div className="space-y-2">
                <Label htmlFor="demo-invalid">Invalid input</Label>
                <Input
                  id="demo-invalid"
                  value={invalidValue}
                  onChange={(event) => setInvalidValue(event.target.value)}
                  aria-invalid="true"
                  aria-describedby="demo-invalid-error"
                />
                <p id="demo-invalid-error" className="text-xs text-danger-fg">Enter a valid IPv4 address.</p>
              </div>
              <div className="space-y-2">
                <Label htmlFor="demo-select">Time range</Label>
                <Select value={selectValue} onValueChange={setSelectValue}>
                  <SelectTrigger id="demo-select">
                    <SelectValue placeholder="Select range" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="1h">Last hour</SelectItem>
                    <SelectItem value="24h">Last 24 hours</SelectItem>
                    <SelectItem value="7d">Last 7 days</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-4">
              <div className="flex items-center gap-2">
                <Checkbox id="demo-check" checked={checked} onCheckedChange={(value) => setChecked(value === true)} />
                <Label htmlFor="demo-check">Show zero-hit policies</Label>
              </div>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button type="button" variant="outline">Open menu</Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent>
                  <DropdownMenuLabel>Actions</DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem>Export CSV</DropdownMenuItem>
                  <DropdownMenuItem>Copy link</DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
              <TooltipProvider>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button type="button" variant="outline">Tooltip trigger</Button>
                  </TooltipTrigger>
                  <TooltipContent>Tooltip content uses semantic tokens.</TooltipContent>
                </Tooltip>
              </TooltipProvider>
              <InfoTooltip label="About CPS" content="CPS comes from setup_rate_cps only." />
              <MetricMethodologyBadge />
            </div>
          </CardContent>
        </Card>
      </Section>

      <Section title="Status & severity" description="Every status combines an icon, text label, and semantic color tokens.">
        <Card>
          <CardContent className="flex flex-wrap gap-3 p-6">
            <StatusBadge status="ok" label="Healthy" />
            <StatusBadge status="warning" label="Degraded" />
            <StatusBadge status="danger" label="Critical" />
            <StatusBadge status="info" label="Informational" />
            <StatusBadge status="neutral" label="Not measured" />
            {SEVERITIES.map((severity) => (
              <SeverityBadge key={severity} severity={severity} />
            ))}
          </CardContent>
        </Card>
      </Section>

      <Section title="KPI cards & loading states" description="Skeletons match final card, chart, table, and list shapes.">
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <KpiCard title="Active devices" value="4" description="All FortiGate appliances reporting" status="ok" statusLabel="Connected" />
          <KpiCard title="CPS (perf-stat)" value="1,240" description="setup_rate_cps only" status="info" statusLabel="Normal" />
          <KpiCard title="High & critical threats" value="12" status="critical" statusLabel="Needs attention" />
          <KpiCard title="Loading KPI" value="" isLoading />
        </div>
        <div className="grid gap-4 xl:grid-cols-2">
          <SkeletonChart />
          <div className="space-y-4">
            <SkeletonKpi />
            <SkeletonList items={2} />
          </div>
        </div>
        <SkeletonTable rows={3} columns={4} />
      </Section>

      <Section title="Data table, disclosure & copy" description="Sortable headers expose aria-sort; mobile widths render stacked cards.">
        <Card>
          <CardContent className="space-y-4 p-6">
            <DataTable
              columns={DEMO_COLUMNS}
              rows={DEMO_ROWS}
              rowKey={(row) => row.id}
              caption="Demo traffic table"
              initialSort={{ key: "bytes", direction: "descending" }}
              renderExpanded={(row) => (
                <div className="space-y-1 text-sm">
                  <p className="font-medium">Session detail</p>
                  <p className="text-muted-foreground">Raw bytes: {row.bytes.toLocaleString("en-US")}</p>
                </div>
              )}
            />
            <ExpandableRow summary="Expandable forensic row" defaultOpen>
              <p className="text-sm text-muted-foreground">Raw log details appear here.</p>
            </ExpandableRow>
            <div className="flex flex-wrap items-center gap-3">
              <MonoText value="aa:bb:cc:dd:ee:ff" label="MAC address" copyable />
              <CopyButton value="192.0.2.10" label="IP address" />
              <PaginationBar rowsReturned={50} limit={50} offset={pageOffset} onOffsetChange={setPageOffset} />
            </div>
          </CardContent>
        </Card>
      </Section>

      <Section title="Charts, empty & error states" description="ChartCard provides a View as table toggle plus skeleton, empty, and error states.">
        <div className="grid gap-4 xl:grid-cols-2">
          <ChartCard
            title="Traffic volume"
            summary="Syslog-based traffic volume accounting over the selected range."
            info={<InfoTooltip label="About traffic volume" content="Derived from eff_sentbyte/eff_rcvdbyte." />}
            tableData={{
              columns: [
                { key: "minute", label: "Minute" },
                { key: "bytes", label: "Bytes", align: "right" },
              ],
              rows: [
                { minute: "10:00", bytes: "1,200,000" },
                { minute: "10:01", bytes: "1,450,000" },
              ],
            }}
          >
            <div className="flex h-48 items-center justify-center rounded-md border border-dashed border-border bg-muted text-sm text-muted-foreground">
              Chart canvas placeholder
            </div>
          </ChartCard>
          <ChartCard
            title="Empty panel"
            isEmpty
            emptyMessage="No traffic matched the selected range."
            emptyActionLabel="Expand to last 24 hours"
            onEmptyAction={() => undefined}
          >
            <div />
          </ChartCard>
          <ChartCard title="Timeout error" isError errorCode="clickhouse_timeout" onRetry={() => undefined}>
            <div />
          </ChartCard>
          <ChartCard title="Limit error" isError errorCode="clickhouse_limit" onRetry={() => undefined}>
            <div />
          </ChartCard>
        </div>
        <div className="grid gap-4 xl:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>EmptyState</CardTitle>
              <CardDescription>Inline token-colored SVG illustration with one guidance action.</CardDescription>
            </CardHeader>
            <CardContent>
              <EmptyState
                description="No endpoint history matched this IP address."
                actionLabel="Clear filters"
                onAction={() => undefined}
              />
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>ErrorState</CardTitle>
              <CardDescription>Plain-language summary with collapsed technical details.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <ErrorState errorCode="clickhouse_timeout" onRetry={() => undefined} />
              <LastUpdated updatedAt={demoUpdatedAt} isFetching />
            </CardContent>
          </Card>
        </div>
      </Section>

      <Section title="Tabs, sheet, toast & dialogs" description="Overlay and navigation primitives with 44px hit targets and tokenized scrim.">
        <Card>
          <CardContent className="space-y-4 p-6">
            <Tabs defaultValue="overview">
              <TabsList>
                <TabsTrigger value="overview">Overview</TabsTrigger>
                <TabsTrigger value="details">Details</TabsTrigger>
                <TabsTrigger value="audit">Audit</TabsTrigger>
              </TabsList>
              <TabsContent value="overview">
                <p className="text-sm text-muted-foreground">Overview tab content.</p>
              </TabsContent>
              <TabsContent value="details">
                <p className="text-sm text-muted-foreground">Details tab content.</p>
              </TabsContent>
              <TabsContent value="audit">
                <p className="text-sm text-muted-foreground">Audit tab content.</p>
              </TabsContent>
            </Tabs>
            <Separator />
            <div className="flex flex-wrap gap-3">
              <Sheet>
                <SheetTrigger asChild>
                  <Button type="button" variant="outline">Open right sheet</Button>
                </SheetTrigger>
                <SheetContent side="right" title="Filter panel" description="Sheet built on Radix Dialog.">
                  <p className="text-sm text-muted-foreground">Sheet body content.</p>
                </SheetContent>
              </Sheet>
              <Sheet>
                <SheetTrigger asChild>
                  <Button type="button" variant="outline">Open bottom sheet</Button>
                </SheetTrigger>
                <SheetContent side="bottom" title="Mobile navigation" description="Bottom variant.">
                  <p className="text-sm text-muted-foreground">Bottom sheet content.</p>
                </SheetContent>
              </Sheet>
              <Button type="button" variant="outline" onClick={() => setDialogOpen(true)}>
                Open form dialog
              </Button>
              <Button type="button" variant="destructive" onClick={() => setConfirmOpen(true)}>
                Open confirm dialog
              </Button>
            </div>
            <Separator />
            <ToastDemo />
          </CardContent>
        </Card>
        <Table aria-label="Primitive token summary">
          <TableHeader>
            <TableRow>
              <TableHead>Primitive</TableHead>
              <TableHead>Token contract</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            <TableRow>
              <TableCell>Button</TableCell>
              <TableCell>44px min target, 2px focus ring with offset, semantic variants</TableCell>
            </TableRow>
            <TableRow>
              <TableCell>Card</TableCell>
              <TableCell>12px radius, surface-card, 1px border</TableCell>
            </TableRow>
          </TableBody>
        </Table>
      </Section>

      <MegaDialog open={dialogOpen} onOpenChange={setDialogOpen} title="Edit alert rule" description="Form dialog demo.">
        <div className="space-y-2">
          <Label htmlFor="dialog-name">Rule name</Label>
          <Input id="dialog-name" defaultValue="High UTM spike" />
        </div>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>Cancel</Button>
          <Button type="button" onClick={() => setDialogOpen(false)}>Save changes</Button>
        </div>
      </MegaDialog>
      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title="Delete alert rule?"
        description="This action cannot be undone."
        confirmLabel="Delete rule"
        onConfirm={() => undefined}
      />
      <Toaster />
      <div aria-hidden="true" className="flex flex-wrap gap-2">
        <Skeleton className="h-4 w-24" />
      </div>
    </div>
  );
}
