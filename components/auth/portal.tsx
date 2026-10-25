import Link from "next/link";
import type { ReactNode } from "react";
import type { PublicUser } from "@/lib/auth/contracts";
import PortalNavigation from "./portal-navigation";
import VerificationNotice from "./verification-notice";
import { getProfilePicture } from "@/lib/server/profile-picture";
import styles from "./identity.module.css";

export default async function Portal({ user, title, children }: { user: PublicUser; title: string; children: ReactNode }) {
  const role = user.platformRole === "ADMIN" ? "Platform administrator" : user.memberships.length ? "Recruiter" : "Candidate";
  const picture = await getProfilePicture(user.id);

  return <div className={styles.appShell}>
    <aside className={styles.sidebar}>
      <Link href="/dashboard" className={styles.brand} aria-label="CodeBench overview">
        <span className={styles.brandMark}>CB</span><span>CodeBench<small>HIRING WORKSPACE</small></span>
      </Link>
      <div className={styles.workspaceLabel}>YOUR WORKSPACE</div>
      <PortalNavigation user={user}/>
      <div className={styles.sidebarFooter}>
        <span className={styles.avatar}>{picture ? <img src={picture} alt=""/> : user.name.trim().split(/\s+/).map(part => part[0]).join("").slice(0, 2).toUpperCase()}</span>
        <span className={styles.userIdentity}><b>{user.name}</b><small>{role}</small></span>
      </div>
    </aside>
    <main className={styles.main}>
      <header className={styles.topbar}>
        <span className={styles.workspaceCrumb}>Workspace <span>/</span> {title}</span>
        <div className={styles.topbarUser}><span className={styles.onlineDot}/>{user.email}</div>
      </header>
      <div className={styles.content}>
        {!user.emailVerified && <VerificationNotice />}
        <div className={styles.pageHeading}>
          <div><p className={styles.pageEyebrow}>{role.toUpperCase()} WORKSPACE</p><h1>{title}</h1></div>
          <span className={styles.pageIdentity}>{user.name}</span>
        </div>
        {children}
      </div>
    </main>
  </div>;
}
