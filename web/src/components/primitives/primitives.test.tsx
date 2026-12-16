import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ChartCard } from "@/components/primitives/ChartCard";
import { CopyButton } from "@/components/primitives/CopyButton";
import { CopyableMono } from "@/components/primitives/CopyableMono";
import { DataTable, type DataTableColumn } from "@/components/primitives/DataTable";
import { ExpandableRow } from "@/components/primitives/ExpandableRow";
import { InfoTooltip } from "@/components/primitives/InfoTooltip";
import { KpiCard } from "@/components/primitives/KpiCard";
import { MetricMethodologyBadge } from "@/components/primitives/MetricMethodologyBadge";
import { MonoText } from "@/components/primitives/MonoText";
import { PageHeader } from "@/components/primitives/PageHeader";
import { Section } from "@/components/primitives/Section";
import { SeverityBadge } from "@/components/primitives/SeverityBadge";
import { StatusBadge } from "@/components/primitives/StatusBadge";
import { expectNoSeriousOrCriticalAxeViolations } from "@/test/a11y";

interface DemoRow {
  id: string;
  name: string;
  count: number;
}

const rows: DemoRow[] = [
  { id: "1", name: "Beta", count: 2 },
  { id: "2", name: "Alpha", count: 10 },
];

const columns: DataTableColumn<DemoRow>[] = [
  { key: "name", header: "Name", cell: (row) => row.name, sortValue: (row) => row.name },
  { key: "count", header: "Count", align: "right", cell: (row) => row.count, sortValue: (row) => row.count },
];

