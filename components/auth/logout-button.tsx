"use client";
import { useState } from "react";
import styles from "./identity.module.css";
export default function LogoutButton() {
  const [busy, setBusy] = useState(false); const [error, setError] = useState("");
  async function logout() {
    setBusy(true); setError("");
    try { const response = await fetch("/api/auth/logout", { method: "POST" }); if (!response.ok) throw new Error(); window.location.assign("/login"); }
    catch { setError("Sign-out failed. Please retry."); setBusy(false); }
  }
  return <span><button className={`${styles.button} ${styles.secondary}`} disabled={busy} onClick={logout}>{busy ? "Signing out…" : "Sign out"}</button>{error && <span role="alert"> {error}</span>}</span>;
}
