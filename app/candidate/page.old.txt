import Link from "next/link";
import Portal from "@/components/auth/portal";
import styles from "@/components/auth/identity.module.css";
import { requirePageUser } from "@/lib/server/auth";
import { candidateAssignments } from "@/lib/server/invitations";

export const dynamic = "force-dynamic";

export default async function CandidatePage() {
  const user = await requirePageUser();
  const assignments = await candidateAssignments(user);

  return <Portal user={user} title="Candidate workspace">
    <section className={styles.overviewHero}>
      <div className={styles.overviewCopy}>
        <p className={styles.overviewEyebrow}>YOUR CANDIDATE WORKSPACE</p>
        <h2>Show how you think, not just what you know.</h2>
        <p>Your accepted assessments and practice tools are together here. An assessment timer only starts when you choose to begin.</p>
      </div>
      <Link className={styles.heroButton} href="/practice/workspace">Open practice workspace <span aria-hidden="true">→</span></Link>
    </section>

    <section className={`${styles.summaryGrid} ${styles.summaryGridTwo}`} aria-label="Candidate workspace summary">
      <article className={styles.summaryCard}>
        <span className={styles.summaryLabel}>Accepted assignments</span>
        <strong className={styles.summaryValue}>{assignments.length.toString().padStart(2, "0")}</strong>
        <span className={styles.summaryDetail}>Assessments you have explicitly accepted</span>
      </article>
      <article className={styles.summaryCard}>
        <span className={styles.summaryLabel}>Your control</span>
        <strong className={`${styles.summaryValue} ${styles.summaryValueText}`}>By you</strong>
        <span className={styles.summaryDetail}>Review details before starting a timed attempt</span>
      </article>
    </section>

    <div className={styles.sectionTitle}>
      <div><h2>Your assignments</h2><p>Only invitations you accepted appear in this list.</p></div>
    </div>
    {assignments.length ? <section className={styles.assignmentGrid} aria-label="Accepted assignments">
      {assignments.map(assignment => <article className={styles.assignmentCard} key={assignment.id}>
        <div className={styles.assignmentCardTop}>
          <span className={styles.statusBadge}>Accepted</span>
          <span className={styles.cardMeta}>Version {assignment.assessmentVersion.version}</span>
        </div>
        <h3>{assignment.assessmentVersion.title}</h3>
        <p>{assignment.assessmentVersion.assessment.organization.name}</p>
        <p>{assignment.assessmentVersion.durationMinutes} minutes · {assignment.assessmentVersion.targetMarks.toFixed(2)} marks</p>
        <Link className={styles.cardAction} href={`/candidate/assignments/${assignment.id}`}>Review assignment <span aria-hidden="true">→</span></Link>
      </article>)}
    </section> : <section className={styles.emptyState}>
      <span className={styles.emptyMark} aria-hidden="true">↗</span>
      <h3>No accepted assignments yet</h3>
      <p>When an organization invites you, sign in with the invited email address and explicitly accept the invitation. You can try the coding workspace while you wait.</p>
      <Link className={styles.cardAction} href="/practice/workspace">Open the code editor <span aria-hidden="true">→</span></Link>
    </section>}

    <p className={styles.notice}>Opening an assignment does not start its timer. Once started, answers save to your attempt and lock on final submission or the server deadline. Results follow the assessment’s published visibility setting.</p>
  </Portal>;
}
