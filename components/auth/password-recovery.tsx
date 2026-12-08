"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import styles from "./identity.module.css";

type Mode = "request" | "reset";

export default function PasswordRecovery({ mode }: { mode: Mode }) {
  const [email, setEmail] = useState("");
  const [token, setToken] = useState("");
  const [tokenReady, setTokenReady] = useState(mode !== "reset");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [resetLinkRejected, setResetLinkRejected] = useState(false);
  const [busy, setBusy] = useState(false);
  const [complete, setComplete] = useState(false);
  const resetTokenProcessed = useRef(false);

  useEffect(() => {
    if (mode !== "reset") return;
    function captureResetToken() {
      const resetToken = new URLSearchParams(window.location.search).get("token")
        ?? new URLSearchParams(window.location.hash.slice(1)).get("token")
        ?? "";
      if (resetToken) setToken(resetToken);
      setTokenReady(true);
      if (window.location.search || window.location.hash) {
        window.history.replaceState(null, "", window.location.pathname);
      }
    }

    if (!resetTokenProcessed.current) {
      resetTokenProcessed.current = true;
      captureResetToken();
    }
    window.addEventListener("hashchange", captureResetToken);
    window.addEventListener("popstate", captureResetToken);
    return () => {
      window.removeEventListener("hashchange", captureResetToken);
      window.removeEventListener("popstate", captureResetToken);
    };
  }, [mode]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setMessage("");
    setResetLinkRejected(false);
    if (mode === "reset" && password !== confirmation) {
      setError("The passwords do not match.");
      return;
    }

    setBusy(true);
    try {
      const response = await fetch(mode === "request" ? "/api/auth/password-reset" : "/api/auth/password-reset/confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(mode === "request" ? { email } : { token, newPassword: password }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        if (mode === "reset" && (response.status === 400 || response.status === 410)) setResetLinkRejected(true);
        throw new Error(data.error ?? "Unable to complete the password reset.");
      }
      if (mode === "request") {
        setMessage(data.message ?? "If an account exists for this email, password reset instructions will be sent.");
      } else {
        setComplete(true);
        setPassword("");
        setConfirmation("");
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to connect. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  const resetLinkMissing = mode === "reset" && tokenReady && !/^[A-Za-z0-9_-]{43}$/.test(token);
  const title = mode === "request" ? "Forgot your password?" : complete ? "Password updated" : "Choose a new password";

  return <main className={styles.shell}>
    <header className={styles.header}>
      <Link className={styles.brand} href="/">CodeBench</Link>
      <Link href="/login">Sign in</Link>
    </header>
    <section className={styles.card}>
      <p className={styles.pageEyebrow}>ACCOUNT RECOVERY</p>
      <h1>{title}</h1>
      {mode === "request" ? <>
        <p className={styles.muted}>Enter the email address on your account. If it’s registered, we’ll send a one-time reset link.</p>
        <form onSubmit={submit}>
          <label className={styles.label} htmlFor="reset-email">Email</label>
          <input className={styles.input} id="reset-email" name="email" type="email" autoComplete="email" maxLength={254} required
            disabled={busy || Boolean(message)} value={email} onChange={event => setEmail(event.target.value)} />
          {error && <p className={styles.error} role="alert">{error}</p>}
          {message && <p className={styles.muted} role="status" aria-live="polite">{message}</p>}
          {!message && <button className={`${styles.button} ${styles.full}`} type="submit" disabled={busy}>
            {busy ? "Please wait…" : "Send reset link"}
          </button>}
        </form>
      </> : complete ? <>
        <p className={styles.muted} role="status" aria-live="polite">Your password has been updated. Sign in with your new password. Other active sessions have been signed out.</p>
        <Link className={`${styles.button} ${styles.full}`} href="/login">Back to sign in</Link>
      </> : resetLinkMissing ? <>
        <p className={styles.muted} role="alert">This reset link is missing a valid token. Request a new link to continue.</p>
        <Link className={`${styles.button} ${styles.full}`} href="/forgot-password">Request a reset link</Link>
      </> : !tokenReady ? <p className={styles.muted} role="status">Checking your reset link…</p> : <>
        <p className={styles.muted}>Choose a new password with at least 12 characters.</p>
        <form onSubmit={submit}>
          <label className={styles.label} htmlFor="new-password">New password</label>
          <input className={styles.input} id="new-password" name="newPassword" type="password" autoComplete="new-password" minLength={12} maxLength={128} required
            disabled={busy} value={password} onChange={event => setPassword(event.target.value)} />
          <label className={styles.label} htmlFor="confirm-password">Confirm new password</label>
          <input className={styles.input} id="confirm-password" name="confirmPassword" type="password" autoComplete="new-password" minLength={12} maxLength={128} required
            disabled={busy} value={confirmation} onChange={event => setConfirmation(event.target.value)} />
          {error && <p className={styles.error} role="alert">{error}</p>}
          {resetLinkRejected && <p className={styles.muted}><Link href="/forgot-password">Request a new reset link</Link></p>}
          <button className={`${styles.button} ${styles.full}`} type="submit" disabled={busy}>
            {busy ? "Updating password…" : "Reset password"}
          </button>
        </form>
      </>}
      {!complete && <p className={styles.muted}>Remembered your password? <Link href="/login">Back to sign in</Link></p>}
    </section>
  </main>;
}
