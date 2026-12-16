import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Sheet, SheetContent, SheetTrigger } from "@/components/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Toaster, ToastProvider, useToast } from "@/components/ui/toast";
import { expectNoSeriousOrCriticalAxeViolations } from "@/test/a11y";

function ToastHarness() {
  const { toast } = useToast();
  return (
    <div>
      <Button
        type="button"
        onClick={() => toast({ title: "Alert rule saved", description: "Changes are live." })}
      >
        Show toast
      </Button>
      <Toaster />
    </div>
  );
}

describe("UI primitives", () => {
  it("Button exposes loading/disabled states, 44px target and focus ring", async () => {
    const onClick = vi.fn();
    const { container } = render(
      <div>
        <Button type="button" isLoading onClick={onClick}>
          Save changes
        </Button>
        <Button type="button" disabled>
          Disabled action
        </Button>
        <Button type="button" variant="destructive">
          Delete rule
        </Button>
      </div>,
    );

    const loading = screen.getByRole("button", { name: "Save changes" });
    expect(loading).toBeDisabled();
    expect(loading).toHaveAttribute("aria-busy", "true");
    expect(loading).toHaveClass("min-h-11", "min-w-11", "focus-visible:ring-2", "focus-visible:ring-ring");
    await userEvent.setup().click(loading);
    expect(onClick).not.toHaveBeenCalled();

    expect(screen.getByRole("button", { name: "Disabled action" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Delete rule" })).toHaveClass(
      "bg-destructive",
      "text-destructive-foreground",
    );
    await expectNoSeriousOrCriticalAxeViolations(container);
  });

  it("Checkbox keeps a 16px visual box inside a 44px target and toggles", async () => {
    const user = userEvent.setup();
    const { container } = render(
      <div className="flex items-center gap-2">
        <Checkbox id="zero-hit" aria-label="Show zero-hit policies" />
        <Label htmlFor="zero-hit">Show zero-hit policies</Label>
      </div>,
    );
    const checkbox = screen.getByRole("checkbox", { name: "Show zero-hit policies" });
    expect(checkbox).toHaveClass("h-11", "w-11");
    expect(checkbox).not.toBeChecked();
    await user.click(checkbox);
    expect(checkbox).toBeChecked();
    await expectNoSeriousOrCriticalAxeViolations(container);
  });

  it("Input enforces base size, invalid state and labelling", async () => {
    const { container } = render(
      <div className="space-y-2">
        <Label htmlFor="source-ip">Source IP</Label>
        <Input id="source-ip" aria-invalid="true" defaultValue="bad-ip" />
      </div>,
    );
    const input = screen.getByLabelText("Source IP");
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(input).toHaveClass("min-h-11", "text-base", "aria-[invalid=true]:border-danger-border");
    await expectNoSeriousOrCriticalAxeViolations(container);
  });

  it("Tabs switches panels and exposes selected state", async () => {
    const user = userEvent.setup();
    const { container } = render(
      <Tabs defaultValue="overview">
        <TabsList>
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="details">Details</TabsTrigger>
        </TabsList>
        <TabsContent value="overview">Overview panel</TabsContent>
        <TabsContent value="details">Details panel</TabsContent>
      </Tabs>,
    );
    expect(screen.getByRole("tab", { name: "Overview" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByText("Overview panel")).toBeVisible();
    await user.click(screen.getByRole("tab", { name: "Details" }));
    expect(screen.getByRole("tab", { name: "Details" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByText("Details panel")).toBeVisible();
    await expectNoSeriousOrCriticalAxeViolations(container);
  });

  it("Sheet opens and closes with a labelled dialog", async () => {
    const user = userEvent.setup();
    const { container } = render(
      <Sheet>
        <SheetTrigger asChild>
          <Button type="button" variant="outline">Open filter panel</Button>
        </SheetTrigger>
        <SheetContent title="Filter panel" description="Narrow the global filters.">
          <p>Sheet content</p>
        </SheetContent>
      </Sheet>,
    );

    await user.click(screen.getByRole("button", { name: "Open filter panel" }));
    const dialog = await screen.findByRole("dialog", { name: "Filter panel" });
    expect(within(dialog).getByText("Sheet content")).toBeVisible();
    expect(within(dialog).getByRole("button", { name: "Close panel" })).toHaveClass("min-h-11");
    await expectNoSeriousOrCriticalAxeViolations(document.body);

    await user.click(within(dialog).getByRole("button", { name: "Close panel" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Filter panel" })).not.toBeInTheDocument());
    await expectNoSeriousOrCriticalAxeViolations(container);
  });

  it("Toast provider renders an accessible toast and dismisses it", async () => {
    const user = userEvent.setup();
    const { container } = render(
      <ToastProvider>
        <ToastHarness />
      </ToastProvider>,
    );
    await user.click(screen.getByRole("button", { name: "Show toast" }));
    expect(await screen.findByText("Alert rule saved")).toBeInTheDocument();
    expect(screen.getByText("Changes are live.")).toBeInTheDocument();
    const dismiss = screen.getByRole("button", { name: "Dismiss notification" });
    expect(dismiss).toHaveClass("min-h-11", "min-w-11");
    await expectNoSeriousOrCriticalAxeViolations(document.body);

    await user.click(dismiss);
    await waitFor(() => expect(screen.queryByText("Alert rule saved")).not.toBeInTheDocument());
    await expectNoSeriousOrCriticalAxeViolations(container);
  });
});
