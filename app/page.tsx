import Link from "next/link";
import { redirect } from "next/navigation";
import styles from "./landing.module.css";
import { currentUser } from "@/lib/server/auth";
import InteractiveSandbox from "@/components/landing/interactive-sandbox";

export const dynamic = "force-dynamic";

const PILLARS = [
  {
    num: "01",
    icon: "⚡",
    title: "Judge0 execution integration",
    description: "Practice sample runs use a separately configured Judge0 service. Isolation and resource limits depend on how that execution host is provisioned.",
    badge: "Provider configured separately",
  },
  {
    num: "02",
    icon: "✍️",
    title: "Role-focused authoring",
    description: "Recruiters can create assessment drafts, author coding and multiple-choice questions, and review candidate-safe previews.",
    badge: "Manual question authoring",
  },
  {
    num: "03",
    icon: "🛡️",
    title: "Assessment integrity",
    description: "Candidate workflows use server-side authorization and keep private grading fixtures out of the public practice interface.",
    badge: "Private grading fixtures",
  },
  {
    num: "04",
    icon: "📊",
    title: "Evidence-based outcomes",
    description: "Sample-run and assessment results reflect the configured execution and grading workflows. This landing-page preview never invents a score.",
    badge: "Real workflow results",
  },
];

const ROLES = [
  {
    role: "For Candidates",
    title: "Coding Practice & Timed OAs",
    description: "Practice problems in an integrated Monaco editor, run visible sample cases through the configured provider, and complete assigned timed assessments.",
    points: [
      "Monaco editor with syntax highlighting",
      "Sample-case run feedback",
      "Per-language draft saving",
      "Timed assigned assessments",
    ],
    action: "Enter Practice IDE",
    href: "/practice",
  },
  {
    role: "For Recruiters",
    title: "Role-Specific Hiring Workspace",
    description: "Create assessments, author coding and multiple-choice questions, use the configured validation workflow, send invitations, and review results.",
    points: [
      "Manual coding and MCQ authoring",
      "Assessment validation workflow",
      "Single-use invitation links",
      "Candidate results and review",
    ],
    action: "Open Recruiter Portal",
    href: "/recruiter/assessments",
  },
  {
    role: "For Administrators",
    title: "Governance & Access Control",
    description: "Manage organizations and recruiter access while keeping platform and organization permissions separate.",
    points: [
      "Organization management",
      "Role-based access control",
      "Recruiter membership management",
      "Administrative activity records",
    ],
    action: "Manage Organizations",
    href: "/admin",
  },
];

const FEATURES = [
  { icon: "code", label: "Coding Practice\n& Contests" },
  { icon: "layers", label: "Skill\nAssessments" },
  { icon: "people", label: "Recruiter\nDashboard" },
  { icon: "analytics", label: "Performance\nAnalytics" },
] as const;

type LandingIconName = (typeof FEATURES)[number]["icon"] | "building" | "trophy";

function LandingIcon({ name }: { name: LandingIconName }) {
  return <svg viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {name === "code" && <><path d="m11 8-8 8 8 8M21 8l8 8-8 8M18 5l-4 22"/></>}
    {name === "layers" && <><path d="m16 4 12 6-12 6L4 10l12-6ZM4 16l12 6 12-6M4 22l12 6 12-6"/></>}
    {name === "people" && <><circle cx="12" cy="10" r="3"/><circle cx="22" cy="11" r="2.5"/><path d="M4 26v-2a8 8 0 0 1 16 0v2M21 19a6 6 0 0 1 7 6v1"/></>}
    {name === "analytics" && <><path d="M5 27V17h5v10M14 27V11h5v16M23 27V5h5v22"/></>}
    {name === "building" && <><path d="M5 27V6h15v21M20 14h7v13"/><path d="M9 10h2M15 10h2M9 15h2M15 15h2M9 20h2M15 20h2M23 19h1M23 23h1"/></>}
    {name === "trophy" && <><path d="M9 5h14v6a7 7 0 0 1-14 0V5ZM9 8H4v3a6 6 0 0 0 6 6M23 8h5v3a6 6 0 0 1-6 6M16 18v6M11 27h10M13 24h6"/></>}
  </svg>;
}

