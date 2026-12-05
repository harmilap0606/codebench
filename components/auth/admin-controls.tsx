"use client";
import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import styles from "./admin.module.css";
type Organization = { id: string; name: string };
export default function AdminControls({ organizations }: { organizations: Organization[] }) {
  const router = useRouter(); const [busy, setBusy] = useState(false); const [message, setMessage] = useState(""); const [error, setError] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>, type: "organization" | "recruiter") {
    event.preventDefault(); const form = event.currentTarget; const data = new FormData(form); setBusy(true); setMessage(""); setError("");
    const payload = type === "organization" ? { name: String(data.get("name") ?? "") } : { email: String(data.get("email") ?? ""), organizationId: String(data.get("organizationId") ?? "") };
    try {
      const response = await fetch(type === "organization" ? "/api/admin/organizations" : "/api/admin/memberships", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      const result = await response.json(); if (!response.ok) throw new Error(result.error ?? "Unable to save.");
      form.reset(); setMessage(type === "organization" ? "Organization created." : "Recruiter access granted. It is available on the user's next page load."); router.refresh();
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to connect."); } finally { setBusy(false); }
  }
  return <>
    <div className={styles.formsGrid}>
      <section className={styles.card} aria-labelledby="create-org-heading">
        <div className={styles.cardHead}>
          <h3 id="create-org-heading">Create organization</h3>
          <p>Organizations isolate assessments, candidate invitations, and recruiter permissions.</p>
        </div>
        <form className={styles.form} onSubmit={event => submit(event, "organization")}>
          <div className={styles.field}>
            <label className={styles.label} htmlFor="organization-name">Organization name</label>
            <input className={styles.input} id="organization-name" name="name" placeholder="e.g. Acme Engineering" maxLength={160} required disabled={busy}/>
          </div>
          <div className={styles.formFooter}>
            <button className={styles.button} disabled={busy}>{busy ? "Creating…" : "Create organization"}</button>
          </div>
        </form>
      </section>

      <section className={styles.card} aria-labelledby="grant-recruiter-heading">
        <div className={styles.cardHead}>
          <h3 id="grant-recruiter-heading">Grant recruiter access</h3>
          <p>The person must register an account first. No invitation email is sent in this step.</p>
        </div>
        <form className={styles.form} onSubmit={event => submit(event, "recruiter")}>
          <div className={styles.field}>
            <label className={styles.label} htmlFor="organizationId">Organization</label>
            <select className={styles.select} name="organizationId" id="organizationId" required disabled={busy || organizations.length === 0} defaultValue="">
              <option value="" disabled>Select an organization</option>
              {organizations.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}
            </select>
          </div>
          <div className={styles.field}>
            <label className={styles.label} htmlFor="recruiter-email">Registered email</label>
            <input className={styles.input} id="recruiter-email" name="email" type="email" placeholder="recruiter@company.com" maxLength={254} required disabled={busy}/>
          </div>
          <div className={styles.formFooter}>
            <button className={styles.button} disabled={busy || organizations.length === 0}>{busy ? "Granting…" : "Grant recruiter access"}</button>
          </div>
        </form>
      </section>
    </div>
    {(message || error) && (
      <div className={styles.feedback} aria-live="polite">
        {message && <p className={styles.success} role="status">{message}</p>}
        {error && <p className={styles.error} role="alert">{error}</p>}
      </div>
    )}
  </>;
}
export function RevokeRecruiter({ id }: { id: string }) {
  const router = useRouter(); const [busy, setBusy] = useState(false); const [error, setError] = useState("");
  async function revoke() {
    if (!confirm("Revoke recruiter access for this organization?")) return;
    setBusy(true); setError("");
    try { const response = await fetch(`/api/admin/memberships/${id}`, { method: "DELETE" }); const data = await response.json(); if (!response.ok) throw new Error(data.error ?? "Unable to revoke."); router.refresh(); }
    catch (e) { setError(e instanceof Error ? e.message : "Unable to connect."); } finally { setBusy(false); }
  }
  return <span className={styles.revokeWrap}>
    {error && <span className={styles.revokeError} role="alert">{error}</span>}
    <button type="button" className={styles.revokeButton} disabled={busy} onClick={revoke}>{busy ? "Revoking…" : "Revoke access"}</button>
  </span>;
}
