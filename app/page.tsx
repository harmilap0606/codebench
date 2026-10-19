import Link from "next/link";
import { redirect } from "next/navigation";
import styles from "./landing.module.css";
import { currentUser } from "@/lib/server/auth";

export const dynamic = "force-dynamic";

const features = [
  {
    number: "01",
    title: "Build assessments",
    description: "Create structured coding and knowledge assessments around the role you’re hiring for.",
    href: "/recruiter/assessments",
    action: "Explore recruiter workspace",
  },
  {
    number: "02",
    title: "Invite with confidence",
    description: "Send organization-scoped invitations and give every candidate a clear path to begin.",
    href: "/login",
    action: "Candidate sign in",
  },
  {
    number: "03",
    title: "Review real outcomes",
    description: "Follow submissions, saved answers, and transparent results in one place.",
    href: "/login",
    action: "Open your workspace",
  },
];

export default async function HomePage() {
  const user = await currentUser();
  if (user) redirect("/dashboard");

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <Link className={styles.brand} href="/" aria-label="CodeBench home">
          <span className={styles.brandMark}>CB</span>
          CodeBench
        </Link>
        <nav className={styles.headerNav} aria-label="Main navigation">
          <Link href="/practice">Practice workspace</Link>
          <Link href="/login">Sign in</Link>
          <Link className={styles.headerAction} href="/register">Create account <span aria-hidden="true">↗</span></Link>
        </nav>
      </header>

      <section className={styles.hero}>
        <div className={styles.heroCopy}>
          <p className={styles.eyebrow}><span /> A calmer way to assess talent</p>
          <h1>Better hiring starts with <em>better signal.</em></h1>
          <p className={styles.lede}>
            Create thoughtful assessments, invite candidates, and review their work in one focused workspace.
          </p>
          <div className={styles.heroActions}>
            <Link className={styles.primaryAction} href="/register">Get started <span aria-hidden="true">→</span></Link>
            <Link className={styles.secondaryAction} href="/practice">Try the coding workspace</Link>
          </div>
          <div className={styles.heroNote}><span className={styles.statusDot} />Built for clear, considered evaluation</div>
        </div>

        <div className={styles.preview} aria-label="CodeBench assessment workspace preview">
          <div className={styles.previewTop}>
            <div className={styles.windowDots}><i /><i /><i /></div>
            <span>PRODUCT PREVIEW</span>
            <span className={styles.previewBadge}>SAMPLE</span>
          </div>
          <div className={styles.previewBody}>
            <div className={styles.previewGreeting}>ILLUSTRATIVE SAMPLE DATA</div>
            <h2>Engineering, with intention.</h2>
            <p className={styles.previewSub}>Your hiring workspace at a glance.</p>
            <div className={styles.previewStats}>
              <div><span>ASSESSMENTS</span><strong>01</strong><small>Example draft</small></div>
              <div><span>CANDIDATES</span><strong>12</strong><small>Sample records</small></div>
            </div>
            <div className={styles.previewList}>
              <div className={styles.previewListHeading}>RECENT ACTIVITY <span>VIEW ALL →</span></div>
              <div className={styles.previewRow}><span className={styles.avatar}>AK</span><span><b>Assessment draft updated</b><small>Frontend Engineer · just now</small></span><span className={styles.rowArrow}>↗</span></div>
              <div className={styles.previewRow}><span className={`${styles.avatar} ${styles.avatarMint}`}>JM</span><span><b>Candidate submitted work</b><small>Full-stack Engineer · 2h ago</small></span><span className={styles.rowArrow}>↗</span></div>
            </div>
          </div>
          <div className={styles.previewFoot}><span><span className={styles.statusDot} /> Your workspace is ready</span><span>CODEBENCH</span></div>
        </div>
        <div className={styles.heroIndex}>01 <span>—</span> 03</div>
      </section>

      <section className={styles.features}>
        <div className={styles.sectionHeading}>
          <div><p className={styles.eyebrow}>ONE CONNECTED WORKFLOW</p><h2>From first draft to final review.</h2></div>
          <p>Purpose-built tools for each step of a thoughtful hiring process.</p>
        </div>
        <div className={styles.featureGrid}>
          {features.map(feature => (
            <article className={styles.feature} key={feature.number}>
              <span className={styles.featureNumber}>{feature.number}</span>
              <h3>{feature.title}</h3>
              <p>{feature.description}</p>
              <Link href={feature.href}>{feature.action} <span aria-hidden="true">→</span></Link>
            </article>
          ))}
        </div>
      </section>

      <footer className={styles.footer}>
        <Link className={styles.brand} href="/"><span className={styles.brandMark}>CB</span>CodeBench</Link>
        <p>Thoughtful assessments. Clearer decisions.</p>
        <Link href="/practice">Explore the practice workspace <span aria-hidden="true">↗</span></Link>
      </footer>
    </main>
  );
}