export default async function HomePage() {
  if (process.env.DATABASE_URL) {
    const user = await currentUser();
    if (user) redirect("/dashboard");
  }

  return (
    <main className={styles.page}>
      {/* Animated background canvas — pure CSS particles/orbs */}
      <div className={styles.bgCanvas} aria-hidden="true">
        <div className={styles.orb1} />
        <div className={styles.orb2} />
        <div className={styles.orb3} />
        <div className={styles.orb4} />
        <span className={styles.particle} style={{ top: "18%", left: "12%", animationDelay: "0s" }} />
        <span className={styles.particle} style={{ top: "35%", left: "80%", animationDelay: "1.2s" }} />
        <span className={styles.particle} style={{ top: "62%", left: "25%", animationDelay: "2.4s" }} />
        <span className={styles.particle} style={{ top: "75%", left: "65%", animationDelay: "0.7s" }} />
        <span className={styles.particle} style={{ top: "50%", left: "48%", animationDelay: "3.1s" }} />
        <span className={styles.particle} style={{ top: "88%", left: "38%", animationDelay: "1.8s" }} />
        <span className={styles.particle} style={{ top: "10%", left: "60%", animationDelay: "4.0s" }} />
        <div className={styles.gridLine} />
        <div className={styles.scanLine} />
      </div>
      {/* Floating Glassmorphic Header */}
      <header className={styles.header}>
        <Link className={styles.brand} href="/" aria-label="CodeBench home">
          <div className={styles.brandMark} aria-hidden="true">&lt;/&gt;</div>
          <div className={styles.brandInfo}>
            <span className={styles.brandTitle}>CodeBench.</span>
            <span className={styles.brandSubtitle}>Hiring Intelligence</span>
          </div>
        </Link>

        <nav className={styles.headerNav} aria-label="Main navigation">
          <Link className={styles.navLink} href="/">Home</Link>
          <Link className={styles.navLink} href="/practice">Practice</Link>
          <Link className={styles.navLink} href="/recruiter">Recruit</Link>
          <Link className={styles.navLink} href="/admin">Companies</Link>
          <a className={styles.navLink} href="#architecture">Resources ▾</a>
        </nav>

        <div className={styles.headerActions}>
          <Link className={styles.signInBtn} href="/login">
            Log In
          </Link>
          <Link className={styles.createAccountBtn} href="/register">
            Sign Up
          </Link>
        </div>
      </header>

      {/* Hero Section with 3D Perspective Showcase */}
      <section className={styles.hero} id="hero-demo">
        <div className={styles.heroCopy}>
          <div className={styles.eyebrowBadge}>
            <span className={styles.eyebrowDot} />
            <span className={styles.eyebrowText}>The Coding &amp; Hiring Platform</span>
          </div>

          <h1 className={styles.heroTitle}>
            <span>Code. Practice.</span>
            <br />
            <span className={styles.gradientHighlight}>Get Hired.</span>
          </h1>

          <p className={styles.heroLede}>
            A unified platform for students to sharpen their skills and
            for recruiters to discover, assess, and hire top talent.
          </p>

          <div className={styles.heroActions}>
            <Link className={styles.primaryHeroBtn} href="/register">
              <span>Start Practicing</span>
            </Link>
            <Link className={styles.secondaryHeroBtn} href="/recruiter/assessments">
              <span>Hire Talent</span>
            </Link>
          </div>

          <div className={styles.quickFeatures}>
            {FEATURES.map((feature) => (
              <div className={styles.quickFeature} key={feature.label}>
                <span className={styles.quickFeatureIcon}><LandingIcon name={feature.icon} /></span>
                <span>{feature.label}</span>
              </div>
            ))}
          </div>

        </div>

        <div className={styles.heroStats}>
          <div className={styles.statItem}>
            <span className={styles.statIcon}><LandingIcon name="people" /></span>
            <span className={styles.statCopy}><span className={styles.statNumber}>10K+</span><span className={styles.statLabel}>Active Learners</span></span>
          </div>
          <div className={styles.statItem}>
            <span className={styles.statIcon}><LandingIcon name="building" /></span>
            <span className={styles.statCopy}><span className={styles.statNumber}>200+</span><span className={styles.statLabel}>Hiring Companies</span></span>
          </div>
          <div className={styles.statItem}>
            <span className={styles.statIcon}><LandingIcon name="code" /></span>
            <span className={styles.statCopy}><span className={styles.statNumber}>5K+</span><span className={styles.statLabel}>Practice Problems</span></span>
          </div>
          <div className={styles.statItem}>
            <span className={styles.statIcon}><LandingIcon name="trophy" /></span>
            <span className={styles.statCopy}><span className={styles.statNumber}>50+</span><span className={styles.statLabel}>Coding Contests</span></span>
          </div>
        </div>
      </section>

      {/* Interactive Sandbox Playground */}
      <InteractiveSandbox />

      {/* Architectural Pillars */}
      <section className={styles.pillarsSection} id="architecture">
        <div className={styles.sectionHeader}>
          <p className={styles.sectionEyebrow}>SYSTEM ARCHITECTURE</p>
          <h2 className={styles.sectionTitle}>Built for Absolute Rigor & Integrity</h2>
          <p className={styles.sectionSub}>
            Assessment authoring, configured code execution, and role-aware candidate and recruiter workflows.
          </p>
        </div>

        <div className={styles.pillarsGrid}>
          {PILLARS.map((p) => (
            <article className={styles.pillarCard} key={p.num}>
              <div className={styles.pillarHeader}>
                <span className={styles.pillarIcon}>{p.icon}</span>
                <span className={styles.pillarNum}>{p.num}</span>
              </div>
              <h3>{p.title}</h3>
              <p>{p.description}</p>
              <div className={styles.pillarBadge}>{p.badge}</div>
            </article>
          ))}
        </div>
      </section>

      {/* Role Portals */}
      <section className={styles.portalsSection} id="portals">
        <div className={styles.sectionHeader}>
          <p className={styles.sectionEyebrow}>MULTI-TENANT PORTALS</p>
          <h2 className={styles.sectionTitle}>Engineered for Every Hiring Role</h2>
          <p className={styles.sectionSub}>
            Role-based access control (RBAC) strictly enforcing workspace, organization, and assessment boundaries.
          </p>
        </div>

        <div className={styles.portalsGrid}>
          {ROLES.map((r) => (
            <div className={styles.portalCard} key={r.role}>
              <span className={styles.portalTarget}>{r.role}</span>
              <h3>{r.title}</h3>
              <p>{r.description}</p>
              <ul className={styles.portalList}>
                {r.points.map((pt) => (
                  <li key={pt}>
                    <span className={styles.listDot} />
                    <span>{pt}</span>
                  </li>
                ))}
              </ul>
              <Link className={styles.portalBtn} href={r.href}>
                {r.action} <span aria-hidden="true">→</span>
              </Link>
            </div>
          ))}
        </div>
      </section>

      {/* Footer */}
      <footer className={styles.footer}>
        <div className={styles.footerTop}>
          <div className={styles.footerBrand}>
            <div className={styles.brandMark} aria-hidden="true">&lt;/&gt;</div>
            <div>
              <strong>CodeBench.</strong>
              <span>The coding and hiring platform</span>
            </div>
          </div>
          <div className={styles.statusIndicator}>
            <span className={styles.statusIndicatorDot} />
            <span>Platform status</span>
          </div>
        </div>

        <div className={styles.footerBottom}>
          <nav className={styles.footerNav} aria-label="Footer navigation">
            <Link href="/practice">Practice</Link>
            <Link href="/login">Log in</Link>
            <Link href="/recruiter/assessments">Recruiters</Link>
            <Link href="/admin">Organizations</Link>
          </nav>
          <span>© {new Date().getFullYear()} CodeBench. All rights reserved.</span>
        </div>
      </footer>
    </main>
  );
}
