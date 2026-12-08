"use client";

import type { MouseEvent } from "react";
import Link from "next/link";
import styles from "@/app/practice/practice.module.css";

const Check = () => (
  <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <path
      d="M3.2 8.4L6.3 11.4L12.8 4.8"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

const PLANS = [
  {
    name: "Free",
    tagline: "Direct access to the browser code editor",
    price: "₹0",
    unit: "forever · no card needed",
    available: true,
    fine: "Available now for every CodeBench account",
    includesLabel: "Included in Free",
    features: [
      "Direct access to the practice code editor",
      "Python and JavaScript with sample runs",
      "Your drafts saved between visits",
      "Coding and MCQ practice tracks",
    ],
  },
  {
    name: "Pro",
    tagline: "Past questions from company technical tests",
    price: "₹1,499",
    unit: "INR / month · includes GST",
    available: false,
    featured: true,
    fine: "Billed monthly · cancel anytime",
    includesLabel: "Everything in Free, plus",
    features: [
      "Past coding questions from different company tests",
      "Company-wise question bank with filters",
      "Role and difficulty based practice sets",
      "Editorial solutions and explanations",
    ],
  },
  {
    name: "Ultra",
    tagline: "Full-length timed company mock interviews",
    price: "From ₹3,999",
    unit: "INR / month · includes GST",
    available: false,
    fine: "Billed monthly · cancel anytime",
    includesLabel: "Everything in Pro, plus",
    features: [
      "Timed full-length company mock tests",
      "Every past question set and company track",
      "Detailed solution walkthroughs",
      "Priority access to new question banks",
    ],
  },
] as const;

export default function PracticeHub({
  onNavigate,
}: {
  onNavigate?: (href: string) => boolean;
}) {
  function handleLink(e: MouseEvent<HTMLAnchorElement>, href: string) {
    if (onNavigate && onNavigate(href)) {
      e.preventDefault();
    }
  }

  return (
    <div className={styles.wrap}>
      <header className={styles.head}>
        <p className={styles.eyebrow}>Practice studio</p>
        <h1 className={styles.title}>Sharpen your craft before interview day.</h1>
        <p className={styles.sub}>
          Launch the free browser editor right now with custom standard input and auto-saved drafts.
          Paid company-bank plans are planned next.
        </p>
      </header>

      {/* Immediate Workspace Launch Band */}
      <section className={styles.launcher} aria-label="Free practice code editor">
        <div className={styles.launcherCopy}>
          <span className={styles.launcherKicker}>Available now · Free workspace</span>
          <h2>Open the CodeBench practice editor</h2>
          <p>
            Write and run Python or JavaScript in an isolated workspace with custom stdin, instant
            output diagnostics, and private draft persistence.
          </p>
        </div>
        <div className={styles.launcherMeta}>
          <Link
            className={styles.launcherBtn}
            href="/practice/workspace"
            onClick={(e) => handleLink(e, "/practice/workspace")}
          >
            <span>Open code editor</span>
            <span aria-hidden="true">→</span>
          </Link>
          <span className={styles.launcherNote}>Python · JavaScript · Auto-saved drafts</span>
        </div>
      </section>

      {/* Architectural 3-Column Tier Grid */}
      <section className={styles.plansSection} aria-label="Practice plans">
        <div className={styles.sectionHead}>
          <h2>Plans &amp; roadmap</h2>
          <p>Use the free workspace today — paid subscriptions are not active yet.</p>
        </div>

        <div className={styles.plansGrid}>
          {PLANS.map((plan) => (
            <article
              key={plan.name}
              className={`${styles.planCard} ${"featured" in plan && plan.featured ? styles.planCardFeatured : ""}`}
            >
              <div className={styles.planTop}>
                <div className={styles.planTitleRow}>
                  <h3 className={styles.planName}>{plan.name}</h3>
                  <span className={plan.available ? styles.planStatusLive : styles.planStatusSoon}>
                    {plan.available ? "Active now" : "Planned"}
                  </span>
                </div>
                <p className={styles.planTagline}>{plan.tagline}</p>
              </div>

              <div className={styles.planPriceRow}>
                <strong className={styles.planPrice}>{plan.price}</strong>
                <span className={styles.planPriceUnit}>{plan.unit}</span>
              </div>

              {plan.available ? (
                <Link
                  className={styles.planButton}
                  href="/practice/workspace"
                  onClick={(e) => handleLink(e, "/practice/workspace")}
                >
                  Open code editor →
                </Link>
              ) : (
                <span className={styles.planButtonSoon}>Coming soon</span>
              )}
              <p className={styles.planFine}>{plan.fine}</p>

              <div className={styles.planDivider} />
              <p className={styles.planIncludes}>{plan.includesLabel}</p>
              <ul className={styles.planFeatures}>
                {plan.features.map((feat) => (
                  <li key={feat}>
                    <span className={styles.checkIcon}>
                      <Check />
                    </span>
                    <span>{feat}</span>
                  </li>
                ))}
              </ul>
            </article>
          ))}
        </div>

        <p className={styles.plansNote}>
          Subscriptions and payments are not enabled yet. You do not need to pay or subscribe to use
          the CodeBench practice workspace today.
        </p>
      </section>
    </div>
  );
}
