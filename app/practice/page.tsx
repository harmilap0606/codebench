import Portal from "@/components/auth/portal";
import styles from "@/components/auth/identity.module.css";
import { requirePageUser } from "@/lib/server/auth";

export const dynamic = "force-dynamic";

export default async function PracticePage() {
  const user = await requirePageUser();

  return <Portal user={user} title="Practice">
    <section className={styles.overviewHero}>
      <div className={styles.overviewCopy}>
        <p className={styles.overviewEyebrow}>FUTURE SCOPE</p>
        <h2>Interview practice is coming soon.</h2>
        <p>We plan to offer a subscription with curated questions from previous interviews. Subscribers will be able to solve questions and run their code after the subscription and payment features launch.</p>
      </div>
    </section>

    <section className={styles.emptyState}>
      <span className={styles.emptyMark} aria-hidden="true">⌛</span>
      <h3>Subscriptions and payments are not available yet</h3>
      <p>This is a planned feature. You do not need to pay or subscribe to use CodeBench today.</p>
    </section>
  </Portal>;
}
