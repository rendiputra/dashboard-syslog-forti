import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { describe, expect, it } from "vitest";
import { useLastUpdated } from "./useLastUpdated";

function createWrapper(client: QueryClient) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  };
}

describe("useLastUpdated", () => {
  it("reads real dataUpdatedAt from the query cache and tracks fetching state", async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { result } = renderHook(() => useLastUpdated(), { wrapper: createWrapper(client) });
    expect(result.current.lastUpdatedAt).toBeNull();
    expect(result.current.isRefreshing).toBe(false);

    act(() => {
      client.setQueryData(["demo"], { ok: true });
    });
    expect(result.current.lastUpdatedAt).toBeGreaterThan(0);
    expect(result.current.lastUpdatedAt).not.toBeNull();

    let resolvePending: (value: { ok: boolean }) => void = () => undefined;
    const pending = new Promise<{ ok: boolean }>((resolve) => {
      resolvePending = resolve;
    });
    const fetchPromise = client.fetchQuery({ queryKey: ["pending"], queryFn: () => pending });
    await waitFor(() => expect(result.current.isRefreshing).toBe(true));

    resolvePending({ ok: true });
    await act(async () => {
      await fetchPromise;
    });
    await waitFor(() => expect(result.current.isRefreshing).toBe(false));
  });
});
