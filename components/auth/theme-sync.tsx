"use client";

import { useLayoutEffect } from "react";

export default function ThemeSync() {
  useLayoutEffect(() => {
    function applyTheme(value: string | null) {
      const theme = value === "light" ? "light" : value === "dark" ? "dark" : null;
      if (!theme) return;
      document.documentElement.dataset.theme = theme;
      window.dispatchEvent(new Event("codebench-theme-change"));
    }

    applyTheme(window.localStorage.getItem("codebench-theme"));
    function onStorage(event: StorageEvent) {
      if (event.key === "codebench-theme") applyTheme(event.newValue);
    }
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  return null;
}
