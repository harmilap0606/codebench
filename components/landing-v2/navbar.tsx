"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import Logo from "./logo";
import PillButton from "./pill-button";
import ThemeToggle from "./theme-toggle";
import styles from "./navbar.module.css";

const MENU = [
  { label: "How it works", href: "#how" },
  { label: "Features", href: "#features" },
  { label: "FAQ", href: "#faq" },
  { label: "Contact", href: "#contact" },
  { label: "Practice IDE", href: "/practice" },
];

/**
 * Lemonade-style header: hamburger left, centered logo, actions right.
 * - Thin bar gets a border + blur after you scroll
 * - Hamburger lines morph into an X
 * - Menu is a full-screen sheet that wipes down; links stagger in
 */
export default function Navbar() {
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const reduce = useReducedMotion();

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => { document.body.style.overflow = ""; window.removeEventListener("keydown", onKey); };
  }, [open]);

  const line = { transition: { duration: 0.3, ease: [0.22, 1, 0.36, 1] as const } };

  return (
    <>
      <motion.header className={styles.bar} data-scrolled={scrolled || open}
        initial={reduce ? false : { y: -64, opacity: 0 }} animate={{ y: 0, opacity: 1 }}
        transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}>
        <button type="button" className={styles.burger} aria-label={open ? "Close menu" : "Open menu"}
          aria-expanded={open} onClick={() => setOpen((o) => !o)}>
          <motion.span className={styles.line} animate={open ? { y: 4, rotate: 45 } : { y: -4, rotate: 0 }} {...line} />
          <motion.span className={styles.line} animate={open ? { y: -4, rotate: -45 } : { y: 4, rotate: 0 }} {...line} />
        </button>

        <Link href="/" className={styles.brand} aria-label="CodeBench home" onClick={() => setOpen(false)}>
          <Logo size={30} />
        </Link>

        <div className={styles.actions}>
          <ThemeToggle />
          <Link href="/login" className={styles.signin}>Sign in</Link>
          <PillButton href="/register" variant="dark">Get started</PillButton>
        </div>
      </motion.header>

      <AnimatePresence>
        {open && (
          <motion.nav className={styles.sheet} aria-label="Menu"
            initial={{ clipPath: "inset(0 0 100% 0)" }} animate={{ clipPath: "inset(0 0 0% 0)" }}
            exit={{ clipPath: "inset(0 0 100% 0)" }}
            transition={{ duration: reduce ? 0 : 0.55, ease: [0.76, 0, 0.24, 1] }}>
            <ul className={styles.list}>
              {MENU.map((item, i) => (
                <motion.li key={item.label}
                  initial={reduce ? false : { y: 40, opacity: 0 }} animate={{ y: 0, opacity: 1 }}
                  transition={{ delay: reduce ? 0 : 0.25 + i * 0.06, duration: 0.5, ease: [0.22, 1, 0.36, 1] }}>
                  <Link href={item.href} className={styles.item} onClick={() => setOpen(false)}>
                    <span className={styles.num}>0{i + 1}</span>
                    <span>{item.label}</span>
                  </Link>
                </motion.li>
              ))}
            </ul>
          </motion.nav>
        )}
      </AnimatePresence>
    </>
  );
}
