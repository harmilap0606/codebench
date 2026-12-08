"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { CONTACT_EMAIL } from "@/components/landing-v2/contact-config";
import { BrandMark } from "@/components/landing-v2/logo";
import styles from "./footer.module.css";

type Props = {
  onReplayIntro: () => void;
};

export default function Footer({ onReplayIntro }: Props) {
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
        <div className={styles.ctaGlow} aria-hidden="true" />
        <svg
          className={styles.ctaCurves}
          viewBox="0 0 1440 420"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <path
            d="M-60 320 C 260 180, 560 390, 880 220 C 1140 80, 1320 260, 1510 150"
            fill="none"
            stroke="rgba(34, 197, 139, 0.28)"
            strokeWidth="1.6"
          />
          <path
            d="M-80 110 C 240 240, 540 40, 910 190 C 1180 300, 1340 120, 1520 210"
            fill="none"
            stroke="rgba(243, 245, 242, 0.12)"
            strokeWidth="1.2"
            strokeDasharray="5 9"
          />
        </svg>
        <div className={styles.ctaInner}>
          <p className={styles.ctaKicker}>Get started today</p>
          <h2 className={styles.ctaTitle}>Write code that speaks for itself.</h2>
          <p className={styles.ctaSub}>
            Start practicing in the browser IDE right now, or create an account to build your
            team&rsquo;s next technical assessment.
          </p>

          <div className={styles.ctaActions}>
            <Link href="/register" className={styles.ctaPrimary}>
              <span>Create free account</span>
              <span aria-hidden="true">→</span>
            </Link>
            <Link href="/practice" className={styles.ctaSecondary}>
              Open Practice IDE
            </Link>
          </div>
        </div>
      </section>

      <footer className={styles.footer}>
        <div className={styles.footerInner}>
          <div className={styles.footerTop}>
            <div>
              <Link href="/" className={styles.brandMark}>
                <BrandMark size={26} animate={false} />
                <span>
                  C<span className={styles.brandO}>o</span>deBench
                </span>
              </Link>
              <p className={styles.brandDesc}>
                A focused platform for engineering practice, timed assessments, and deterministic
                technical hiring.
              </p>
            </div>

            <nav className={styles.col} aria-label="Explore">
              <span className={styles.colTitle}>Explore</span>
              <a href="#journey" className={styles.colLink}>Candidate journey</a>
              <a href="#material-lab" className={styles.colLink}>Material lab</a>
              <a href="#capabilities" className={styles.colLink}>Capabilities</a>
              <a href="#faq" className={styles.colLink}>FAQ</a>
            </nav>

            <nav className={styles.col} aria-label="Workspace">
              <span className={styles.colTitle}>Workspace</span>
              <Link href="/practice" className={styles.colLink}>Practice IDE</Link>
              <Link href="/register" className={styles.colLink}>Create account</Link>
              <Link href="/login" className={styles.colLink}>Sign in</Link>
              <a href="#contact" className={styles.colLink}>Contact</a>
            </nav>

            <div className={styles.col}>
              <span className={styles.colTitle}>Preferences</span>
              <button type="button" className={styles.utilBtn} onClick={toggleTheme}>
                Switch to {theme === "dark" ? "light" : "dark"} theme
              </button>
              <button type="button" className={styles.utilBtn} onClick={onReplayIntro}>
                Replay opening intro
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
