"use client";

import { useEffect, useState } from "react";
import styles from "./theme-toggle.module.css";

const KEY = "codebench-theme";

function apply(theme: "light" | "dark") {
  document.documentElement.dataset.theme = theme;
  try { window.localStorage.setItem(KEY, theme); } catch {}
  window.dispatchEvent(new Event("codebench-theme-change"));
}

/** Renders only after mount to avoid server/client aria-label mismatch. */
export default function ThemeToggle() {
  const [theme, setTheme] = useState<"light" | "dark" | null>(null);

  useEffect(() => {
    let saved: string | null = null;
    try { saved = window.localStorage.getItem(KEY); } catch {}
    const initial = saved === "dark" ? "dark" : "light";
    document.documentElement.dataset.theme = initial;
    setTheme(initial);
  }, []);

  // Don't render until we know the real theme — prevents hydration mismatch
  if (theme === null) return <span className={styles.togglePlaceholder} aria-hidden="true" />;

  const next = theme === "light" ? "dark" : "light";
  return (
    <button type="button" className={styles.toggle} aria-label={`Switch to ${next} theme`}
      onClick={() => { apply(next); setTheme(next); }}>
      <span className={styles.icon} data-theme-state={theme} aria-hidden="true">
        {theme === "light" ? (
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>
        ) : (
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>
        )}
      </span>
    </button>
  );
}
