import { notFound } from "next/navigation";
import StartAttempt from "@/components/attempts/start-attempt";
import Portal from "@/components/auth/portal";
import styles from "@/components/authoring/authoring.module.css";
import portalStyles from "@/components/auth/identity.module.css";
import { requirePageUser } from "@/lib/server/auth";
import { candidateAssessment } from "@/lib/server/invitations";
import { ApiError, uuidPattern } from "@/lib/server/http";
import { assessmentLanguageCatalog } from "@/lib/assessment-languages";

export const dynamic = "force-dynamic";

export default async function AssignmentPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requirePageUser();
  const { id } = await params;
  if (!uuidPattern.test(id)) notFound();

  let data;
  try {
    data = await candidateAssessment(user, id);
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) notFound();
    throw error;
  }

  return <Portal user={user} title={data.assessment.title}>
    <section className={portalStyles.overviewHero}>
      <div className={portalStyles.overviewCopy}>
        <p className={portalStyles.overviewEyebrow}>ACCEPTED ASSESSMENT · {data.organization}</p>
        <h2>{data.assessment.title}</h2>
        <p>Review the requirements and timing below. Opening this page does not start your timer.</p>
      </div>
      <span className={portalStyles.overviewMeta}>Published version {data.version}</span>
    </section>

    <section className={`${portalStyles.summaryGrid} ${portalStyles.summaryGridTwo}`} aria-label="Assessment details">
      <article className={portalStyles.summaryCard}>
        <span className={portalStyles.summaryLabel}>Time limit</span>
        <strong className={portalStyles.summaryValue}>{data.assessment.durationMinutes}<span className={styles.metricUnit}> min</span></strong>
        <span className={portalStyles.summaryDetail}>The server timer continues if you leave this page</span>
      </article>
      <article className={portalStyles.summaryCard}>
        <span className={portalStyles.summaryLabel}>Maximum marks</span>
        <strong className={portalStyles.summaryValue}>{data.assessment.totalMarks}</strong>
        <span className={portalStyles.summaryDetail}>Scoring follows the published assessment rules</span>
      </article>
    </section>

    <section className={styles.panel}>
      <div className={portalStyles.sectionTitle}><div><h2>Before you begin</h2><p>Take a moment to check the assessment conditions.</p></div></div>
      <div className={styles.detailGrid}>
        {data.opensAt && <div className={styles.detailItem}><span>Opens (UTC)</span><strong>{data.opensAt.toLocaleString("en-US", { timeZone: "UTC" })}</strong></div>}
        {data.closesAt && <div className={styles.detailItem}><span>Closes (UTC)</span><strong>{data.closesAt.toLocaleString("en-US", { timeZone: "UTC" })}</strong></div>}
        <div className={styles.detailItem}><span>Languages</span><strong>{data.assessment.supportedLanguages.map(language => assessmentLanguageCatalog[language].label).join(" · ")}</strong></div>
        <div className={styles.detailItem}><span>Attempts</span><strong>One per published version</strong></div>
      </div>
      <p className={styles.notice}>Questions are delivered only after an authorized attempt starts. Answer keys, hidden tests, and reference solutions remain private.</p>
    </section>
    <StartAttempt invitationId={id}/>
  </Portal>;
}
