import { act, renderHook } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import type { ReactNode } from "react";
import { describe, expect, it } from "vitest";
import { useGlobalFilters } from "./useGlobalFilters";

function wrapperWith(initial: string) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return <MemoryRouter initialEntries={[`/${initial ? `?${initial}` : ""}`]}>{children}</MemoryRouter>;
  };
}

describe("useGlobalFilters (sliding window)", () => {
  it("preset aktif: URL hanya ?range=, from/to dihitung dinamis dan bergeser", () => {
    const { result } = renderHook(() => useGlobalFilters(), {
      wrapper: wrapperWith("range=24h"),
    });
    const f = result.current;
    expect(f.rangePreset).toBe("24h");
    expect(f.isPreset).toBe(true);
    // from/to terhitung (bukan dari URL): to ≈ sekarang, from = to - 24 jam.
    const span = new Date(f.to).getTime() - new Date(f.from).getTime();
    expect(span).toBe(24 * 60 * 60 * 1000);
    // Default refresh = Off (0); preset menghormati pilihan kontrol, custom mem-pause.
    expect(f.refreshSeconds).toBe(0);
    expect(f.effectiveRefreshSeconds).toBe(0);
  });

  it("custom: URL menyimpan from/to, range hilang, auto-refresh dipause", () => {
    const from = "2026-12-12T00:00:00.000Z";
    const to = "2026-12-12T01:00:00.000Z";
    const { result } = renderHook(() => useGlobalFilters(), {
      wrapper: wrapperWith(`from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`),
    });
    expect(result.current.isPreset).toBe(false);
    expect(result.current.from).toBe(from);
    expect(result.current.to).toBe(to);
    // Pada mode custom, refresh efektif adalah 0 (pause) terlepas pilihan kontrol.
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
    expect(result.current.devid).toBe("FG01"); // filter lain dipertahankan

    act(() =>
      result.current.setCustomRange("2026-12-13T00:00:00.000Z", "2026-12-13T02:00:00.000Z"),
    );
    expect(result.current.isPreset).toBe(false);
    expect(result.current.rangePreset).toBeNull();
    expect(result.current.from).toBe("2026-12-13T00:00:00.000Z");
  });
});