describe("shared primitives", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    document.documentElement.style.removeProperty("--chart-height");
  });

  it("StatusBadge and SeverityBadge always render both icon and text label", async () => {
    const { container } = render(
      <div>
        <StatusBadge status="ok" label="Healthy" />
        <StatusBadge status="warning" label="Degraded" />
        <StatusBadge status="danger" label="Critical" />
        <StatusBadge status="info" label="Informational" />
        <StatusBadge status="neutral" label="Not measured" />
        <SeverityBadge severity="critical" />
        <SeverityBadge severity="high" />
        <SeverityBadge severity="medium" />
        <SeverityBadge severity="low" />
        <SeverityBadge severity="info" />
      </div>,
    );

    const statusLabels = ["Healthy", "Degraded", "Informational", "Not measured"];
    for (const label of statusLabels) {
      const badge = screen.getByText(label).parentElement;
      expect(badge?.querySelector("svg")).toBeInTheDocument();
    }
    expect(
      screen.getAllByText("Critical").every((node) => Boolean(node.parentElement?.querySelector("svg"))),
    ).toBe(true);
    const severityLabels = ["High", "Medium", "Low"];
    for (const label of severityLabels) {
      const badge = screen.getByText(label).parentElement;
      expect(badge?.querySelector("svg")).toBeInTheDocument();
    }
    expect(
      screen.getAllByText("Info").every((node) => Boolean(node.parentElement?.querySelector("svg"))),
    ).toBe(true);
    await expectNoSeriousOrCriticalAxeViolations(container);
  });

  it("KpiCard uses type-kpi-value, renders StatusBadge and supports loading skeleton", async () => {
    const { container, rerender } = render(
      <KpiCard
        title="CPS (perf-stat)"
        value="1,240"
        description="setup_rate_cps only"
        status="critical"
        statusLabel="Needs attention"
      />,
    );
    expect(screen.getByText("1,240")).toHaveClass("type-kpi-value");
    expect(screen.getByText("Needs attention")).toBeVisible();
    expect(screen.getByText("Needs attention").parentElement?.querySelector("svg")).toBeInTheDocument();
    await expectNoSeriousOrCriticalAxeViolations(container);

    rerender(<KpiCard title="Loading KPI" value="" isLoading />);
    expect(screen.getByRole("status", { name: "Loading metric" })).toHaveAttribute("aria-busy", "true");
  });

  it("PageHeader and Section create a single heading hierarchy", async () => {
    const { container } = render(
      <div>
        <PageHeader title="Traffic" subtitle="Volume and endpoints" actions={<button type="button">Export CSV</button>} />
        <Section title="Top talkers" description="Ranked by bytes">
          <p>Section content</p>
        </Section>
      </div>,
    );
    expect(screen.getByRole("heading", { level: 1, name: "Traffic" })).toHaveClass("type-page-title");
    const region = screen.getByRole("region", { name: "Top talkers" });
    expect(within(region).getByRole("heading", { level: 2, name: "Top talkers" })).toHaveClass("type-section-title");
    await expectNoSeriousOrCriticalAxeViolations(container);
  });

  it("CopyButton copies, announces confirmation and MonoText/CopyableMono stay compatible", async () => {
    const user = userEvent.setup();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });
    const { container } = render(
      <div>
        <CopyButton value="aa:bb:cc:dd:ee:ff" label="MAC address" />
        <MonoText value="192.0.2.10" label="IP address" copyable />
        <CopyableMono value="log-123" label="log ID" />
      </div>,
    );

    const copyMac = screen.getByRole("button", { name: "Copy MAC address" });
    expect(copyMac).toHaveClass("min-h-11", "min-w-11");
    await user.click(copyMac);
    expect(writeText).toHaveBeenCalledWith("aa:bb:cc:dd:ee:ff");
    expect(screen.getByRole("button", { name: "Copied to clipboard" })).toBeInTheDocument();
    expect(screen.getByText("log-123")).toHaveClass("type-mono-data");
    expect(screen.getByRole("button", { name: "Copy log ID" })).toBeInTheDocument();
    await expectNoSeriousOrCriticalAxeViolations(container);
  });

  it("InfoTooltip and MetricMethodologyBadge expose accessible triggers and domain copy", async () => {
    const { container } = render(
      <div>
        <InfoTooltip label="About CPS" content="CPS comes from setup_rate_cps only." />
        <MetricMethodologyBadge />
      </div>,
    );
    expect(screen.getByRole("button", { name: "About CPS" })).toHaveClass("min-h-11", "min-w-11");
    expect(screen.getByRole("button", { name: /syslog volume accounting/i })).toHaveClass("min-h-11");
    await expectNoSeriousOrCriticalAxeViolations(container);
  });

  it("ExpandableRow toggles its controlled region and aria-expanded", async () => {
    const user = userEvent.setup();
    const { container } = render(
      <ExpandableRow summary="Forensic details">
        <p>Raw log payload</p>
      </ExpandableRow>,
    );
    const toggle = screen.getByRole("button", { name: "Forensic details" });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByText("Raw log payload")).not.toBeVisible();
    await user.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("Raw log payload")).toBeVisible();
    await expectNoSeriousOrCriticalAxeViolations(container);
  });

  it("DataTable sorts with aria-sort, renders mobile cards, expands rows and handles states", async () => {
    const user = userEvent.setup();
    const { container, rerender } = render(
      <DataTable
        columns={columns}
        rows={rows}
        rowKey={(row) => row.id}
        caption="Demo traffic"
        renderExpanded={(row) => <p>Detail for {row.name}</p>}
      />,
    );

    const desktop = screen.getByTestId("data-table-desktop");
    expect(desktop).toHaveClass("hidden", "sm:block");
    const mobile = screen.getByTestId("data-table-mobile");
    expect(mobile).toHaveClass("sm:hidden");
    expect(within(mobile).getByText("Alpha")).toBeInTheDocument();

    const nameHeader = within(desktop).getByRole("columnheader", { name: /name/i });
    expect(nameHeader).toHaveAttribute("aria-sort", "none");
    await user.click(within(nameHeader).getByRole("button", { name: /name/i }));
    expect(nameHeader).toHaveAttribute("aria-sort", "ascending");
    const desktopRowsAfterSort = within(desktop).getAllByRole("row");
    expect(desktopRowsAfterSort[1]).toHaveTextContent("Alpha");
    await user.click(within(nameHeader).getByRole("button", { name: /name/i }));
    expect(nameHeader).toHaveAttribute("aria-sort", "descending");
    expect(within(desktop).getAllByRole("row")[1]).toHaveTextContent("Beta");

    const expandButtons = within(desktop).getAllByRole("button", { name: "Show row details" });
    await user.click(expandButtons[0]!);
    expect(within(desktop).getByRole("button", { name: "Hide row details" })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    expect(within(desktop).getByText("Detail for Beta")).toBeVisible();
    await expectNoSeriousOrCriticalAxeViolations(container);

    rerender(<DataTable columns={columns} rows={[]} rowKey={(row) => row.id} isLoading />);
    expect(screen.getByRole("status", { name: "Loading table" })).toHaveAttribute("aria-busy", "true");

    rerender(
      <DataTable
        columns={columns}
        rows={[]}
        rowKey={(row) => row.id}
        emptyDescription="No traffic matched."
        emptyActionLabel="Clear filters"
        onEmptyAction={() => undefined}
      />,
    );
    expect(screen.getByText("No traffic matched.")).toBeVisible();

    rerender(
      <DataTable
        columns={columns}
        rows={[]}
        rowKey={(row) => row.id}
        isError
        errorCode="clickhouse_timeout"
        onRetry={() => undefined}
      />,
    );
    expect(screen.getByText("This query is too large. Try a shorter time range or add a filter.")).toBeVisible();
  });

  it("ChartCard toggles View as table and renders loading, empty and error states", async () => {
    const user = userEvent.setup();
    const onRetry = vi.fn();
    const { container, rerender } = render(
      <ChartCard
        title="Traffic volume"
        description="Syslog volume accounting"
        tableData={{
          columns: [
            { key: "minute", label: "Minute" },
            { key: "bytes", label: "Bytes", align: "right" },
          ],
          rows: [{ minute: "10:00", bytes: "1,200" }],
        }}
      >
        <div>Interactive chart</div>
      </ChartCard>,
    );

    expect(screen.getByText("Interactive chart")).toBeVisible();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    const toggle = screen.getByRole("button", { name: "View as table" });
    await user.click(toggle);
    expect(toggle).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "View as chart" })).toBeInTheDocument();
    expect(screen.queryByText("Interactive chart")).not.toBeInTheDocument();
    expect(screen.getByRole("table", { name: "Traffic volume data table" })).toBeVisible();
    expect(screen.getByRole("columnheader", { name: "Minute" })).toBeVisible();
    await expectNoSeriousOrCriticalAxeViolations(container);

    rerender(
      <ChartCard title="Traffic volume" isLoading>
        <div />
      </ChartCard>,
    );
    expect(screen.getByRole("status", { name: "Loading chart" })).toHaveAttribute("aria-busy", "true");

    rerender(
      <ChartCard
        title="Traffic volume"
        isEmpty
        emptyMessage="No traffic matched."
        emptyActionLabel="Expand to last 24 hours"
        onEmptyAction={onRetry}
      >
        <div />
      </ChartCard>,
    );
    expect(screen.getByText("No traffic matched.")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Expand to last 24 hours" }));
    expect(onRetry).toHaveBeenCalledTimes(1);

    rerender(
      <ChartCard title="Traffic volume" isError errorCode="clickhouse_limit" onRetry={onRetry}>
        <div />
      </ChartCard>,
    );
    expect(screen.getByText("The query reached the data limit")).toBeVisible();
    expect(screen.getByText(/50 million row/i)).toBeVisible();
  });
});
