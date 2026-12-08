"use client";

import { useEffect, useState } from "react";
import styles from "./identity.module.css";

type Theme = "light" | "dark";

export default function AppearanceSettings() {
  const [theme, setTheme] = useState<Theme>("dark");

  useEffect(() => {
    const stored = window.localStorage.getItem("codebench-theme");
    const initial: Theme = stored === "light" ? "light" : "dark";
    document.documentElement.dataset.theme = initial;
    setTheme(initial);
  }, []);

  function selectTheme(nextTheme: Theme) {
    document.documentElement.dataset.theme = nextTheme;
    window.localStorage.setItem("codebench-theme", nextTheme);
    setTheme(nextTheme);
    window.dispatchEvent(new Event("codebench-theme-change"));
  }

  return <section className={styles.appearanceCard} aria-labelledby="appearance-title">
    <div>
      <h2 id="appearance-title">Color theme</h2>
      <p>Choose the appearance used across the landing page, workspace, and assessment screens.</p>
    </div>
    <div className={styles.themeOptions} role="group" aria-label="Color theme">
      <button type="button" className={theme === "light" ? styles.themeSelected : undefined} aria-pressed={theme === "light"} onClick={() => selectTheme("light")}>
        <span aria-hidden="true">☀</span> Light
      </button>
      <button type="button" className={theme === "dark" ? styles.themeSelected : undefined} aria-pressed={theme === "dark"} onClick={() => selectTheme("dark")}>
        <span aria-hidden="true">☾</span> Dark
      </button>
    </div>
  </section>;
}
