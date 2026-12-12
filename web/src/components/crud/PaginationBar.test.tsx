import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { PaginationBar } from "./PaginationBar";

describe("PaginationBar (D7)", () => {
  it("Berikutnya aktif hanya bila baris yang dikembalikan === limit", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const { rerender } = render(
      <PaginationBar rowsReturned={50} limit={50} offset={0} onOffsetChange={onChange} />,
    );
    expect(screen.getByRole("button", { name: /halaman berikutnya/i })).toBeEnabled();

    await user.click(screen.getByRole("button", { name: /halaman berikutnya/i }));
    expect(onChange).toHaveBeenCalledWith(50);

    rerender(<PaginationBar rowsReturned={49} limit={50} offset={50} onOffsetChange={onChange} />);
    expect(screen.getByRole("button", { name: /halaman berikutnya/i })).toBeDisabled();
    expect(screen.getByRole("button", { name: /halaman sebelumnya/i })).toBeEnabled();
  });
});
