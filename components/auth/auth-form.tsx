"use client";
import { useState, type FormEvent } from "react";
import Link from "next/link";
import styles from "./identity.module.css";
type RegistrationType = "CANDIDATE" | "RECRUITER";
export default function AuthForm({ mode }: { mode: "login" | "register" }) {
  const [error, setError] = useState(""); const [busy, setBusy] = useState(false), [registrationType, setRegistrationType] = useState<RegistrationType>("CANDIDATE"), [organizationName, setOrganizationName] = useState(""), [requestSubmitted, setRequestSubmitted] = useState(false);
  const registration = mode === "register";
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(""); setBusy(true);
    const form = new FormData(event.currentTarget);
    const payload = { email: String(form.get("email") ?? ""), password: String(form.get("password") ?? ""), ...(registration ? { name: String(form.get("name") ?? ""), accountType: registrationType, ...(registrationType === "RECRUITER" ? { organizationName: String(form.get("organizationName") ?? "") } : {}) } : {}) };
    try {
      const response = await fetch(`/api/auth/${mode}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Unable to complete sign-in.");
      if (registration && data.recruiterRequest === true) { setRequestSubmitted(true); setBusy(false); return; }
      // Server-chosen internal destination; no browser-supplied redirect URL.
      window.location.assign(registration ? "/candidate" : "/dashboard");
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to connect."); setBusy(false); }
  }
  return <main className={styles.shell}><header className={styles.header}><Link className={styles.brand} href="/">CodeBench</Link><Link href="/practice">Practice workspace</Link></header>
    <section className={styles.card}><h1>{requestSubmitted ? "Request submitted" : registration ? "Create your account" : "Welcome back"}</h1><p className={styles.muted}>{requestSubmitted ? "Your account is ready as a candidate. An administrator must review and approve recruiter access for an organization before recruiter tools become available." : registration ? "Choose how you plan to use CodeBench. Recruiter access requires administrator approval for an organization." : "Sign in to access your recruitment workspace."}</p>
      {requestSubmitted ? <div className={styles.requestSuccess}><strong>Recruiter access is pending review</strong><p>We recorded your request for {organizationName}. You can use candidate features while an administrator reviews it.</p><Link className={styles.button} href="/candidate">Continue to candidate workspace</Link></div> :
      <form onSubmit={submit}>
        {registration && <><label className={styles.label} htmlFor="name">Full name</label><input className={styles.input} id="name" name="name" autoComplete="name" maxLength={120} required disabled={busy}/></>}
        {registration && <><label className={styles.label} htmlFor="accountType">I’m signing up as</label><select className={styles.select} id="accountType" value={registrationType} disabled={busy} onChange={event => setRegistrationType(event.target.value === "RECRUITER" ? "RECRUITER" : "CANDIDATE")}><option value="CANDIDATE">Candidate</option><option value="RECRUITER">Recruiter</option></select>{registrationType === "RECRUITER" && <><label className={styles.label} htmlFor="organizationName">Organization</label><input className={styles.input} id="organizationName" name="organizationName" autoComplete="organization" maxLength={160} value={organizationName} required disabled={busy} onChange={event => setOrganizationName(event.target.value)}/><p className={`${styles.notice} ${styles.small}`}>This submits an access request only. Your account stays candidate-only until an administrator approves it and assigns an organization.</p></>}</>}
        <label className={styles.label} htmlFor="email">Email</label><input className={styles.input} id="email" name="email" type="email" autoComplete="username" maxLength={254} required disabled={busy}/>
        <label className={styles.label} htmlFor="password">Password</label><input className={styles.input} id="password" name="password" type="password" autoComplete={registration ? "new-password" : "current-password"} minLength={registration ? 12 : 1} maxLength={128} required disabled={busy}/>
        {registration && <p className={`${styles.muted} ${styles.small}`}>Use a unique password of 12–128 characters. Do not reuse your database password.</p>}
        {error && <p className={styles.error} role="alert">{error}</p>}
        <button className={`${styles.button} ${styles.full}`} disabled={busy}>{busy ? "Please wait…" : registrationType === "RECRUITER" && registration ? "Create account & request access" : registration ? "Create candidate account" : "Sign in"}</button>
      </form>}
      {!requestSubmitted && <><p className={styles.muted}>{registration ? "Already registered? " : "New here? "}<Link className={styles.link} href={registration ? "/login" : "/register"}>{registration ? "Sign in" : "Create an account"}</Link></p>
      {registration && <p className={`${styles.notice} ${styles.small}`}>We’ll send a verification link to your email. Check your inbox after creating your account. Do not use a reused or sensitive password.</p>}</>}
        <p className={`${styles.notice} ${styles.small}`}>Controlled prototype: password recovery is not connected. Do not use this for a public recruitment campaign.</p>
    </section></main>;
}
