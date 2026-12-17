import { useCallback, useSyncExternalStore } from "react";
import { useIsFetching, useQueryClient } from "@tanstack/react-query";

export interface LastUpdatedState {
  /** Latest real TanStack Query dataUpdatedAt across cached queries, or null. */
  lastUpdatedAt: number | null;
  /** True while at least one TanStack query is fetching. */
  isRefreshing: boolean;
}

/**
 * Reads real cache timestamps and fetching state so shell freshness indicators
 * never fabricate "now" timestamps.
 */
export function useLastUpdated(): LastUpdatedState {
  const queryClient = useQueryClient();
  const fetchingCount = useIsFetching();

  const subscribe = useCallback(
    (notify: () => void) => queryClient.getQueryCache().subscribe(notify),
    [queryClient],
  );

  const getSnapshot = useCallback((): number | null => {
    let latest = 0;
    for (const query of queryClient.getQueryCache().getAll()) {
      const updatedAt = query.state.dataUpdatedAt;
      if (typeof updatedAt === "number" && updatedAt > latest) latest = updatedAt;
    }
    return latest > 0 ? latest : null;
  }, [queryClient]);

  const lastUpdatedAt = useSyncExternalStore(subscribe, getSnapshot, () => null);

  return {
    lastUpdatedAt,
    isRefreshing: fetchingCount > 0,
  };
}
