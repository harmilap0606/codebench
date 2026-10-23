import Link from "next/link";
import { redirect } from "next/navigation";
import Portal from "@/components/auth/portal";
import styles from "@/components/auth/identity.module.css";
import { requirePageUser } from "@/lib/server/auth";

export const dynamic = "force-dynamic";

export default async function RecruiterPage() {
  const user = await requirePageUser();
  if (!user.memberships.length) redirect(user.platformRole === "ADMIN" ? "/admin" : "/candidate");

  return <Portal user={user} title="Recruiter workspace">
    <section className={styles.overviewHero}>
      <div className={styles.overviewCopy}>
        <p className={styles.overviewEyebrow}>RECRUITER WORKSPACE</p>
        <h2>Build an assessment that reflects the work.</h2>
        <p>Shape a role-specific evaluation, validate it before publishing, and keep candidate work tied to the exact version you shared.</p>
      </div>
      {user.platformRole !== "ADMIN" && <Link className={styles.heroButton} href="/recruiter/assessments/new">Create assessment <span aria-hidden="true">→</span></Link>}
    </section>

    <section className={`${styles.summaryGrid} ${styles.summaryGridTwo}`} aria-label="Recruiter workspace summary">
      <article className={styles.summaryCard}>
        <span className={styles.summaryLabel}>Active organizations</span>
        <strong className={styles.summaryValue}>{user.memberships.length.toString().padStart(2, "0")}</strong>
        <span className={styles.summaryDetail}>Your organization-scoped access</span>
      </article>
      <article className={styles.summaryCard}>
        <span className={styles.summaryLabel}>Workflow stages</span>
        <strong className={styles.summaryValue}>04</strong>
        <span className={styles.summaryDetail}>Draft, validate, publish, and review candidate results</span>
      </article>
    </section>

    <div className={styles.sectionTitle}>
      <div><h2>Your organizations</h2><p>Private work stays scoped to your active recruiter grants.</p></div>
    </div>
    <section className={styles.organizationGrid} aria-label="Organizations">
      {user.memberships.map(membership => <article className={styles.organizationCard} key={membership.id}>
        <div className={styles.assignmentCardTop}>
          <span className={styles.statusBadge}>Recruiter access</span>
          <span className={styles.cardMeta}>Active</span>
        </div>
        <h3>{membership.organizationName}</h3>
        <p>Create and manage assessments you own in this organization. Other recruiters’ private drafts remain private.</p>
        <Link className={styles.cardAction} href="/recruiter/assessments">Open assessments <span aria-hidden="true">→</span></Link>
      </article>)}
    </section>
    <p className={styles.notice}>Published assessments are immutable versions. Candidate invitations bind to a specific published version, and opening an invitation does not accept it or start an attempt.</p>
  </Portal>;
}
