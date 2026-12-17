import { useCallback, useSyncExternalStore } from "react";

/** Subscribe to a CSS media query with a desktop-safe SSR/test fallback. */
export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (notify: () => void) => {
      if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
        return () => undefined;
      }
      const mediaQuery = window.matchMedia(query);
      if (typeof mediaQuery.addEventListener === "function") {
        mediaQuery.addEventListener("change", notify);
        return () => mediaQuery.removeEventListener("change", notify);
      }
      return () => undefined;
    },
    [query],
  );

  const getSnapshot = useCallback(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
      return false;
    }
    return window.matchMedia(query).matches;
  }, [query]);

  return useSyncExternalStore(subscribe, getSnapshot, () => false);
}
