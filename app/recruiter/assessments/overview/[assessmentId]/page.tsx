import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import CandidateShell from "@/components/candidate-v2/shell";
import { requirePageUser } from "@/lib/server/auth";
import { getAssessmentOverview } from "@/lib/server/authoring";
import { mapAssessments } from "@/components/recruiter-v2/types";
import { uuidPattern } from "@/lib/server/http";
import styles from "@/components/recruiter-v2/overview.module.css";

export const dynamic = "force-dynamic";

export default async function AssessmentOverviewPage({
  params,
}: {
  params: Promise<{ assessmentId: string }>;
}) {
  const user = await requirePageUser();
  if (user.platformRole !== "ADMIN" && !user.memberships.length)
    redirect("/candidate");

  const { assessmentId } = await params;
  if (!uuidPattern.test(assessmentId)) notFound();

  const rawAssessment = await getAssessmentOverview(user, assessmentId);
  if (!rawAssessment) notFound();
  const [assessment] = mapAssessments([rawAssessment]);
  if (!assessment) notFound();

  const latest = assessment.versions[0];
  const title = latest?.title ?? "Untitled assessment";
  const publishedVersions = assessment.versions.filter((v) => v.state === "PUBLISHED");
  const draftVersions = assessment.versions.filter((v) => v.state === "DRAFT");
  const totalInvitations = assessment.versions.reduce((s, v) => s + v.invitationCount, 0);
  const totalAttempts = assessment.versions.reduce((s, v) => s + v.attemptCount, 0);

  return (
    <CandidateShell user={user}>
      <div className={styles.wrap}>
        {/* ── Breadcrumb ── */}
        <nav className={styles.breadcrumb} aria-label="Breadcrumb">
          <Link href="/recruiter/assessments" className={styles.breadcrumbLink}>
            ← All assessments
          </Link>
        </nav>

        {/* ── Header ── */}
        <header className={styles.head}>
          <div>
            <span className={styles.orgTag}>
              <span className={styles.orgDot}>
                {assessment.organizationName.trim()[0]?.toUpperCase() || "O"}
              </span>
              {assessment.organizationName}
            </span>
            <h1 className={styles.title}>{title}</h1>
            {latest?.jobTitle && (
              <p className={styles.subtitle}>{latest.jobTitle}</p>
            )}
          </div>
          {latest && (
            <Link
              className={styles.openBtn}
              href={`/recruiter/assessments/${latest.id}`}
            >
              {latest.state === "PUBLISHED" ? "Manage / Inspect" : "Edit latest draft"}{" "}
              <span aria-hidden="true">↗</span>
            </Link>
          )}
        </header>

        {/* ── KPI tiles ── */}
        <section className={styles.kpiGrid} aria-label="Assessment metrics">
          <div className={styles.kpiCard}>
            <span className={styles.kpiLabel}>Total versions</span>
            <strong className={styles.kpiValue}>
              {assessment.versions.length.toString().padStart(2, "0")}
            </strong>
            <span className={styles.kpiDetail}>Across all drafts and published</span>
          </div>
          <div className={`${styles.kpiCard} ${styles.kpiCardHighlight}`}>
            <span className={styles.kpiLabel}>Published</span>
            <strong className={styles.kpiValue}>
              {publishedVersions.length.toString().padStart(2, "0")}
            </strong>
            <span className={styles.kpiDetail}>Immutable, available to candidates</span>
          </div>
          <div className={styles.kpiCard}>
            <span className={styles.kpiLabel}>Drafts</span>
            <strong className={styles.kpiValue}>
              {draftVersions.length.toString().padStart(2, "0")}
            </strong>
            <span className={styles.kpiDetail}>Private, editable until published</span>
          </div>
          <div className={styles.kpiCard}>
            <span className={styles.kpiLabel}>Invitations sent</span>
            <strong className={styles.kpiValue}>
              {totalInvitations.toString().padStart(2, "0")}
            </strong>
            <span className={styles.kpiDetail}>Across all published versions</span>
          </div>
          <div className={styles.kpiCard}>
            <span className={styles.kpiLabel}>Candidate attempts</span>
            <strong className={styles.kpiValue}>
              {totalAttempts.toString().padStart(2, "0")}
            </strong>
            <span className={styles.kpiDetail}>Total recorded attempts</span>
          </div>
        </section>

        {/* ── Versions list ── */}
        <section className={styles.versionsSection}>
          <h2 className={styles.sectionTitle}>All versions</h2>
          <div className={styles.versionTable}>
            {assessment.versions.map((v) => {
              const isPublished = v.state === "PUBLISHED";
              return (
                <div key={v.id} className={styles.versionRow}>
                  {/* Left: version label + state chip */}
                  <div className={styles.versionLeft}>
                    <span className={styles.versionName}>
                      Version {v.version}
                    </span>
                    <span
                      className={`${styles.stateChip} ${
                        isPublished ? styles.statePublished : styles.stateDraft
                      }`}
                    >
                      {isPublished ? "Published" : "Draft"}
                    </span>
                  </div>

                  {/* Centre: metadata */}
                  <div className={styles.versionMeta}>
                    <span>{v.questionCount} Qs</span>
                    <span className={styles.dot}>·</span>
                    <span>{v.durationMinutes} min</span>
                    <span className={styles.dot}>·</span>
                    <span>{v.targetMarks} marks</span>
                    {isPublished && (
                      <>
                        <span className={styles.dot}>·</span>
                        <span>{v.invitationCount} invited</span>
                        <span className={styles.dot}>·</span>
                        <span>{v.attemptCount} attempts</span>
                      </>
                    )}
                  </div>

                  {/* Right: date + actions */}
                  <div className={styles.versionRight}>
                    <span className={styles.versionDate}>{v.updatedAt}</span>
                    <div className={styles.versionActions}>
                      <Link
                        className={styles.actionLink}
                        href={`/recruiter/assessments/${v.id}`}
                      >
                        {isPublished ? "Manage / Inspect" : "Edit draft"}{" "}
                        <span aria-hidden="true">→</span>
                      </Link>
                      {isPublished && (
                        <>
                          <Link
                            className={styles.actionMuted}
                            href={`/recruiter/assessments/${v.id}/results`}
                          >
                            Results
                          </Link>
                          {user.platformRole !== "ADMIN" && (
                            <Link
                              className={styles.actionMuted}
                              href={`/recruiter/assessments/${v.id}/leaderboard`}
                            >
                              Leaderboard
                            </Link>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </CandidateShell>
  );
}

