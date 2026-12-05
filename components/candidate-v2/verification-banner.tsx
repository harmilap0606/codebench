"use client";

import { useState } from "react";
import styles from "./shell.module.css";

/** Same behavior as the old notice: asks the server to queue a new verification email. */
export default function VerificationBanner() {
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

  return (
    <div className={styles.banner} role="status">
      <span className={styles.bannerDot} aria-hidden="true" />
      <span>Your email is not verified. Verify it to confirm your account email address.</span>
      <button type="button" className={styles.bannerBtn} onClick={resend} disabled={busy}>
        {busy ? "Sending…" : "Resend verification email"}
      </button>
      {message && <span className={styles.bannerMsg}>{message}</span>}
    </div>
  );
}
