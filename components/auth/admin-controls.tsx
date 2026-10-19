"use client";
import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import styles from "./identity.module.css";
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
  return <><div className={styles.grid}>
    <section className={styles.panel}><h2>Create organization</h2><form onSubmit={event => submit(event, "organization")}><label className={styles.label} htmlFor="organization-name">Organization name</label><input className={styles.input} id="organization-name" name="name" maxLength={160} required disabled={busy}/><button className={`${styles.button} ${styles.full}`} disabled={busy}>Create organization</button></form></section>
    <section className={styles.panel}><h2>Grant recruiter access</h2><p className={styles.muted}>The person must register an account first. No invitation email is sent in this step.</p><form onSubmit={event => submit(event, "recruiter")}>
      <label className={styles.label} htmlFor="organizationId">Organization</label><select className={styles.select} name="organizationId" id="organizationId" required disabled={busy || organizations.length === 0} defaultValue=""><option value="" disabled>Select an organization</option>{organizations.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}</select>
      <label className={styles.label} htmlFor="recruiter-email">Registered email</label><input className={styles.input} id="recruiter-email" name="email" type="email" maxLength={254} required disabled={busy}/><button className={`${styles.button} ${styles.full}`} disabled={busy || organizations.length === 0}>Grant recruiter access</button></form></section>
    </div><div className={styles.feedback} aria-live="polite">{message && <p>{message}</p>}{error && <p className={styles.error} role="alert">{error}</p>}</div></>;
}
export function RevokeRecruiter({ id }: { id: string }) {
  const router = useRouter(); const [busy, setBusy] = useState(false); const [error, setError] = useState("");
  async function revoke() {
    if (!confirm("Revoke recruiter access for this organization?")) return;
    setBusy(true); setError("");
    try { const response = await fetch(`/api/admin/memberships/${id}`, { method: "DELETE" }); const data = await response.json(); if (!response.ok) throw new Error(data.error ?? "Unable to revoke."); router.refresh(); }
    catch (e) { setError(e instanceof Error ? e.message : "Unable to connect."); } finally { setBusy(false); }
  }
  return <span><button className={`${styles.button} ${styles.secondary}`} disabled={busy} onClick={revoke}>{busy ? "Revoking…" : "Revoke access"}</button>{error && <span role="alert"> {error}</span>}</span>;
}
