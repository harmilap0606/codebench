import CandidateShell from "@/components/candidate-v2/shell";
import { requirePageUser } from "@/lib/server/auth";
import styles from "./practice.module.css";

export const dynamic = "force-dynamic";

export default async function PracticePage() {
  const user = await requirePageUser();

  return (
    <CandidateShell user={user}>
      <div className={styles.wrap}>
        <header className={styles.head}>
          <p className={styles.eyebrow}>Practice workspace</p>
          <h1 className={styles.title}>Practice</h1>
          <p className={styles.sub}>
            Curated coding and MCQ tracks to prepare for technical assessments.
          </p>
        </header>

        <section className={styles.heroCard} aria-labelledby="practice-hero-heading">
          <p className={styles.heroEyebrow}>Future scope</p>
          <h2 id="practice-hero-heading">Interview practice is coming soon.</h2>
          <p>
            We plan to offer a subscription with curated questions from previous
            interviews. Subscribers will be able to solve questions and run their
            code after the subscription and payment features launch.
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
