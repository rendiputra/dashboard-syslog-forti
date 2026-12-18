import { act, renderHook } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router";
import type { ReactNode } from "react";
import { describe, expect, it } from "vitest";
import { useGlobalFilters } from "./useGlobalFilters";

function wrapperWith(initial: string) {
  const query = initial ? `?${initial}` : "";
  return function Wrapper({ children }: { children: ReactNode }) {
    return <MemoryRouter initialEntries={[`/${query}`]}>{children}</MemoryRouter>;
  };
}

function wrapperAt(initialPath: string) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return <MemoryRouter initialEntries={[initialPath]}>{children}</MemoryRouter>;
  };
}

function useFiltersAndLocation() {
  return { filters: useGlobalFilters(), location: useLocation() };
}


describe("useGlobalFilters (sliding window)", () => {
  it("preset aktif: URL hanya ?range=, from/to dihitung dinamis dan bergeser", () => {
    const { result } = renderHook(() => useGlobalFilters(), {
      wrapper: wrapperWith("range=24h"),
    });
    const f = result.current;
    expect(f.rangePreset).toBe("24h");
    expect(f.isPreset).toBe(true);
    // from/to are computed (not from URL): to ≈ now, from = to - 24 hours.
    const span = new Date(f.to).getTime() - new Date(f.from).getTime();
    expect(span).toBe(24 * 60 * 60 * 1000);
    // Default refresh = Off (0); preset honors the control, custom pauses it.
    expect(f.refreshSeconds).toBe(0);
    expect(f.effectiveRefreshSeconds).toBe(0);
  });

  it("bare URL behaves as default 24h preset and allows auto-refresh", () => {
    const { result } = renderHook(() => useGlobalFilters(), {
      wrapper: wrapperAt("/traffic?refresh=60"),
    });
    expect(result.current.rangePreset).toBe("24h");
    expect(result.current.isPreset).toBe(true);
    expect(result.current.refreshSeconds).toBe(60);
    expect(result.current.effectiveRefreshSeconds).toBe(60);
    const span = new Date(result.current.to).getTime() - new Date(result.current.from).getTime();
    expect(span).toBe(24 * 60 * 60 * 1000);
  });

  it("custom: URL menyimpan from/to, range hilang, auto-refresh dipause", () => {
    const from = "2026-12-12T00:00:00.000Z";
    const to = "2026-12-12T01:00:00.000Z";
    const { result } = renderHook(() => useGlobalFilters(), {
      wrapper: wrapperWith(`from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}&refresh=60`),
    });
    expect(result.current.isPreset).toBe(false);
    expect(result.current.from).toBe(from);
    expect(result.current.to).toBe(to);
    // In custom mode, effective refresh is 0 (paused) regardless of control.
    expect(result.current.refreshSeconds).toBe(60);
    expect(result.current.effectiveRefreshSeconds).toBe(0);
  });

  it("cascading reset: ganti site me-reset devid+vd; ganti devid me-reset vd", () => {
    const { result } = renderHook(() => useGlobalFilters(), {
      wrapper: wrapperWith("range=1h&site=Jakarta&devid=FG01&vd=root"),
    });
    act(() => result.current.setSite("Surabaya"));
    expect(result.current.site).toBe("Surabaya");
    expect(result.current.devid).toBe("");
    expect(result.current.vd).toBe("");

    act(() => result.current.setDevid("FG02"));
    act(() => result.current.setVd("vdom1"));
    expect(result.current.vd).toBe("vdom1");
    act(() => result.current.setDevid("FG03"));
    expect(result.current.devid).toBe("FG03");
    expect(result.current.vd).toBe("");
  });

  it("setPreset menghapus from/to dari URL; setCustomRange menghapus range", () => {
    const { result } = renderHook(() => useGlobalFilters(), {
      wrapper: wrapperWith("from=2026-12-12T00:00:00.000Z&to=2026-12-12T01:00:00.000Z&devid=FG01"),
    });
    act(() => result.current.setPreset("6h"));
    expect(result.current.rangePreset).toBe("6h");
    expect(result.current.isPreset).toBe(true);
    expect(result.current.devid).toBe("FG01"); // other filters preserved

    act(() =>
      result.current.setCustomRange("2026-12-13T00:00:00.000Z", "2026-12-13T02:00:00.000Z"),
    );
    expect(result.current.isPreset).toBe(false);
    expect(result.current.rangePreset).toBeNull();
    expect(result.current.from).toBe("2026-12-13T00:00:00.000Z");
  });

  it("view default: /executive and explicit ?view=exec|eng with URL persistence", () => {
    const defaultExecutive = renderHook(() => useGlobalFilters(), {
      wrapper: wrapperAt("/executive"),
    });
    expect(defaultExecutive.result.current.view).toBe("exec");
    expect(defaultExecutive.result.current.rangePreset).toBe("24h");
    defaultExecutive.unmount();

    const defaultEngineer = renderHook(() => useGlobalFilters(), {
      wrapper: wrapperAt("/traffic"),
    });
    expect(defaultEngineer.result.current.view).toBe("eng");
    defaultEngineer.unmount();

    const explicit = renderHook(() => useGlobalFilters(), {
      wrapper: wrapperAt("/traffic?range=6h&devid=FGT-01&view=exec"),
    });
    expect(explicit.result.current.view).toBe("exec");
    expect(explicit.result.current.rangePreset).toBe("6h");
    expect(explicit.result.current.devid).toBe("FGT-01");
    explicit.unmount();
  });

  it("setView shares/restores via URL and preserves existing filters", () => {
    const { result } = renderHook(() => useFiltersAndLocation(), {
      wrapper: wrapperAt("/traffic?range=6h&devid=FGT-01&view=eng"),
    });
    expect(result.current.filters.view).toBe("eng");
    act(() => result.current.filters.setView("exec"));
    expect(result.current.filters.view).toBe("exec");
    const search = result.current.location.search;
    expect(search).toContain("view=exec");
    expect(search).toContain("range=6h");
    expect(search).toContain("devid=FGT-01");
  });
});
