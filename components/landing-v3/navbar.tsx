"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion, useScroll, useSpring } from "framer-motion";
import { BrandMark } from "@/components/landing-v2/logo";
import styles from "./navbar.module.css";

const LINKS = [
  { label: "Journey", href: "#journey" },
  { label: "Material Lab", href: "#material-lab" },
  { label: "Capabilities", href: "#capabilities" },
  { label: "FAQ", href: "#faq" },
  { label: "Sign in", href: "/login" },
];

export default function Navbar() {
  const [scrolled, setScrolled] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [theme, setTheme] = useState<"light" | "dark" | null>(null);
  const { scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, { stiffness: 180, damping: 32, restDelta: 0.001 });

  useEffect(() => {
    const syncTheme = () => {
      const attr = document.documentElement.getAttribute("data-theme");
      if (attr === "dark" || attr === "light") {
        setTheme(attr);
        return;
      }
      try {
        const saved = window.localStorage.getItem("codebench-theme");
        setTheme(saved === "dark" ? "dark" : "light");
      } catch {
        setTheme("light");
      }
    };
    syncTheme();
    window.addEventListener("codebench-theme-change", syncTheme);
    return () => window.removeEventListener("codebench-theme-change", syncTheme);
  }, []);

  function toggleTheme() {
    const next = theme === "dark" ? "light" : "dark";
    setTheme(next);
    document.documentElement.setAttribute("data-theme", next);
    try {
      window.localStorage.setItem("codebench-theme", next);
    } catch {
      // Ignore storage errors
    }
    window.dispatchEvent(new Event("codebench-theme-change"));
  }

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuOpen(false);
    };
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [menuOpen]);

  return (
    <>
      <header className={`${styles.header} ${scrolled || menuOpen ? styles.headerScrolled : ""}`}>
        <div className={styles.inner}>
          {/* Zone 1: Architectural brand mark + steady wordmark */}
          <Link href="/" className={styles.brand} onClick={() => setMenuOpen(false)}>
            <BrandMark size={28} animate={false} />
            <span>
              C<span className={styles.brandO}>o</span>deBench
            </span>
          </Link>

          {/* Zone 2: 5 concise single-line navigation links */}
          <nav className={styles.nav} aria-label="Primary">
            {LINKS.map((link) =>
              link.href.startsWith("#") ? (
                <a key={link.label} href={link.href} className={styles.navLink}>
                  {link.label}
                </a>
              ) : (
                <Link key={link.label} href={link.href} className={styles.navLink}>
                  {link.label}
                </Link>
              )
            )}
          </nav>

          {/* Zone 3: Theme toggle + primary CTA */}
          <div className={styles.actionZone}>
            {theme ? (
              <button
                type="button"
                className={styles.themeBtn}
                onClick={toggleTheme}
                aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}
                title={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}
              >
                {theme === "dark" ? (
                  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />
                  </svg>
                ) : (
                  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" aria-hidden="true">
                    <circle cx="12" cy="12" r="4" />
                    <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
                  </svg>
                )}
              </button>
            ) : (
              <span className={styles.themePlaceholder} aria-hidden="true" />
            )}
            <Link href="/register" className={styles.cta}>
              Start free
            </Link>
          </div>

          <div className={styles.mobileControls}>
            {theme && (
              <button
                type="button"
                className={styles.themeBtn}
                onClick={toggleTheme}
                aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}
              >
                {theme === "dark" ? (
                  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />
                  </svg>
                ) : (
                  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" aria-hidden="true">
                    <circle cx="12" cy="12" r="4" />
                    <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
                  </svg>
                )}
              </button>
            )}
            <button
              type="button"
              className={styles.menuToggle}
              aria-label={menuOpen ? "Close navigation menu" : "Open navigation menu"}
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((prev) => !prev)}
            >
              <span className={`${styles.barLine} ${menuOpen ? styles.barTopOpen : ""}`} />
              <span className={`${styles.barLine} ${menuOpen ? styles.barBotOpen : ""}`} />
            </button>
          </div>
        </div>

        <div className={styles.progressTrack} aria-hidden="true">
          <motion.div className={styles.progressFill} style={{ scaleX }} />
        </div>
      </header>

      <AnimatePresence>
        {menuOpen && (
          <motion.nav
            className={styles.mobileDrawer}
            aria-label="Mobile navigation"
            initial={{ opacity: 0, y: -12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -12 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
          >
            <ul className={styles.mobileList}>
              {LINKS.map((link, idx) => (
                <li key={link.label} className={styles.mobileItem}>
                  {link.href.startsWith("#") ? (
                    <a
                      href={link.href}
                      className={styles.mobileLink}
                      onClick={() => setMenuOpen(false)}
                    >
                      <span>{link.label}</span>
                      <span className={styles.mobileNum}>0{idx + 1}</span>
                    </a>
                  ) : (
                    <Link
                      href={link.href}
                      className={styles.mobileLink}
                      onClick={() => setMenuOpen(false)}
                    >
                      <span>{link.label}</span>
                      <span className={styles.mobileNum}>0{idx + 1}</span>
                    </Link>
                  )}
                </li>
              ))}
            </ul>

            <div className={styles.mobileCtaWrap}>
              <Link
                href="/register"
                className={styles.mobilePrimaryCta}
                onClick={() => setMenuOpen(false)}
              >
                Start free
              </Link>
            </div>
          </motion.nav>
        )}
      </AnimatePresence>
    </>
  );
}
