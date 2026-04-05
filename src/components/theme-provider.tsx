"use client";

import { createContext, useContext, useSyncExternalStore, useCallback } from "react";

type Theme = "light" | "dark" | "system";

interface ThemeContextValue {
  theme: Theme;
  setTheme: (t: Theme) => void;
  resolved: "light" | "dark";
}

const ThemeContext = createContext<ThemeContextValue>({
  theme: "system",
  setTheme: () => {},
  resolved: "dark",
});

export function useTheme() {
  return useContext(ThemeContext);
}

function getSystemTheme(): "light" | "dark" {
  if (typeof window === "undefined") return "dark";
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

function getStoredTheme(): Theme {
  if (typeof window === "undefined") return "system";
  const stored = localStorage.getItem("cleancsv-theme");
  if (stored === "light" || stored === "dark" || stored === "system") return stored;
  return "system";
}

function resolve(theme: Theme): "light" | "dark" {
  return theme === "system" ? getSystemTheme() : theme;
}

function applyClass(resolved: "light" | "dark") {
  document.documentElement.classList.toggle("dark", resolved === "dark");
}

let listeners: Array<() => void> = [];
let currentSnapshot = { theme: "system" as Theme, resolved: "dark" as "light" | "dark" };

function initSnapshot() {
  if (typeof window === "undefined") return;
  const theme = getStoredTheme();
  const r = resolve(theme);
  currentSnapshot = { theme, resolved: r };
  applyClass(r);
}

function subscribe(listener: () => void) {
  listeners.push(listener);

  const mq = window.matchMedia("(prefers-color-scheme: dark)");
  const onMediaChange = () => {
    if (currentSnapshot.theme === "system") {
      const r = getSystemTheme();
      currentSnapshot = { ...currentSnapshot, resolved: r };
      applyClass(r);
      listeners.forEach((l) => l());
    }
  };
  mq.addEventListener("change", onMediaChange);

  return () => {
    listeners = listeners.filter((l) => l !== listener);
    mq.removeEventListener("change", onMediaChange);
  };
}

function getSnapshot() {
  return currentSnapshot;
}

const SERVER_SNAPSHOT = { theme: "system" as Theme, resolved: "dark" as "light" | "dark" };

function getServerSnapshot() {
  return SERVER_SNAPSHOT;
}

if (typeof window !== "undefined") {
  initSnapshot();
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const snapshot = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  const setTheme = useCallback((t: Theme) => {
    localStorage.setItem("cleancsv-theme", t);
    const r = resolve(t);
    currentSnapshot = { theme: t, resolved: r };
    applyClass(r);
    listeners.forEach((l) => l());
  }, []);

  return (
    <ThemeContext.Provider value={{ theme: snapshot.theme, setTheme, resolved: snapshot.resolved }}>
      {children}
    </ThemeContext.Provider>
  );
}
