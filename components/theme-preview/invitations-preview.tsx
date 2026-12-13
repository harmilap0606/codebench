"use client";

import { useState, type FormEvent } from "react";
import {
  queuePreviewInvitations,
  resendPreviewInvitation,
  revokePreviewInvitation,
  type PreviewInvitation,
} from "@/lib/invitations/preview-invitations";
import authoringStyles from "@/components/authoring/authoring.module.css";
import validationStyles from "@/components/authoring/validation-panel.module.css";

export type PublishedVersionOption = {
  assessmentId: string;
  title: string;
  version: number;
  organizationName: string;
  durationMinutes: number;
  targetMarks: string;
};

function formatExpiry(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString("en-US", {
    month: "short",
    day: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function InvitationsPreview({
  invitations,
  onInvitationsChange,
  publishedVersions,
  lockedVersion,
  embedded = false,
  onNavigate,
}: {
  invitations: PreviewInvitation[];
  onInvitationsChange: (
    updater: PreviewInvitation[] | ((prev: PreviewInvitation[]) => PreviewInvitation[]),
  ) => void;
  publishedVersions: PublishedVersionOption[];
  lockedVersion?: PublishedVersionOption;
  embedded?: boolean;
  onNavigate?: (href: string) => boolean;
}) {
  const [selectedKey, setSelectedKey] = useState<string>(() => {
    const first = lockedVersion ?? publishedVersions[0];
    return first ? `${first.assessmentId}::${first.version}` : "asmt-1::2";
  });
  const [emailsInput, setEmailsInput] = useState("");
  const [hoursInput, setHoursInput] = useState(72);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const activeVersion =
    lockedVersion ??
    publishedVersions.find((item) => `${item.assessmentId}::${item.version}` === selectedKey) ??
    publishedVersions[0];

  const visibleRows = activeVersion
    ? invitations.filter(
        (row) =>
          row.assessmentId === activeVersion.assessmentId &&
          row.version === activeVersion.version,
      )
    : invitations;

  const acceptedCount = visibleRows.filter((r) => r.state === "ACCEPTED").length;
  const pendingCount = visibleRows.filter((r) => r.state === "PENDING").length;
  const revokedCount = visibleRows.filter((r) => r.state === "REVOKED").length;

  function handleQueue(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!activeVersion) return;
    setError("");
    setMessage("");

    const result = queuePreviewInvitations({
      existingRows: invitations,
      rawEmails: emailsInput,
      expiresInHours: hoursInput,
      assessmentId: activeVersion.assessmentId,
      assessmentTitle: activeVersion.title,
      version: activeVersion.version,
    });

    if (!result.ok) {
      setError(result.error ?? "Unable to queue invitations.");
      return;
    }

    onInvitationsChange(result.nextRows);
    setMessage(result.message ?? "Invitations queued.");
    if (result.createdCount > 0) {
      setEmailsInput("");
    }
  }

  function handleResend(row: PreviewInvitation) {
    setError("");
    onInvitationsChange((prev) => resendPreviewInvitation(prev, row.id, hoursInput));
    setMessage(
      `New link queued for ${row.email}. The previous invitation link is now invalid.`,
    );
  }

  function handleRevoke(row: PreviewInvitation) {
    setError("");
    onInvitationsChange((prev) => revokePreviewInvitation(prev, row.id));
    setMessage(`Revoked invitation for ${row.email}. Its link no longer grants access.`);
  }

  const formPanel = (
    <section className={authoringStyles.panel}>
      <div className={authoringStyles.panelHeaderRow}>
        <div>
          <h2>Send candidate invitations</h2>
          <span className={authoringStyles.small}>
            Bound to {activeVersion ? `${activeVersion.title} (v${activeVersion.version})` : "published version"} · recipient email must match on sign-in
          </span>
        </div>
      </div>

      <form className={authoringStyles.inviteForm} onSubmit={handleQueue}>
        {!lockedVersion && publishedVersions.length > 0 && (
          <div className={authoringStyles.compactField}>
            <label className={authoringStyles.label} htmlFor="preview-invite-assessment">
              Published assessment version
            </label>
            <select
              id="preview-invite-assessment"
              className={authoringStyles.select}
              value={selectedKey}
              onChange={(e) => {
                setSelectedKey(e.target.value);
                setError("");
                setMessage("");
              }}
            >
              {publishedVersions.map((ver) => (
                <option
                  key={`${ver.assessmentId}::${ver.version}`}
                  value={`${ver.assessmentId}::${ver.version}`}
                >
                  {ver.title} — Published v{ver.version} ({ver.organizationName})
                </option>
              ))}
            </select>
          </div>
        )}

        <div className={authoringStyles.compactField}>
          <label className={authoringStyles.label} htmlFor="preview-invitation-emails">
            Candidate emails (one per line or comma-separated; max 20)
          </label>
          <textarea
            id="preview-invitation-emails"
            name="emails"
            rows={3}
            className={`${authoringStyles.textarea} ${authoringStyles.compactTextarea}`}
            placeholder="alex.rivera@example.com, samira.patel@example.com"
            value={emailsInput}
            onChange={(e) => {
              setEmailsInput(e.target.value);
              if (error) setError("");
            }}
          />
        </div>

        <div className={authoringStyles.inviteFormBar}>
          <div className={authoringStyles.inlineField}>
            <label className={authoringStyles.label} htmlFor="preview-invitation-hours">
              Link validity (hours)
            </label>
            <input
              id="preview-invitation-hours"
              name="hours"
              type="number"
              min={1}
              max={168}
              className={`${authoringStyles.input} ${authoringStyles.inviteHoursInput}`}
              value={hoursInput}
              onChange={(e) => setHoursInput(Number(e.target.value))}
            />
          </div>
          <button type="submit" className={authoringStyles.button}>
            Queue invitation emails
          </button>
        </div>

        {error && (
          <p className={authoringStyles.error} role="alert" style={{ margin: 0 }}>
            {error}
          </p>
        )}
        {message && (
          <p className={authoringStyles.notice} role="status" style={{ margin: 0 }}>
            {message}
          </p>
        )}
      </form>
    </section>
  );

  const listPanel = (
    <section className={authoringStyles.panel}>
      <div className={authoringStyles.panelHeaderRow}>
        <h2>Invited candidates</h2>
        <span className={authoringStyles.small}>
          {visibleRows.length} total · {acceptedCount} accepted · {pendingCount} pending
        </span>
      </div>

      {visibleRows.length === 0 ? (
        <p className={authoringStyles.small} style={{ margin: "12px 0 0" }}>
          No candidates invited to this version yet. Enter one or more email addresses above to
          queue invitations.
        </p>
      ) : (
        <div className={authoringStyles.savedList}>
          {visibleRows.map((row, idx) => {
            const rowIndex = String(idx + 1).padStart(2, "0");
            const stateToneClass =
              row.state === "ACCEPTED"
                ? authoringStyles.inviteStateGood
                : row.state === "REVOKED"
                  ? authoringStyles.inviteStateDanger
                  : "";
            return (
              <article className={authoringStyles.savedRow} key={row.id}>
                <div className={authoringStyles.inviteRowTop}>
                  <span className={authoringStyles.savedIndex}>{rowIndex}</span>
                  <strong className={authoringStyles.inviteEmail}>{row.email}</strong>
                  <span className={`${authoringStyles.inviteStatus} ${stateToneClass}`}>
                    {row.state} · {row.deliveryState}
                  </span>
                </div>

                <div className={authoringStyles.savedRowBottom}>
                  <p className={authoringStyles.savedMeta}>
                    <span>Expires {formatExpiry(row.expiresAt)}</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {row.attempts} send attempt{row.attempts === 1 ? "" : "s"}
                    </span>
                  </p>
                  <div className={authoringStyles.savedActions}>
                    <button
                      type="button"
                      className={authoringStyles.savedActionBtn}
                      disabled={row.state === "ACCEPTED"}
                      onClick={() => handleResend(row)}
                    >
                      Resend new link
                    </button>
                    <button
                      type="button"
                      className={`${authoringStyles.savedActionBtn} ${authoringStyles.savedActionDanger}`}
                      disabled={row.state === "REVOKED"}
                      onClick={() => handleRevoke(row)}
                    >
                      Revoke
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );

  if (embedded) {
    return (
      <div className={authoringStyles.stack} style={{ marginTop: 18 }}>
        {formPanel}
        {listPanel}
      </div>
    );
  }

  return (
    <div className={authoringStyles.assessmentDetailPage}>
      <div className={authoringStyles.breadcrumbBar}>
        <a
          href="/recruiter/assessments"
          className={authoringStyles.breadcrumbLink}
          onClick={(e) => {
            e.preventDefault();
            onNavigate?.("/recruiter/assessments");
          }}
        >
          ← All assessments
        </a>
        <p className={authoringStyles.resultsLink}>
          <a
            href="/recruiter/assessments/overview/asmt-1"
            onClick={(e) => {
              e.preventDefault();
              onNavigate?.("/recruiter/assessments/overview/asmt-1");
            }}
          >
            View leaderboard &amp; results →
          </a>
        </p>
      </div>

      <header className={authoringStyles.heading}>
        <div className={authoringStyles.headingMain}>
          <div className={authoringStyles.headingTopRow}>
            <span className={`${authoringStyles.badge} ${authoringStyles.badgePublished}`}>
              PUBLISHED · VERSION {activeVersion?.version ?? 1}
            </span>
            <p className={authoringStyles.headingMeta}>
              {activeVersion?.organizationName ?? "Kestrel Software"} ·{" "}
              {activeVersion?.durationMinutes ?? 45} min · {activeVersion?.targetMarks ?? "100.00"}{" "}
              pts
            </p>
          </div>
          <h1>Candidate invitations</h1>
        </div>
        <span className={`${authoringStyles.headingStatus} ${authoringStyles.headingStatusSaved}`}>
          {visibleRows.length} invited · {acceptedCount} accepted
        </span>
      </header>

      <div className={authoringStyles.studioLayout}>
        <div className={authoringStyles.studioMain}>
          {formPanel}
          {listPanel}
        </div>

        <aside className={authoringStyles.studioRail} aria-label="Invitation delivery summary">
          <section className={validationStyles.panel}>
            <div className={validationStyles.head}>
              <h2 className={validationStyles.title}>Invitation summary</h2>
              <span className={`${validationStyles.statusChip} ${validationStyles.statusGood}`}>
                v{activeVersion?.version ?? 1} Live
              </span>
            </div>

            <div className={authoringStyles.inviteRailGrid}>
              <div className={authoringStyles.quotaCell}>
                <span className={authoringStyles.quotaCellLabel}>Total</span>
                <span className={authoringStyles.quotaCellValue}>{visibleRows.length}</span>
              </div>
              <div className={authoringStyles.quotaCell}>
                <span className={authoringStyles.quotaCellLabel}>Accepted</span>
                <span className={authoringStyles.quotaCellValue}>{acceptedCount}</span>
              </div>
              <div className={authoringStyles.quotaCell}>
                <span className={authoringStyles.quotaCellLabel}>Pending</span>
                <span className={authoringStyles.quotaCellValue}>{pendingCount}</span>
              </div>
              <div className={authoringStyles.quotaCell}>
                <span className={authoringStyles.quotaCellLabel}>Revoked</span>
                <span className={authoringStyles.quotaCellValue}>{revokedCount}</span>
              </div>
            </div>

            <p className={validationStyles.notice} style={{ marginTop: 12 }}>
              Opening an invitation email does not start the exam timer. Candidates explicitly start
              their timed attempt after signing in.
            </p>

            <div className={validationStyles.actions}>
              <button
                type="button"
                className={`${validationStyles.button} ${validationStyles.buttonSecondary}`}
                onClick={() => onNavigate?.("/recruiter/assessments/asmt-1")}
              >
                Open Draft Editor
              </button>
              <button
                type="button"
                className={`${validationStyles.button} ${validationStyles.buttonSecondary}`}
                onClick={() => onNavigate?.("/recruiter/assessments/overview/asmt-1")}
              >
                View Leaderboard
              </button>
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}
