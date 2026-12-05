"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { dashboardPath, type PublicUser } from "@/lib/auth/contracts";
import Logo from "@/components/landing-v2/logo";
import ThemeToggle from "@/components/landing-v2/theme-toggle";
import styles from "./shell.module.css";

const EASE = [0.22, 1, 0.36, 1] as const;

/** Same destinations and visibility rules as the old sidebar, in a slim top bar. */
export default function TopBar({ user, picture }: { user: PublicUser; picture: string | null }) {
  const pathname = usePathname();
  const reduce = useReducedMotion();
  const home = dashboardPath(user);
  const isStaff = user.memberships.length > 0 || user.platformRole === "ADMIN";
  const role = user.platformRole === "ADMIN" ? "Platform administrator" : user.memberships.length ? "Recruiter" : "Candidate";
  const initials = user.name.trim().split(/\s+/).map((part) => part[0]).join("").slice(0, 2).toUpperCase();

  const items = [
    { href: home, label: home === "/admin" ? "Administration" : home === "/recruiter" ? "Recruiter" : "Candidate", visible: true, match: (p: string) => p === home || (home === "/candidate" && p.startsWith("/candidate/")) },
    { href: "/recruiter/assessments", label: "Assessments", visible: isStaff, match: (p: string) => p.startsWith("/recruiter/assessments") },
    { href: "/candidate", label: "Candidate", visible: home !== "/candidate", match: (p: string) => p.startsWith("/candidate") },
    { href: "/recruiter", label: "Recruiter", visible: user.memberships.length > 0 && home !== "/recruiter", match: (p: string) => p === "/recruiter" },
    { href: "/practice", label: "Practice", visible: true, match: (p: string) => p === "/practice" || p.startsWith("/practice/") },
    { href: "/settings", label: "Settings", visible: true, match: (p: string) => p === "/settings" },
  ].filter((item) => item.visible);

  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (!menuRef.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDown); window.removeEventListener("keydown", onKey); };
  }, [open]);

  async function logout() {
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/auth/logout", { method: "POST" });
      if (!response.ok) throw new Error();
      window.location.assign("/login");
    } catch { setError("Sign-out failed. Please retry."); setBusy(false); }
  }

  const links = (id: string) => (
    <nav className={styles.nav} aria-label="Workspace navigation">
      {items.map((item) => {
        const active = item.match(pathname);
        return (
          <Link key={item.href} href={item.href} className={styles.link} data-active={active} aria-current={active ? "page" : undefined}>
            {active && <motion.span layoutId={`shell-pill-${id}`} className={styles.pill} transition={{ type: "spring", stiffness: 420, damping: 36 }} />}
            <span className={styles.linkLabel}>{item.label}</span>
          </Link>
        );
      })}
    </nav>
  );

  return (
    <header className={styles.bar}>
      <div className={styles.barInner}>
        <Link href={home} className={styles.brand} aria-label="CodeBench home"><Logo size={30} animate={false} /></Link>
        <div className={styles.navDesktop}>{links("desktop")}</div>

        <div className={styles.actions}>
          <ThemeToggle />
          <div className={styles.userWrap} ref={menuRef}>
            <button type="button" className={styles.avatarBtn} aria-haspopup="menu" aria-expanded={open}
              aria-label="Account menu" onClick={() => setOpen((o) => !o)}>
              {picture ? <img src={picture} alt="" /> : <span>{initials}</span>}
            </button>
            <AnimatePresence>
              {open && (
                <motion.div className={styles.menu} role="menu"
                  initial={reduce ? false : { opacity: 0, y: -8, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.2, ease: EASE }}>
                  <div className={styles.menuHead}><b>{user.name}</b><span>{user.email}</span><em>{role}</em></div>
                  <Link href="/settings" role="menuitem" className={styles.menuItem} onClick={() => setOpen(false)}>Settings</Link>
                  <button type="button" role="menuitem" className={styles.menuItem} onClick={logout} disabled={busy}>
                    {busy ? "Signing out…" : "Sign out"}
                  </button>
                  {error && <p className={styles.menuError} role="alert">{error}</p>}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
      </div>
      <div className={styles.navMobile}>{links("mobile")}</div>
    </header>
  );
}
