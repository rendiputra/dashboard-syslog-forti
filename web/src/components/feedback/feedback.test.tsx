import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { EmptyState } from "@/components/feedback/EmptyState";
import { describeError, ErrorState } from "@/components/feedback/ErrorState";
import { LastUpdated } from "@/components/feedback/LastUpdated";
import { SkeletonChart } from "@/components/feedback/SkeletonChart";
import { SkeletonKpi } from "@/components/feedback/SkeletonKpi";
import { SkeletonList } from "@/components/feedback/SkeletonList";
import { SkeletonTable } from "@/components/feedback/SkeletonTable";
import { expectNoSeriousOrCriticalAxeViolations } from "@/test/a11y";

describe("feedback and data-state primitives", () => {
  it("renders skeleton shapes with aria-busy", async () => {
    const { container } = render(
      <div>
        <SkeletonKpi />
        <SkeletonChart />
        <SkeletonTable rows={2} columns={3} />
        <SkeletonList items={2} />
      </div>,
    );
    expect(screen.getByRole("status", { name: "Loading metric" })).toHaveAttribute("aria-busy", "true");
    expect(screen.getByRole("status", { name: "Loading chart" })).toHaveAttribute("aria-busy", "true");
    expect(screen.getByRole("status", { name: "Loading table" })).toHaveAttribute("aria-busy", "true");
    expect(screen.getByRole("status", { name: "Loading list" })).toHaveAttribute("aria-busy", "true");
    expect(container.querySelectorAll("svg")).toHaveLength(0);
    await expectNoSeriousOrCriticalAxeViolations(container);
  });

  it("EmptyState shows an inline currentColor illustration and one guidance action", async () => {
    const user = userEvent.setup();
    const onAction = vi.fn();
    const { container } = render(
      <EmptyState
        description="No endpoint history matched this IP address."
        actionLabel="Expand to last 24 hours"
        onAction={onAction}
      />,
    );
    const svg = container.querySelector("svg");
    expect(svg).toBeInTheDocument();
    expect(svg).toHaveAttribute("stroke", "currentColor");
    expect(svg).toHaveAttribute("aria-hidden", "true");
    expect(screen.getByText("No endpoint history matched this IP address.")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Expand to last 24 hours" }));
    expect(onAction).toHaveBeenCalledTimes(1);
    await expectNoSeriousOrCriticalAxeViolations(container);
  });

  it("describeError maps ClickHouse timeout, row limit, network and partial data", () => {
    const timeout = describeError({ code: "clickhouse_timeout", message: "timeout" });
    expect(timeout.title).toMatch(/took too long/i);
    expect(timeout.reason).toMatch(/30-second/i);
    expect(timeout.guidance).toBe("This query is too large. Try a shorter time range or add a filter.");

    const limit = describeError({ code: "clickhouse_limit" });
    expect(limit.reason).toMatch(/50 million row/i);
    expect(limit.guidance).toBe("This query is too large. Try a shorter time range or add a filter.");

    const network = describeError({ code: "network" });
    expect(network.title).toMatch(/reach the server/i);
    expect(network.guidance).toMatch(/connection/i);

    const partial = describeError({ code: "partial_data" });
    expect(partial.title).toMatch(/some data/i);
    expect(partial.guidance).toMatch(/rest of the page/i);
  });

  it("ErrorState shows plain-language guidance, retry, and collapsed technical details", async () => {
    const user = userEvent.setup();
    const onRetry = vi.fn();
    const { container } = render(
      <ErrorState
        error={{ code: "clickhouse_timeout", message: "context deadline exceeded" }}
        onRetry={onRetry}
      />,
    );

    expect(screen.getByRole("alert")).toBeInTheDocument();
    expect(screen.getByText("The query took too long")).toBeVisible();
    expect(screen.getByText("This query is too large. Try a shorter time range or add a filter.")).toBeVisible();
    const details = container.querySelector("details");
    expect(details).toBeInTheDocument();
    expect(details).not.toHaveAttribute("open");
    expect(screen.getByText(/context deadline exceeded/)).toBeInTheDocument();

    await user.click(screen.getByText("Technical details"));
    expect(details).toHaveAttribute("open");
    expect(screen.getByText(/context deadline exceeded/)).toBeVisible();
    expect(screen.getByText(/clickhouse_timeout/)).toBeVisible();

    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
    await expectNoSeriousOrCriticalAxeViolations(container);
  });

  it("LastUpdated uses a real timestamp and shows refetching state", async () => {
    const timestamp = Date.UTC(2026, 11, 16, 12, 30, 0);
    const { container, rerender } = render(<LastUpdated updatedAt={timestamp} />);
    expect(screen.getByText(/Last updated:/)).toBeVisible();
    const time = container.querySelector("time");
    expect(time).toHaveAttribute("dateTime", "2026-12-16T12:30:00.000Z");
    expect(screen.queryByText(/Refreshing/)).not.toBeInTheDocument();

    rerender(<LastUpdated updatedAt={timestamp} isFetching />);
    expect(screen.getByText("Refreshing…")).toBeVisible();
    await expectNoSeriousOrCriticalAxeViolations(container);

    rerender(<LastUpdated updatedAt={null} />);
    expect(screen.getByText("Not updated yet")).toBeVisible();
  });
});
