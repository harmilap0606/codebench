import { redirect } from "next/navigation";
import Portal from "@/components/auth/portal";
import AdminControls, { RevokeRecruiter } from "@/components/auth/admin-controls";
import RecruiterAccessRequests from "@/components/auth/recruiter-access-requests";
import styles from "@/components/auth/identity.module.css";
import { requirePageUser } from "@/lib/server/auth";
import { db } from "@/lib/server/db";
export const dynamic = "force-dynamic";
export default async function AdminPage() {
  const user = await requirePageUser();
  if (user.platformRole !== "ADMIN") redirect("/dashboard");
  const [organizations, memberships, pendingRequests] = await Promise.all([
    db.organization.findMany({ where: { status: "ACTIVE" }, orderBy: { createdAt: "desc" }, take: 100, select: { id: true, name: true } }),
    db.membership.findMany({ where: { revokedAt: null, organization: { status: "ACTIVE" }, user: { status: "ACTIVE" } }, orderBy: { grantedAt: "desc" }, take: 100,
      select: { id: true, user: { select: { name: true, email: true } }, organization: { select: { name: true } } } }),
    db.$queryRaw<{ id: string; name: string; email: string; emailVerifiedAt: Date | null; organizationName: string; createdAt: Date }[]>`
      SELECT r."id", u."name", u."email", u."emailVerifiedAt", r."organizationName", r."createdAt"
      FROM "RecruiterAccessRequest" r
      JOIN "User" u ON u."id" = r."userId"
      WHERE r."status" = 'PENDING' AND u."status" = 'ACTIVE'
      ORDER BY r."createdAt" ASC
      LIMIT 100`,
  ]);
  return <Portal user={user} title="Platform administration">
    <section className={styles.overviewHero}>
      <div className={styles.overviewCopy}>
        <p className={styles.overviewEyebrow}>PLATFORM ADMINISTRATION</p>
        <h2>Keep access deliberate and accountable.</h2>
        <p>Create organizations and grant recruiter access only to registered users. New accounts never receive elevated roles automatically.</p>
      </div>
    </section>
    <section className={`${styles.summaryGrid} ${styles.summaryGridTwo}`} aria-label="Administration summary">
      <article className={styles.summaryCard}>
        <span className={styles.summaryLabel}>Active organizations</span>
        <strong className={styles.summaryValue}>{organizations.length.toString().padStart(2, "0")}</strong>
        <span className={styles.summaryDetail}>Showing up to the 100 most recent organizations</span>
      </article>
      <article className={styles.summaryCard}>
        <span className={styles.summaryLabel}>Active recruiter grants</span>
        <strong className={styles.summaryValue}>{memberships.length.toString().padStart(2, "0")}</strong>
        <span className={styles.summaryDetail}>Showing up to the 100 most recent active memberships</span>
      </article>
    </section>
    <div className={styles.sectionTitle}><div><h2>Access and organizations</h2><p>Changes are recorded and reflected in the relevant workspace.</p></div></div>
    <RecruiterAccessRequests requests={pendingRequests.map(request => ({ ...request, emailVerified: request.emailVerifiedAt !== null, createdAt: request.createdAt.toISOString() }))} organizations={organizations}/>
    <AdminControls organizations={organizations}/>
    <section className={styles.panel}>
      <h2>Active recruiter memberships</h2>
      <p className={`${styles.muted} ${styles.small}`}>Showing up to the 100 most recent active memberships.</p>
      {!memberships.length ? <div className={styles.emptyState}><span className={styles.emptyMark} aria-hidden="true">◇</span><h3>No recruiter access granted yet</h3><p>Grant an existing registered user access to an active organization using the form above.</p></div> :
        <ul className={styles.list}>{memberships.map(m => <li className={styles.row} key={m.id}><span><strong>{m.user.name}</strong><small>{m.user.email} · {m.organization.name}</small></span><RevokeRecruiter id={m.id}/></li>)}</ul>}
    </section>
  </Portal>;
}
