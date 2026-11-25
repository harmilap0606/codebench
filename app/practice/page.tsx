import Link from "next/link";
import CandidateShell from "@/components/candidate-v2/shell";
import { requirePageUser } from "@/lib/server/auth";
import styles from "./practice.module.css";

export const dynamic = "force-dynamic";

/** The CodeBench "< • >" mark, rendered inline so the plans stay server-side. */
function PlanMark() {
  return (
    <svg className={styles.planMark} viewBox="0 0 48 48" fill="none" aria-hidden="true">
      <rect width="48" height="48" rx="14" fill="var(--green)" />
      <path d="M19 15 L9 24 L19 33" stroke="var(--on-green)" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M29 15 L39 24 L29 33" stroke="var(--on-green)" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="24" cy="24" r="3.2" fill="var(--text)" />
    </svg>
  );
}

export default async function PracticePage() {
  const user = await requirePageUser();

  return (
    <CandidateShell user={user}>
      <div className={styles.wrap}>
        <header className={styles.head}>
          <p className={styles.eyebrow}>Practice plans</p>
          <h1 className={styles.title}>Practice</h1>
          <p className={styles.sub}>
            Interview practice is coming soon. Start free in the code editor — paid plans unlock past questions from different company tests.
          </p>
        </header>

        <section className={styles.plansSection} aria-label="Practice plans">
          <div className={styles.plansGrid}>
            <article className={styles.planCard}>
              <div className={styles.planTop}>
                <PlanMark />
                <h3 className={styles.planName}>Free</h3>
                <p className={styles.planTagline}>Straight into the code editor</p>
              </div>
              <div className={styles.planPriceRow}>
                <strong className={styles.planPrice}>₹0</strong>
                <span className={styles.planPriceUnit}>forever · no card needed</span>
              </div>
              <Link className={styles.planButton} href="/practice/workspace">Open code editor</Link>
              <p className={styles.planFine}>Available now for every CodeBench account</p>
              <div className={styles.planDivider} />
              <p className={styles.planIncludes}>Included in Free</p>
              <ul className={styles.planFeatures}>
                <li>Direct access to the practice code editor</li>
                <li>Python and JavaScript with sample runs</li>
                <li>Your drafts saved between visits</li>
                <li>Coding and MCQ practice tracks</li>
              </ul>
            </article>

            <article className={`${styles.planCard} ${styles.planCardFeatured}`}>
              <div className={styles.planTop}>
                <PlanMark />
                <h3 className={styles.planName}>Pro</h3>
                <p className={styles.planTagline}>Past questions from company tests</p>
              </div>
              <div className={styles.planPriceRow}>
                <strong className={styles.planPrice}>₹1,499</strong>
                <span className={styles.planPriceUnit}>INR / month · includes GST</span>
              </div>
              <span className={styles.planButtonSoon}>Coming soon</span>
              <p className={styles.planFine}>Billed monthly · cancel anytime</p>
              <div className={styles.planDivider} />
              <p className={styles.planIncludes}>Everything in Free, plus</p>
              <ul className={styles.planFeatures}>
                <li>Past coding questions from different company tests</li>
                <li>Company-wise question bank with filters</li>
                <li>Role and difficulty based practice sets</li>
                <li>Editorial solutions and explanations</li>
              </ul>
            </article>

            <article className={styles.planCard}>
              <div className={styles.planTop}>
                <PlanMark />
                <h3 className={styles.planName}>Ultra</h3>
                <p className={styles.planTagline}>Full interview preparation</p>
              </div>
              <div className={styles.planPriceRow}>
                <strong className={styles.planPrice}>From ₹3,999</strong>
                <span className={styles.planPriceUnit}>INR / month · includes GST</span>
              </div>
              <span className={styles.planButtonSoon}>Coming soon</span>
              <p className={styles.planFine}>Billed monthly · cancel anytime</p>
              <div className={styles.planDivider} />
              <p className={styles.planIncludes}>Everything in Pro, plus</p>
              <ul className={styles.planFeatures}>
                <li>Timed full-length company mock tests</li>
                <li>Every past question set and company track</li>
                <li>Detailed solution walkthroughs</li>
                <li>Priority access to new question banks</li>
              </ul>
            </article>
          </div>

          <p className={styles.plansNote}>
            Paid plans are not live yet. Use the free code editor right now — no payment or subscription needed.
          </p>
        </section>

        <section className={styles.emptyCard}>
          <span className={styles.emptyIcon} aria-hidden="true">⌛</span>
          <h3>Subscriptions and payments are not available yet</h3>
          <p>
            This is a planned feature. You do not need to pay or subscribe to use
            CodeBench today.
          </p>
        </section>
      </div>
    </CandidateShell>
  );
}
