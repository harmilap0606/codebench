"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { CONTACT_EMAIL } from "@/components/landing-v2/contact-config";
import { BrandMark } from "@/components/landing-v2/logo";
import styles from "./footer.module.css";

export default function Footer() {
  const [theme, setTheme] = useState<"light" | "dark">("light");

  useEffect(() => {
    const sync = () => {
      const current = document.documentElement.getAttribute("data-theme");
      if (current === "dark" || current === "light") {
        setTheme(current);
      }
    };
    sync();
    window.addEventListener("codebench-theme-change", sync);
    return () => window.removeEventListener("codebench-theme-change", sync);
  }, []);

  function toggleTheme() {
    const next = theme === "dark" ? "light" : "dark";
    setTheme(next);
    document.documentElement.setAttribute("data-theme", next);
    try {
      localStorage.setItem("codebench-theme", next);
    } catch {
      // Ignore storage failures in restricted contexts
    }
    window.dispatchEvent(new Event("codebench-theme-change"));
  }

  return (
    <>
      <section className={styles.ctaBand}>
        <div className={styles.ctaInner}>
          <p className={styles.ctaKicker}>GET STARTED</p>
          <h2 className={styles.ctaTitle}>WRITE CODE THAT SPEAKS FOR ITSELF</h2>
          <p className={styles.ctaSub}>
            Start practicing in the browser IDE right now, or create an account to build your team&rsquo;s next technical assessment.
          </p>

          <div className={styles.ctaActions}>
            <Link href="/register" className={styles.ctaPrimary}>
              Create Free Account
            </Link>
            <Link href="/practice" className={styles.ctaSecondary}>
              <span>Open Practice IDE</span>
              <span aria-hidden="true">&gt;</span>
            </Link>
          </div>
        </div>
      </section>

      <footer className={styles.footer}>
        <div className={styles.footerInner}>
          <div className={styles.footerTop}>
            <div>
              <Link href="/" className={styles.brandMark}>
                <BrandMark size={22} animate={false} />
                <span className={styles.brandText}>CODEBENCH</span>
              </Link>
              <p className={styles.brandDesc}>
                A focused platform for engineering practice, timed assessments, and deterministic technical hiring.
              </p>
            </div>

            <nav className={styles.col} aria-label="Explore">
              <span className={styles.colTitle}>EXPLORE</span>
              <a href="#journey" className={styles.colLink}>Workflow</a>
              <a href="#capabilities" className={styles.colLink}>Capabilities</a>
              <a href="#faq" className={styles.colLink}>FAQ</a>
              <a href="#contact" className={styles.colLink}>Contact</a>
            </nav>

            <nav className={styles.col} aria-label="Workspace">
              <span className={styles.colTitle}>WORKSPACE</span>
              <Link href="/theme-preview" className={styles.colLink}>Workspace Preview</Link>
              <Link href="/practice" className={styles.colLink}>Practice IDE</Link>
              <Link href="/register" className={styles.colLink}>Create account</Link>
              <Link href="/login" className={styles.colLink}>Sign in</Link>
            </nav>

            <div className={styles.col}>
              <span className={styles.colTitle}>DISPLAY</span>
              <button type="button" className={styles.utilBtn} onClick={toggleTheme}>
                Switch to {theme === "dark" ? "light" : "dark"} theme
              </button>
            </div>
          </div>

          <div className={styles.footerBottom}>
            <span>© {new Date().getFullYear()} CodeBench</span>
            <a href={`mailto:${CONTACT_EMAIL}`} className={styles.colLink}>
              {CONTACT_EMAIL}
            </a>
          </div>
        </div>
      </footer>
    </>
  );
}
