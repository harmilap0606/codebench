import Link from "next/link";
import { redirect } from "next/navigation";
import Portal from "@/components/auth/portal";
import styles from "@/components/authoring/authoring.module.css";
import portalStyles from "@/components/auth/identity.module.css";
import DeleteAssessmentButton from "@/components/authoring/delete-assessment-button";
import { requirePageUser } from "@/lib/server/auth";
import { listAssessments } from "@/lib/server/authoring";

export const dynamic = "force-dynamic";

export default async function AssessmentListPage() {
  const user = await requirePageUser();
  if (user.platformRole !== "ADMIN" && !user.memberships.length) redirect("/candidate");

  const assessments = await listAssessments(user);
  const versions = assessments.flatMap(assessment => assessment.versions);
  const published = versions.filter(version => version.state === "PUBLISHED").length;
  const drafts = versions.length - published;

  return <Portal user={user} title="Assessments">
    <section className={portalStyles.overviewHero}>
      <div className={portalStyles.overviewCopy}>
        <p className={portalStyles.overviewEyebrow}>ASSESSMENT LIBRARY</p>
        <h2>Build a fairer signal for every role.</h2>
        <p>Keep drafts, published versions, and candidate outcomes connected to the work you are hiring for.</p>
      </div>
      {user.platformRole !== "ADMIN" && <Link className={portalStyles.heroButton} href="/recruiter/assessments/new">Create assessment <span aria-hidden="true">→</span></Link>}
    </section>

    <section className={`${portalStyles.summaryGrid} ${portalStyles.summaryGridTwo}`} aria-label="Assessment summary">
      <article className={portalStyles.summaryCard}>
        <span className={portalStyles.summaryLabel}>Draft versions</span>
        <strong className={portalStyles.summaryValue}>{drafts.toString().padStart(2, "0")}</strong>
        <span className={portalStyles.summaryDetail}>Private and editable until publication</span>
      </article>
      <article className={portalStyles.summaryCard}>
        <span className={portalStyles.summaryLabel}>Published versions</span>
        <strong className={portalStyles.summaryValue}>{published.toString().padStart(2, "0")}</strong>
        <span className={portalStyles.summaryDetail}>Immutable versions ready for candidate invitations</span>
      </article>
    </section>

    <div className={portalStyles.sectionTitle}>
      <div><h2>Recent assessments</h2><p>Showing your latest organization-scoped work.</p></div>
      <span className={portalStyles.cardMeta}>Up to 100 assessments</span>
    </div>

    {assessments.length ? <section className={styles.assessmentGrid} aria-label="Assessments">
      {assessments.map(assessment => <article className={styles.assessmentCard} key={assessment.id}>
        <div className={styles.assessmentCardHead}>
          <div><h2>{assessment.versions[0]?.title ?? "Untitled assessment"}</h2><p>{assessment.organization.name}</p></div>
          <span className={styles.badge}>{assessment.versions.length} {assessment.versions.length === 1 ? "version" : "versions"}</span>
        </div>
        <div className={styles.versionList}>
          {assessment.versions.map(version => <div className={styles.versionItem} key={version.id}>
            <span>
              <strong>Version {version.version}</strong>
              <small>Updated {version.updatedAt.toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" })}</small>
            </span>
            <span className={`${styles.versionBadge} ${version.state === "PUBLISHED" ? styles.versionBadgePublished : ""}`}>{version.state === "PUBLISHED" ? "Published" : "Draft"}</span>
            <Link className={styles.versionLink} href={`/recruiter/assessments/${version.id}`}>Open <span aria-hidden="true">→</span></Link>
          </div>)}
        </div>
        <DeleteAssessmentButton id={assessment.id} title={assessment.versions[0]?.title ?? "Untitled assessment"}/>
      </article>)}
    </section> : <section className={portalStyles.emptyState}>
      <span className={portalStyles.emptyMark} aria-hidden="true">＋</span>
      <h3>{user.platformRole === "ADMIN" ? "No assessments to review yet" : "Your assessment library starts here"}</h3>
      <p>{user.platformRole === "ADMIN" ? "Recruiters create assessments. New assessments will appear here for you to review and edit." : "Create a role-specific draft, add questions, then validate its content before publishing an immutable version."}</p>
      {user.platformRole !== "ADMIN" && <Link className={portalStyles.cardAction} href="/recruiter/assessments/new">Create your first assessment <span aria-hidden="true">→</span></Link>}
    </section>}
    <p className={styles.small}>Drafts are private to their owner. Other recruiters’ private work is not included in this list.</p>
  </Portal>;
}
