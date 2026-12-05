"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { RevokeRecruiter } from "./admin-controls";
import styles from "./admin.module.css";

export type AdminMembershipRow = {
  id: string;
  userName: string;
  userEmail: string;
  organizationName: string;
};

export type AdminOrganizationRow = {
  id: string;
  name: string;
  status: "ACTIVE" | "DISABLED";
  memberCount: number;
  assessmentCount: number;
};

export type AdminUserRow = {
  id: string;
  name: string;
  email: string;
  platformRole: "ADMIN" | "CANDIDATE";
  status: "ACTIVE" | "DISABLED";
  organizations: string[];
};

export type AdminAccessRequestRow = {
  id: string;
  organizationName: string;
  userName: string;
  userEmail: string;
  createdAt: string;
};

type TabKey = "memberships" | "organizations" | "users" | "requests";

export default function AdminDirectory({
  currentUserId,
  memberships,
  organizations,
  users,
  accessRequests,
}: {
  currentUserId: string;
  memberships: AdminMembershipRow[];
  organizations: AdminOrganizationRow[];
  users: AdminUserRow[];
  accessRequests: AdminAccessRequestRow[];
}) {
  const router = useRouter();
  const [tab, setTab] = useState<TabKey>(
    accessRequests.length > 0 ? "requests" : "memberships",
  );
  const [query, setQuery] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [editingOrgId, setEditingOrgId] = useState<string | null>(null);
  const [editingOrgName, setEditingOrgName] = useState("");
  const [feedback, setFeedback] = useState<{ kind: "success" | "error"; text: string } | null>(null);

  const q = query.trim().toLowerCase();

  const filteredMemberships = memberships.filter(
    m =>
      !q ||
      m.userName.toLowerCase().includes(q) ||
      m.userEmail.toLowerCase().includes(q) ||
      m.organizationName.toLowerCase().includes(q),
  );

  const filteredOrganizations = organizations.filter(
    o => !q || o.name.toLowerCase().includes(q) || o.status.toLowerCase().includes(q),
  );

  const filteredUsers = users.filter(
    u =>
      !q ||
      u.name.toLowerCase().includes(q) ||
      u.email.toLowerCase().includes(q) ||
      u.platformRole.toLowerCase().includes(q) ||
      u.organizations.some(org => org.toLowerCase().includes(q)),
  );

  const filteredRequests = accessRequests.filter(
    r =>
      !q ||
      r.userName.toLowerCase().includes(q) ||
      r.userEmail.toLowerCase().includes(q) ||
      r.organizationName.toLowerCase().includes(q),
  );

  async function toggleOrgStatus(org: AdminOrganizationRow) {
    const nextStatus = org.status === "ACTIVE" ? "DISABLED" : "ACTIVE";
    const verb = nextStatus === "DISABLED" ? "Disable" : "Re-enable";
    if (!confirm(`${verb} organization “${org.name}”?`)) return;
    setBusyId(org.id);
    setFeedback(null);
    try {
      const res = await fetch(`/api/admin/organizations/${org.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Unable to update organization.");
      setFeedback({
        kind: "success",
        text: `Organization “${org.name}” is now ${nextStatus.toLowerCase()}.`,
      });
      router.refresh();
    } catch (e) {
      setFeedback({
        kind: "error",
        text: e instanceof Error ? e.message : "Unable to update organization.",
      });
    } finally {
      setBusyId(null);
    }
  }

  async function saveOrgName(event: FormEvent, orgId: string) {
    event.preventDefault();
    const trimmed = editingOrgName.trim();
    if (!trimmed) return;
    setBusyId(orgId);
    setFeedback(null);
    try {
      const res = await fetch(`/api/admin/organizations/${orgId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: trimmed }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Unable to rename organization.");
      setEditingOrgId(null);
      setFeedback({ kind: "success", text: `Organization renamed to “${trimmed}”.` });
      router.refresh();
    } catch (e) {
      setFeedback({
        kind: "error",
        text: e instanceof Error ? e.message : "Unable to rename organization.",
      });
    } finally {
      setBusyId(null);
    }
  }

  async function toggleUserStatus(user: AdminUserRow) {
    const nextStatus = user.status === "ACTIVE" ? "DISABLED" : "ACTIVE";
    const verb = nextStatus === "DISABLED" ? "Disable" : "Re-enable";
    if (
      !confirm(
        `${verb} account for ${user.email}?${
          nextStatus === "DISABLED" ? " All active sessions will be signed out." : ""
        }`,
      )
    ) {
      return;
    }
    setBusyId(user.id);
    setFeedback(null);
    try {
      const res = await fetch(`/api/admin/users/${user.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Unable to update user account.");
      setFeedback({
        kind: "success",
        text: `Account ${user.email} is now ${nextStatus.toLowerCase()}.`,
      });
      router.refresh();
    } catch (e) {
      setFeedback({
        kind: "error",
        text: e instanceof Error ? e.message : "Unable to update user account.",
      });
    } finally {
      setBusyId(null);
    }
  }

  async function reviewRequest(req: AdminAccessRequestRow, decision: "APPROVED" | "REJECTED") {
    const verb = decision === "APPROVED" ? "Approve" : "Reject";
    if (!confirm(`${verb} recruiter access request from ${req.userEmail} for “${req.organizationName}”?`)) {
      return;
    }
    setBusyId(req.id);
    setFeedback(null);
    try {
      const res = await fetch(`/api/admin/access-requests/${req.id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ decision }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Unable to process request.");
      setFeedback({
        kind: "success",
        text:
          decision === "APPROVED"
            ? `Approved ${req.userEmail} for “${req.organizationName}”.`
            : `Rejected request from ${req.userEmail}.`,
      });
      router.refresh();
    } catch (e) {
      setFeedback({
        kind: "error",
        text: e instanceof Error ? e.message : "Unable to process request.",
      });
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section className={styles.panel} aria-label="Platform directory">
      <div className={styles.directoryBar}>
        <div className={styles.tabs} role="tablist" aria-label="Admin directory sections">
          <button
            type="button"
            role="tab"
            aria-selected={tab === "memberships"}
            data-active={tab === "memberships"}
            className={styles.tab}
            onClick={() => setTab("memberships")}
          >
            Memberships ({memberships.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "organizations"}
            data-active={tab === "organizations"}
            className={styles.tab}
            onClick={() => setTab("organizations")}
          >
            Organizations ({organizations.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "users"}
            data-active={tab === "users"}
            className={styles.tab}
            onClick={() => setTab("users")}
          >
            Users ({users.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "requests"}
            data-active={tab === "requests"}
            className={styles.tab}
            onClick={() => setTab("requests")}
          >
            Requests ({accessRequests.length})
          </button>
        </div>

        <div className={styles.searchWrap}>
          <svg
            className={styles.searchIcon}
            width="15"
            height="15"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <circle cx="11" cy="11" r="8" />
            <path d="m21 21-4.3-4.3" />
          </svg>
          <input
            type="search"
            className={styles.searchInput}
            placeholder="Search name, email, or org…"
            aria-label="Filter directory"
            value={query}
            onChange={e => setQuery(e.target.value)}
          />
        </div>
      </div>

      {feedback && (
        <div className={styles.feedback} aria-live="polite">
          <p
            className={feedback.kind === "success" ? styles.success : styles.error}
            role={feedback.kind === "error" ? "alert" : "status"}
          >
            {feedback.text}
          </p>
        </div>
      )}

      {tab === "memberships" && (
        !filteredMemberships.length ? (
          <div className={styles.emptyState}>
            <span className={styles.emptyMark} aria-hidden="true">◇</span>
            <h3>{q ? "No matching memberships" : "No recruiter access granted yet"}</h3>
            <p>
              {q
                ? "Try a different search term."
                : "Grant an existing registered user access to an active organization using the form above."}
            </p>
          </div>
        ) : (
          <ul className={styles.memberList}>
            {filteredMemberships.map(m => (
              <li className={styles.memberRow} key={m.id}>
                <div className={styles.memberLeft}>
                  <span className={styles.avatar} aria-hidden="true">
                    {m.userName.trim()[0]?.toUpperCase() || "?"}
                  </span>
                  <div className={styles.memberMeta}>
                    <div className={styles.memberNameRow}>
                      <strong>{m.userName}</strong>
                      <span className={styles.orgPill}>{m.organizationName}</span>
                    </div>
                    <span className={styles.memberEmail}>{m.userEmail}</span>
                  </div>
                </div>
                <RevokeRecruiter id={m.id} />
              </li>
            ))}
          </ul>
        )
      )}

      {tab === "organizations" && (
        !filteredOrganizations.length ? (
          <div className={styles.emptyState}>
            <span className={styles.emptyMark} aria-hidden="true">◇</span>
            <h3>No organizations found</h3>
            <p>{q ? "Try a different search term." : "Create your first organization above."}</p>
          </div>
        ) : (
          <ul className={styles.memberList}>
            {filteredOrganizations.map(org => {
              const isEditing = editingOrgId === org.id;
              return (
                <li className={styles.memberRow} key={org.id}>
                  <div className={styles.memberLeft}>
                    <span className={styles.avatar} aria-hidden="true">
                      {org.name.trim()[0]?.toUpperCase() || "O"}
                    </span>
                    <div className={styles.memberMeta}>
                      <div className={styles.memberNameRow}>
                        <strong>{org.name}</strong>
                        <span
                          className={`${styles.statusPill} ${
                            org.status === "ACTIVE"
                              ? styles.statusPillActive
                              : styles.statusPillDisabled
                          }`}
                        >
                          {org.status}
                        </span>
                      </div>
                      <span className={styles.memberEmail}>
                        {org.memberCount} {org.memberCount === 1 ? "recruiter" : "recruiters"} ·{" "}
                        {org.assessmentCount}{" "}
                        {org.assessmentCount === 1 ? "assessment" : "assessments"}
                      </span>
                    </div>
                  </div>
                  <div className={styles.rowActions}>
                    {isEditing ? (
                      <form
                        className={styles.inlineForm}
                        onSubmit={e => void saveOrgName(e, org.id)}
                      >
                        <input
                          className={styles.inlineInput}
                          value={editingOrgName}
                          maxLength={160}
                          required
                          disabled={busyId === org.id}
                          aria-label="New organization name"
                          onChange={e => setEditingOrgName(e.target.value)}
                        />
                        <button
                          type="submit"
                          className={styles.approveButton}
                          disabled={busyId === org.id}
                        >
                          Save
                        </button>
                        <button
                          type="button"
                          className={styles.secondaryButton}
                          disabled={busyId === org.id}
                          onClick={() => setEditingOrgId(null)}
                        >
                          Cancel
                        </button>
                      </form>
                    ) : (
                      <>
                        <button
                          type="button"
                          className={styles.secondaryButton}
                          disabled={busyId === org.id}
                          onClick={() => {
                            setEditingOrgId(org.id);
                            setEditingOrgName(org.name);
                          }}
                        >
                          Rename
                        </button>
                        <button
                          type="button"
                          className={
                            org.status === "ACTIVE"
                              ? styles.revokeButton
                              : styles.approveButton
                          }
                          disabled={busyId === org.id}
                          onClick={() => void toggleOrgStatus(org)}
                        >
                          {busyId === org.id
                            ? "Updating…"
                            : org.status === "ACTIVE"
                              ? "Disable"
                              : "Re-enable"}
                        </button>
                      </>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )
      )}

      {tab === "users" && (
        !filteredUsers.length ? (
          <div className={styles.emptyState}>
            <span className={styles.emptyMark} aria-hidden="true">◇</span>
            <h3>No matching users</h3>
            <p>Try a different search term.</p>
          </div>
        ) : (
          <ul className={styles.memberList}>
            {filteredUsers.map(u => {
              const isSelf = u.id === currentUserId;
              return (
                <li className={styles.memberRow} key={u.id}>
                  <div className={styles.memberLeft}>
                    <span className={styles.avatar} aria-hidden="true">
                      {u.name.trim()[0]?.toUpperCase() || "?"}
                    </span>
                    <div className={styles.memberMeta}>
                      <div className={styles.memberNameRow}>
                        <strong>{u.name}</strong>
                        <span className={styles.statusPill}>{u.platformRole}</span>
                        <span
                          className={`${styles.statusPill} ${
                            u.status === "ACTIVE"
                              ? styles.statusPillActive
                              : styles.statusPillDisabled
                          }`}
                        >
                          {u.status}
                        </span>
                        {u.organizations.map(orgName => (
                          <span className={styles.orgPill} key={orgName}>
                            {orgName}
                          </span>
                        ))}
                      </div>
                      <span className={styles.memberEmail}>{u.email}</span>
                    </div>
                  </div>
                  <div className={styles.rowActions}>
                    <button
                      type="button"
                      className={
                        u.status === "ACTIVE" ? styles.revokeButton : styles.approveButton
                      }
                      disabled={busyId === u.id || isSelf}
                      title={isSelf ? "You cannot disable your own account" : undefined}
                      onClick={() => void toggleUserStatus(u)}
                    >
                      {isSelf
                        ? "Current admin"
                        : busyId === u.id
                          ? "Updating…"
                          : u.status === "ACTIVE"
                            ? "Disable account"
                            : "Enable account"}
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )
      )}

      {tab === "requests" && (
        !filteredRequests.length ? (
          <div className={styles.emptyState}>
            <span className={styles.emptyMark} aria-hidden="true">◇</span>
            <h3>{q ? "No matching access requests" : "No pending recruiter requests"}</h3>
            <p>
              {q
                ? "Try a different search term."
                : "Pending requests from users asking for recruiter access will appear here."}
            </p>
          </div>
        ) : (
          <ul className={styles.memberList}>
            {filteredRequests.map(req => (
              <li className={styles.memberRow} key={req.id}>
                <div className={styles.memberLeft}>
                  <span className={styles.avatar} aria-hidden="true">
                    {req.userName.trim()[0]?.toUpperCase() || "?"}
                  </span>
                  <div className={styles.memberMeta}>
                    <div className={styles.memberNameRow}>
                      <strong>{req.userName}</strong>
                      <span className={styles.orgPill}>Requested: {req.organizationName}</span>
                    </div>
                    <span className={styles.memberEmail}>
                      {req.userEmail} · {req.createdAt}
                    </span>
                  </div>
                </div>
                <div className={styles.rowActions}>
                  <button
                    type="button"
                    className={styles.approveButton}
                    disabled={busyId === req.id}
                    onClick={() => void reviewRequest(req, "APPROVED")}
                  >
                    Approve
                  </button>
                  <button
                    type="button"
                    className={styles.revokeButton}
                    disabled={busyId === req.id}
                    onClick={() => void reviewRequest(req, "REJECTED")}
                  >
                    Reject
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )
      )}
    </section>
  );
}
