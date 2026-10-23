"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import styles from "./identity.module.css";

type Organization = { id: string; name: string };
type AccessRequest = {
  id: string;
  name: string;
  email: string;
  emailVerified: boolean;
  organizationName: string;
  createdAt: string;
};

export default function RecruiterAccessRequests({ requests, organizations }: { requests: AccessRequest[]; organizations: Organization[] }) {
  if (!requests.length) {
    return <section className={styles.panel}><h2>Recruiter access requests</h2><p className={styles.muted}>There are no pending requests.</p></section>;
  }
  return <section className={styles.panel}>
    <h2>Recruiter access requests</h2>
    <p className={styles.muted}>Review each request and choose the organization for the recruiter grant. Approval enables access only to the selected organization.</p>
    <ul className={styles.list}>{requests.map(request => <RequestRow key={request.id} request={request} organizations={organizations}/>)}</ul>
  </section>;
}

function RequestRow({ request, organizations }: { request: AccessRequest; organizations: Organization[] }) {
  const router = useRouter();
  const [organizationId, setOrganizationId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function review(decision: "APPROVE" | "REJECT") {
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`/api/admin/recruiter-requests/${request.id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ decision, ...(decision === "APPROVE" ? { organizationId } : {}) }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Unable to review request.");
      router.refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to connect.");
    } finally {
      setBusy(false);
    }
  }

  return <li className={styles.accessRequestRow}>
    <div>
      <strong>{request.name}</strong>
      <small>{request.email}</small>
      <small>Requested organization: {request.organizationName}</small>
      <small>{request.emailVerified ? "Email verified" : "Email verification required before approval"}</small>
      <small>Submitted {new Date(request.createdAt).toLocaleDateString()}</small>
    </div>
    <div className={styles.accessRequestActions}>
      <label className={styles.srOnly} htmlFor={`organization-${request.id}`}>Organization to grant access to</label>
      <select className={styles.select} id={`organization-${request.id}`} value={organizationId} onChange={event => setOrganizationId(event.target.value)} disabled={busy || !organizations.length}>
        <option value="">Select organization to approve</option>
        {organizations.map(organization => <option key={organization.id} value={organization.id}>{organization.name}</option>)}
      </select>
      <div className={styles.actions}>
        <button type="button" className={styles.button} disabled={busy || !organizationId || !request.emailVerified} onClick={() => void review("APPROVE")}>{busy ? "Please wait…" : "Approve & grant access"}</button>
        <button type="button" className={`${styles.button} ${styles.secondary}`} disabled={busy} onClick={() => void review("REJECT")}>Decline</button>
      </div>
      {error && <p className={styles.error} role="alert">{error}</p>}
    </div>
  </li>;
}
