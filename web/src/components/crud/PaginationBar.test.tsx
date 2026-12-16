import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { PaginationBar } from "./PaginationBar";

describe("PaginationBar (D7)", () => {
  it("enables Next only when returned rows equal the limit", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const { rerender } = render(
      <PaginationBar rowsReturned={50} limit={50} offset={0} onOffsetChange={onChange} />,
    );
    expect(screen.getByRole("button", { name: /next page/i })).toBeEnabled();

    await user.click(screen.getByRole("button", { name: /next page/i }));
    expect(onChange).toHaveBeenCalledWith(50);

    rerender(<PaginationBar rowsReturned={49} limit={50} offset={50} onOffsetChange={onChange} />);
    expect(screen.getByRole("button", { name: /next page/i })).toBeDisabled();
    expect(screen.getByRole("button", { name: /previous page/i })).toBeEnabled();
  });
});
