"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { dashboardPath, type PublicUser } from "@/lib/auth/contracts";
import LogoutButton from "./logout-button";
import styles from "./identity.module.css";

export default function PortalNavigation({ user }: { user: PublicUser }) {
  const pathname = usePathname();
  const home = dashboardPath(user);
  const items = [
    {
      href: home,
      label: home === "/admin" ? "Administration" : home === "/recruiter" ? "Recruiter" : "Candidate",
      visible: true,
      match: (path: string) => path === home,
    },
    { href: "/recruiter/assessments", label: "Assessments", visible: user.memberships.length > 0 || user.platformRole === "ADMIN", match: (path: string) => path.startsWith("/recruiter/assessments") },
    { href: "/candidate", label: "Candidate", visible: home !== "/candidate", match: (path: string) => path.startsWith("/candidate") },
    { href: "/recruiter", label: "Recruiter", visible: user.memberships.length > 0 && home !== "/recruiter", match: (path: string) => path === "/recruiter" },
    { href: "/practice", label: "Practice", visible: true, match: (path: string) => path === "/practice" },
    { href: "/settings", label: "Settings", visible: true, match: (path: string) => path === "/settings" },
  ];

  return (
    <div className={styles.navArea}>
      <nav className={styles.nav} aria-label="Workspace navigation">
        {items.filter(item => item.visible).map(item => {
          const active = item.match(pathname);
          return <Link key={item.href} href={item.href} className={active ? styles.navActive : undefined} aria-current={active ? "page" : undefined}>
            <span className={styles.navMarker} aria-hidden="true" />
            {item.label}
          </Link>;
        })}
      </nav>
      <div className={styles.navLogout}><LogoutButton /></div>
    </div>
  );
}
