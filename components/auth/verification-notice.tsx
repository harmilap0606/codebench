"use client";

import { useState } from "react";
import styles from "./identity.module.css";

export default function VerificationNotice() {
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function resend() {
    setMessage("");
    setBusy(true);
    try {
      const response = await fetch("/api/auth/verification", { method: "POST" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Unable to send a verification email.");
      setMessage(data.alreadyVerified ? "Your email is already verified." : "Verification email queued. Check your inbox, including spam.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Unable to send a verification email.");
    } finally {
      setBusy(false);
    }
  }

  return <div className={`${styles.notice} ${styles.small}`} role="status">
    <span>Your email is not verified. Verify it to confirm your account email address.</span>{" "}
    <button className={styles.linkButton} type="button" onClick={resend} disabled={busy}>
      {busy ? "Sending…" : "Resend verification email"}
    </button>
    {message && <span className={styles.verificationFeedback}>{message}</span>}
  </div>;
}
