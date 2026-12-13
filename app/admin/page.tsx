import { redirect } from "next/navigation";
import CandidateShell from "@/components/candidate-v2/shell";
import AdminControls from "@/components/auth/admin-controls";
import AdminDirectory from "@/components/auth/admin-directory";
import styles from "@/components/auth/admin.module.css";
import { requirePageUser } from "@/lib/server/auth";
import { db } from "@/lib/server/db";
export const dynamic = "force-dynamic";
export default async function AdminPage() {
  const user = await requirePageUser();
  if (user.platformRole !== "ADMIN") redirect("/dashboard");
  const [organizations, memberships, users, accessRequests] = await Promise.all([
    db.organization.findMany({
      orderBy: { createdAt: "desc" },
      take: 100,
      select: {
        id: true,
        name: true,
        status: true,
        _count: {
          select: {
            memberships: { where: { revokedAt: null } },
            assessments: true,
          },
        },
      },
    }),
    db.membership.findMany({
      where: { revokedAt: null, organization: { status: "ACTIVE" }, user: { status: "ACTIVE" } },
      orderBy: { grantedAt: "desc" },
      take: 100,
      select: {
        id: true,
        user: { select: { name: true, email: true } },
        organization: { select: { name: true } },
      },
    }),
    db.user.findMany({
      orderBy: { createdAt: "desc" },
      take: 100,
      select: {
        id: true,
        name: true,
        email: true,
        platformRole: true,
        status: true,
        memberships: {
          where: { revokedAt: null },
          select: { organization: { select: { name: true } } },
        },
      },
    }),
    db.recruiterAccessRequest.findMany({
      where: { status: "PENDING" },
      orderBy: { createdAt: "desc" },
      take: 100,
      select: {
        id: true,
        organizationName: true,
        createdAt: true,
        user: { select: { name: true, email: true } },
      },
    }),
  ]);

  const activeOrgs = organizations.filter(o => o.status === "ACTIVE");

  return (
    <CandidateShell user={user}>
      <div className={styles.wrap}>
        <header className={styles.head}>
          <p className={styles.eyebrow}>Platform administration</p>
          <h1 className={styles.title}>Keep access deliberate and accountable.</h1>
        </header>

        <section className={styles.kpiGrid} aria-label="Administration summary">
          <article className={`${styles.kpiCard} ${styles.kpiCardHighlight}`}>
            <span className={styles.kpiLabel}>Active organizations</span>
            <strong className={styles.kpiValue}>{activeOrgs.length.toString().padStart(2, "0")}</strong>
            <span className={styles.kpiDetail}>{organizations.length} total ({organizations.length - activeOrgs.length} disabled)</span>
          </article>
          <article className={styles.kpiCard}>
            <span className={styles.kpiLabel}>Active recruiter grants</span>
            <strong className={styles.kpiValue}>{memberships.length.toString().padStart(2, "0")}</strong>
            <span className={styles.kpiDetail}>Active organization memberships</span>
          </article>
          <article className={styles.kpiCard}>
            <span className={styles.kpiLabel}>Registered users</span>
            <strong className={styles.kpiValue}>{users.length.toString().padStart(2, "0")}</strong>
            <span className={styles.kpiDetail}>{users.filter(u => u.status === "DISABLED").length} disabled accounts</span>
          </article>
          <article className={`${styles.kpiCard} ${accessRequests.length > 0 ? styles.kpiCardHighlight : ""}`}>
            <span className={styles.kpiLabel}>Pending requests</span>
            <strong className={styles.kpiValue}>{accessRequests.length.toString().padStart(2, "0")}</strong>
            <span className={styles.kpiDetail}>Awaiting recruiter access review</span>
          </article>
        </section>

        <div className={styles.adminWorkbench}>
          <aside className={styles.adminRail} aria-label="Quick administration actions">
            <AdminControls organizations={activeOrgs.map(o => ({ id: o.id, name: o.name }))}/>
          </aside>

          <div className={styles.adminMain}>
            <AdminDirectory
              currentUserId={user.id}
              memberships={memberships.map(m => ({
                id: m.id,
                userName: m.user.name,
                userEmail: m.user.email,
                organizationName: m.organization.name,
              }))}
              organizations={organizations.map(o => ({
                id: o.id,
                name: o.name,
                status: o.status,
                memberCount: o._count.memberships,
                assessmentCount: o._count.assessments,
              }))}
              users={users.map(u => ({
                id: u.id,
                name: u.name,
                email: u.email,
                platformRole: u.platformRole,
                status: u.status,
                organizations: u.memberships.map(m => m.organization.name),
              }))}
              accessRequests={accessRequests.map(r => ({
                id: r.id,
                organizationName: r.organizationName,
                userName: r.user.name,
                userEmail: r.user.email,
                createdAt: r.createdAt.toLocaleDateString("en-US", {
                  month: "short",
                  day: "numeric",
                  year: "numeric",
                }),
              }))}
            />
          </div>
        </div>
      </div>
    </CandidateShell>
  );
}
