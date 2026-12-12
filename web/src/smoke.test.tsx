import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import App from "./App";

describe("smoke", () => {
  it("renders app shell title", () => {
    render(<App />);
    expect(screen.getByText(/FortiGate Syslog/i)).toBeInTheDocument();
  });
});
