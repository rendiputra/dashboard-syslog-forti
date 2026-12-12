import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

/** Dua tema bernama (revisi C5): terang untuk boardroom, gelap untuk NOC. */
export type ThemeName = "boardroom-light" | "noc-dark";

const STORAGE_KEY = "fgt-theme";

interface ThemeContextValue {
  theme: ThemeName;
  setTheme: (t: ThemeName) => void;
  toggle: () => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

function initialTheme(): ThemeName {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === "boardroom-light" || saved === "noc-dark") return saved;
  } catch {
    /* storage tidak tersedia */
  }
  if (typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(prefers-color-scheme: dark)").matches) {
    return "noc-dark";
  }
  return "boardroom-light";
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<ThemeName>(() => initialTheme());

  useEffect(() => {
    const root = document.documentElement;
    if (theme === "noc-dark") root.classList.add("dark");
    else root.classList.remove("dark");
    try {
      root.style.colorScheme = theme === "noc-dark" ? "dark" : "light";
      localStorage.setItem(STORAGE_KEY, theme);
    } catch {
      /* abaikan */
    }
  }, [theme]);

  const setTheme = useCallback((t: ThemeName) => setThemeState(t), []);
  const toggle = useCallback(() => {
    setThemeState((prev) => (prev === "noc-dark" ? "boardroom-light" : "noc-dark"));
  }, []);

  const value = useMemo<ThemeContextValue>(() => ({ theme, setTheme, toggle }), [theme, setTheme, toggle]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error("useTheme harus dipakai di dalam ThemeProvider");
  return ctx;
}
