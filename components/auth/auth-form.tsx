"use client";
import { useState, type FormEvent } from "react";
import Link from "next/link";
import styles from "./identity.module.css";
export default function AuthForm({ mode }: { mode: "login" | "register" }) {
  const [error, setError] = useState(""); const [busy, setBusy] = useState(false);
  const registration = mode === "register";
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(""); setBusy(true);
    const form = new FormData(event.currentTarget);
    const payload = { email: String(form.get("email") ?? ""), password: String(form.get("password") ?? ""), ...(registration ? { name: String(form.get("name") ?? "") } : {}) };
    try {
      const response = await fetch(`/api/auth/${mode}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Unable to complete sign-in.");
      // Server-chosen internal destination; no browser-supplied redirect URL.
      window.location.assign(registration ? "/candidate" : "/dashboard");
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to connect."); setBusy(false); }
  }
  return <main className={`${styles.shell} ${styles.authShell}`}><header className={styles.header}><Link className={styles.brand} href="/">CodeBench</Link><Link href="/practice">Practice workspace</Link></header>
    <section className={styles.card}><h1>{registration ? "Create your account" : "Welcome back"}</h1><p className={styles.muted}>{registration ? "Every new account starts as a candidate. Recruiter access is granted by an administrator." : "Sign in to access your recruitment workspace."}</p>
      <form method="post" onSubmit={submit}>
        {registration && <><label className={styles.label} htmlFor="name">Full name</label><input className={styles.input} id="name" name="name" autoComplete="name" maxLength={120} required disabled={busy}/></>}
        <label className={styles.label} htmlFor="email">Email</label><input className={styles.input} id="email" name="email" type="email" autoComplete="username" maxLength={254} required disabled={busy}/>
        <label className={styles.label} htmlFor="password">Password</label><input className={styles.input} id="password" name="password" type="password" autoComplete={registration ? "new-password" : "current-password"} minLength={registration ? 12 : 1} maxLength={128} required disabled={busy}/>
        {registration && <p className={`${styles.muted} ${styles.small}`}>Use a unique password of 12–128 characters. Do not reuse your database password.</p>}
        {error && <p className={styles.error} role="alert">{error}</p>}
        <button className={`${styles.button} ${styles.full}`} disabled={busy}>{busy ? "Please wait…" : registration ? "Create candidate account" : "Sign in"}</button>
      </form><p className={styles.muted}>{registration ? "Already registered? " : "New here? "}<Link className={styles.link} href={registration ? "/login" : "/register"}>{registration ? "Sign in" : "Create an account"}</Link></p>
      {registration && <p className={`${styles.notice} ${styles.small}`}>We’ll send a verification link to your email. Check your inbox after creating your account. Do not use a reused or sensitive password.</p>}
        <p className={`${styles.notice} ${styles.small}`}>Controlled prototype: password recovery is not connected. Do not use this for a public recruitment campaign.</p>
    </section></main>;
}
