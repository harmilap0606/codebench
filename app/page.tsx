import Link from "next/link";
import { redirect } from "next/navigation";
import styles from "./landing.module.css";
import { currentUser } from "@/lib/server/auth";
import Hero3D from "@/components/landing/hero-3d";
import InteractiveSandbox from "@/components/landing/interactive-sandbox";
import TypewriterText from "@/components/landing/typewriter";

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

const TEAM = [
  { name: "Harmilap Singh Rekhi", role: "Team Leader · Project Lead", id: "2410993278" },
  { name: "Rahul Kumar Goyal", role: "AI & ML Developer", id: "2410993315" },
  { name: "Shivam Jindal", role: "Backend Developer", id: "2410992975" },
  { name: "Harshit Mishra", role: "Frontend Developer", id: "2410993282" },
];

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
      {/* Top Luxury Editorial Corner Tags */}
      <div className={styles.editorialTopBar}>
        <div className={styles.editorialTag}>
          <span>CodeBench</span>
          <span>·</span>
          <span>Recruitment Assessment Platform</span>
        </div>
        <div className={styles.editorialTag}>
          <span>Provider-configured execution</span>
          <span>·</span>
          <span>Role-specific workflows</span>
        </div>
      </div>

      {/* Floating Glassmorphic Header */}
      <header className={styles.header}>
        <Link className={styles.brand} href="/" aria-label="CodeBench home">
          <div className={styles.brandMark}>CB</div>
          <div className={styles.brandInfo}>
            <span className={styles.brandTitle}>CodeBench</span>
            <span className={styles.brandSubtitle}>Hiring Intelligence</span>
          </div>
        </Link>

        <nav className={styles.headerNav} aria-label="Main navigation">
          <a className={styles.navLink} href="#hero-demo">3D Showcase</a>
          <a className={styles.navLink} href="#playground">Live Sandbox</a>
          <a className={styles.navLink} href="#architecture">Architecture</a>
          <a className={styles.navLink} href="#portals">Portals</a>
          <Link className={styles.navLink} href="/practice">Practice IDE</Link>
        </nav>

        <div className={styles.headerActions}>
          <Link className={styles.signInBtn} href="/login">
            Sign In
          </Link>
          <Link className={styles.createAccountBtn} href="/register">
            Get Started <span aria-hidden="true">→</span>
          </Link>
        </div>
      </header>

      {/* Hero Section with 3D Perspective Showcase */}
      <section className={styles.hero} id="hero-demo">
        <div className={styles.heroCopy}>
          <div className={styles.eyebrowBadge}>
            <span className={styles.eyebrowDot} />
            <span className={styles.eyebrowText}>Coding Assessments · Candidate Experience · Review</span>
          </div>

          <h1 className={styles.heroTitle}>
            <TypewriterText
              startDelay={400}
              speed={36}
              cursor
              segments={[
                { text: "Engineering Hiring, " },
                { text: "Elevated by High Signal.", className: styles.gradientHighlight },
              ]}
            />
          </h1>

          <p className={styles.heroLede}>
            <TypewriterText
              startDelay={2500}
              speed={14}
              cursor={false}
              segments={[
                {
                  text: "Create role-focused assessments, invite candidates, and review their work. Run coding practice through the execution provider configured for your environment.",
                },
              ]}
            />
          </p>

          <div className={styles.heroActions}>
            <Link className={styles.primaryHeroBtn} href="/register">
              <span>Get started</span>
              <span aria-hidden="true">→</span>
            </Link>
            <Link className={styles.secondaryHeroBtn} href="/practice">
              <span>Try Practice IDE</span>
              <span aria-hidden="true">↗</span>
            </Link>
          </div>

          {/* Metric Stats Pills */}
          <div className={styles.heroStats}>
            <div className={styles.statItem}>
              <span className={styles.statNumber}>Python</span>
              <span className={styles.statLabel}>Practice language</span>
            </div>
            <div className={styles.statItem}>
              <span className={styles.statNumber}>JavaScript</span>
              <span className={styles.statLabel}>Practice language</span>
            </div>
            <div className={styles.statItem}>
              <span className={styles.statNumber}>Sample</span>
              <span className={styles.statLabel}>Practice runs</span>
            </div>
            <div className={styles.statItem}>
              <span className={styles.statNumber}>Role-based</span>
              <span className={styles.statLabel}>Assessment portals</span>
            </div>
          </div>
        </div>

        {/* 3D Interactive Laptop Display */}
        <Hero3D />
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

      {/* Team Roster & Attribution (PRD Alignment) */}
      <section className={styles.teamSection}>
        <div className={styles.teamCopy}>
          <h3>CodeBench Engineering Team</h3>
          <p>
            CodeBench brings assessment authoring, candidate workflows, and recruiter review together while leaving final evaluation with authorized users.
          </p>
        </div>
        <div className={styles.teamRoster}>
          {TEAM.map((m) => (
            <div className={styles.memberPill} key={m.id}>
              <span className={styles.memberName}>{m.name}</span>
              <span className={styles.memberRole}>{m.role}</span>
            </div>
          ))}
        </div>
      </section>

      {/* Luxury Footer */}
      <footer className={styles.footer}>
        <div className={styles.footerLeft}>
          <div className={styles.statusIndicator}>
            <span className={styles.statusIndicatorDot} />
            <span>Execution and database availability depend on environment configuration</span>
          </div>
          <span>© CodeBench Platform. All rights reserved.</span>
        </div>

        <nav className={styles.footerNav} aria-label="Footer navigation">
          <Link href="/practice">Practice IDE</Link>
          <Link href="/login">Candidate Login</Link>
          <Link href="/recruiter/assessments">Recruiter Portal</Link>
          <Link href="/admin">Admin Console</Link>
        </nav>
      </footer>
    </main>
  );
}
