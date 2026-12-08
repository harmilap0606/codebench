"use client";

import { useMemo, useState, useEffect, type MouseEvent } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { motion, useReducedMotion, type Variants } from "framer-motion";
import AssessmentCard, { itemVariants } from "./assessment-card";
import type { RecruiterAssessmentItem } from "./types";
import styles from "./recruiter.module.css";

const container: Variants = {
  hidden: {},
  show: { transition: { staggerChildren: 0.05, delayChildren: 0.03 } },
};

type StateFilter = "ALL" | "PUBLISHED" | "DRAFT";

export default function AssessmentsLibrary({
  isAdmin,
  assessments,
  onNavigate,
}: {
  isAdmin: boolean;
  assessments: RecruiterAssessmentItem[];
  onNavigate?: (href: string) => boolean;
}) {
  const reduce = useReducedMotion();
  const searchParams = useSearchParams();

  const initialFilter = (): StateFilter => {
    const p = searchParams.get("filter")?.toLowerCase();
    if (p === "published") return "PUBLISHED";
    if (p === "drafts" || p === "draft") return "DRAFT";
    return "ALL";
  };

  const [query, setQuery] = useState("");
  const [stateFilter, setStateFilter] = useState<StateFilter>(initialFilter);
  const [orgFilter, setOrgFilter] = useState("ALL");

  useEffect(() => {
    setStateFilter(initialFilter());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  const organizations = useMemo(() => {
    const map = new Map<string, string>();
    for (const a of assessments) map.set(a.organizationId, a.organizationName);
    return Array.from(map.entries()).map(([id, name]) => ({ id, name }));
  }, [assessments]);

  const allVersions = useMemo(
    () => assessments.flatMap((a) => a.versions),
    [assessments]
  );
  const publishedCount = allVersions.filter((v) => v.state === "PUBLISHED").length;
  const draftCount = allVersions.length - publishedCount;
  const totalAttempts = allVersions.reduce((s, v) => s + v.attemptCount, 0);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return assessments.filter((a) => {
      if (orgFilter !== "ALL" && a.organizationId !== orgFilter) return false;
      if (stateFilter === "PUBLISHED" && !a.versions.some((v) => v.state === "PUBLISHED"))
        return false;
      if (stateFilter === "DRAFT" && !a.versions.some((v) => v.state === "DRAFT"))
        return false;
      if (!q) return true;
      return (
        a.organizationName.toLowerCase().includes(q) ||
        a.versions.some(
          (v) =>
            v.title.toLowerCase().includes(q) ||
            v.jobTitle.toLowerCase().includes(q)
        )
      );
    });
  }, [assessments, orgFilter, query, stateFilter]);

  function handleLink(e: MouseEvent<HTMLAnchorElement>, href: string) {
    if (onNavigate && onNavigate(href)) {
      e.preventDefault();
    }
  }

  return (
    <motion.div
      variants={container}
      initial={reduce ? false : "hidden"}
      animate="show"
    >
      <motion.header className={styles.head} variants={itemVariants}>
        <div>
          <p className={styles.eyebrow}>Assessment library</p>
          <h1>Build a fairer signal for every role.</h1>
          <p className={styles.sub}>
            Keep drafts, immutable published versions, and candidate outcomes
            connected to the work you are hiring for.
          </p>
        </div>

        <div className={styles.headActions}>
          {!isAdmin && (
            <Link
              href="/recruiter/assessments/new"
              className={styles.primaryCta}
              onClick={(e) => handleLink(e, "/recruiter/assessments/new")}
            >
              <span>Create assessment</span>
              <span aria-hidden="true">+</span>
            </Link>
          )}
        </div>
      </motion.header>

      {/* Unified 4-column Architectural KPI Ledger */}
      <section className={styles.kpiLedger} aria-label="Assessment summary">
        <motion.a
          href="/recruiter/assessments"
          onClick={(e) => {
            e.preventDefault();
            setStateFilter("ALL");
            setQuery("");
            setOrgFilter("ALL");
          }}
          className={`${styles.kpiCell} ${styles.kpiCellHighlight}`}
          variants={itemVariants}
        >
          <span className={styles.kpiLabel}>Assessments</span>
          <strong className={styles.kpiValue}>
            {assessments.length.toString().padStart(2, "0")}
          </strong>
          <span className={styles.kpiDetail}>
            Active in your organization-scoped library
          </span>
        </motion.a>

        <motion.a
          href="/recruiter/assessments?filter=published"
          onClick={(e) => {
            e.preventDefault();
            setStateFilter("PUBLISHED");
            setQuery("");
            setOrgFilter("ALL");
          }}
          className={`${styles.kpiCell} ${stateFilter === "PUBLISHED" ? styles.kpiCellActive : ""}`}
          variants={itemVariants}
        >
          <span className={styles.kpiLabel}>Published versions</span>
          <strong className={styles.kpiValue}>
            {publishedCount.toString().padStart(2, "0")}
          </strong>
          <span className={styles.kpiDetail}>
            Immutable versions ready for candidate invitations
          </span>
        </motion.a>

        <motion.a
          href="/recruiter/assessments?filter=drafts"
          onClick={(e) => {
            e.preventDefault();
            setStateFilter("DRAFT");
            setQuery("");
            setOrgFilter("ALL");
          }}
          className={`${styles.kpiCell} ${stateFilter === "DRAFT" ? styles.kpiCellActive : ""}`}
          variants={itemVariants}
        >
          <span className={styles.kpiLabel}>Draft versions</span>
          <strong className={styles.kpiValue}>
            {draftCount.toString().padStart(2, "0")}
          </strong>
          <span className={styles.kpiDetail}>
            Private and editable until publication
          </span>
        </motion.a>

        <motion.a
          href="/recruiter/assessments?filter=published"
          onClick={(e) => {
            e.preventDefault();
            setStateFilter("PUBLISHED");
            setQuery("");
            setOrgFilter("ALL");
          }}
          className={styles.kpiCell}
          variants={itemVariants}
        >
          <span className={styles.kpiLabel}>Candidate attempts</span>
          <strong className={styles.kpiValue}>
            {totalAttempts.toString().padStart(2, "0")}
          </strong>
          <span className={styles.kpiDetail}>
            Total attempts recorded across all versions
          </span>
        </motion.a>
      </section>

      {/* Search & Filter Toolbar */}
      <motion.div className={styles.toolbar} variants={itemVariants}>
        <div className={styles.searchWrap}>
          <svg
            className={styles.searchIcon}
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.1"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <circle cx="11" cy="11" r="7" />
            <path d="M21 21l-4.35-4.35" />
          </svg>
          <input
            type="search"
            className={styles.searchInput}
            placeholder="Search by title, role, or organization…"
            aria-label="Search assessments"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>

        <div className={styles.filterGroup}>
          <div className={styles.tabs} role="tablist" aria-label="Filter by state">
            {(
              [
                { id: "ALL", label: "All" },
                { id: "PUBLISHED", label: "Published" },
                { id: "DRAFT", label: "Drafts" },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={stateFilter === t.id}
                data-active={stateFilter === t.id}
                className={styles.tab}
                onClick={() => setStateFilter(t.id)}
              >
                {t.label}
              </button>
            ))}
          </div>

          {organizations.length > 1 && (
            <select
              className={styles.orgSelect}
              aria-label="Filter by organization"
              value={orgFilter}
              onChange={(e) => setOrgFilter(e.target.value)}
            >
              <option value="ALL">All organizations</option>
              {organizations.map((org) => (
                <option key={org.id} value={org.id}>
                  {org.name}
                </option>
              ))}
            </select>
          )}
        </div>
      </motion.div>

      {/* Assessments Grid */}
      {filtered.length ? (
        <section className={styles.grid} aria-label="Assessments">
          {filtered.map((assessment) => (
            <AssessmentCard
              key={assessment.id}
              assessment={assessment}
              isAdmin={isAdmin}
              onNavigate={onNavigate}
            />
          ))}
        </section>
      ) : (
        <motion.section className={styles.empty} variants={itemVariants}>
          <h3>
            {assessments.length
              ? "No assessments match your filters"
              : isAdmin
                ? "No assessments to review yet"
                : "Your assessment library starts here"}
          </h3>
          <p>
            {assessments.length
              ? "Try clearing your search or switching the status filter."
              : isAdmin
                ? "Recruiters create assessments. New assessments will appear here for you to review and edit."
                : "Create a role-specific draft, add questions, then validate its content before publishing an immutable version."}
          </p>
          {assessments.length ? (
            <button
              type="button"
              className={styles.clearBtn}
              onClick={() => {
                setQuery("");
                setStateFilter("ALL");
                setOrgFilter("ALL");
              }}
            >
              Clear filters
            </button>
          ) : (
            !isAdmin && (
              <Link
                href="/recruiter/assessments/new"
                className={styles.primaryCta}
                onClick={(e) => handleLink(e, "/recruiter/assessments/new")}
              >
                Create your first assessment →
              </Link>
            )
          )}
        </motion.section>
      )}

      <motion.p className={styles.notice} variants={itemVariants}>
        Drafts are private to their owner. Other recruiters&apos; private work
        is not included in this list. Up to 100 assessments are shown.
      </motion.p>
    </motion.div>
  );
}
