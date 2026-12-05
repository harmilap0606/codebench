"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import styles from "./identity.module.css";

export default function VerifyEmail() {
  const [message, setMessage] = useState("Checking your verification link…");
  const [verified, setVerified] = useState(false);

  useEffect(() => {
    const token = new URLSearchParams(window.location.hash.slice(1)).get("token");
    window.history.replaceState(null, "", `${window.location.pathname}${window.location.search}`);
    if (!token) {
      setMessage("This link is missing its verification token. Sign in to request a new email.");
      return;
    }

    void (async () => {
      try {
        const response = await fetch("/api/auth/verification/confirm", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ token }),
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error ?? "Unable to verify this email.");
        setVerified(true);
        setMessage("Your email is verified. To see the assessment, return to its invitation email, sign in with the invited address, review the invitation, and choose Accept assignment. Verification alone does not accept an invitation.");
      } catch (error) {
        setMessage(error instanceof Error ? error.message : "Unable to verify this email.");
      }
    })();
  }, []);

  return <main className={styles.shell}>
    <header className={styles.header}><Link className={styles.brand} href="/">CodeBench</Link><Link href="/login">Sign in</Link></header>
    <section className={styles.card}>
      <p className={styles.pageEyebrow}>EMAIL VERIFICATION</p>
      <h1>{verified ? "Email verified" : "Verify your email"}</h1>
      <p className={styles.muted} role="status" aria-live="polite">{message}</p>
      <Link className={`${styles.button} ${styles.full}`} href={verified ? "/candidate" : "/login"}>
        {verified ? "Continue to CodeBench" : "Sign in to CodeBench"}
      </Link>
    </section>
  </main>;
}
