"use client";

import { useEffect, useState, useRef } from "react";
import Link from "next/link";
import ThemeToggle from "@/components/landing-v2/theme-toggle";
import { BrandMark } from "@/components/landing-v2/logo";
import "@/components/landing-v2/landing-theme.css";
import styles from "./accept-invitation.module.css";

type Info = {
  title: string;
  organization: string;
  durationMinutes: number;
  maximumMarks: string;
  expiresAt: string;
  state: string;
};

export default function AcceptInvitation() {
  const captured = useRef(false);
  const [token, setToken] = useState("");
  const [info, setInfo] = useState<Info>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [needLogin, setNeedLogin] = useState(false);
  const [accepted, setAccepted] = useState<string>();

  useEffect(() => {
    if (captured.current) return;
    captured.current = true;
    const value = new URLSearchParams(window.location.hash.slice(1)).get("token") ?? "";
    window.history.replaceState(null, "", window.location.pathname);
    if (/^[A-Za-z0-9_-]{43}$/.test(value)) setToken(value);
    else setError("Invitation link is missing or invalid. Reopen the original email link.");
  }, []);

  async function action(name: "inspect" | "accept") {
    setBusy(true);
    setError("");
    setNeedLogin(false);
    try {
      const r = await fetch(`/api/invitations/${name}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      });
      const data = await r.json();
      if (r.status === 401) {
        setNeedLogin(true);
        return;
      }
      if (!r.ok) throw Error(data.error ?? "Invitation unavailable.");
      if (name === "inspect") setInfo(data);
      else setAccepted(data.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Connection failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={`cb-landing ${styles.page}`}>
      <header className={styles.topBar}>
        <Link href="/" className={styles.brand}>
          <BrandMark size={28} animate={false} />
          <span>CodeBench</span>
        </Link>
        <ThemeToggle />
      </header>

      <main className={styles.main}>
        <section className={styles.card}>
          <p className={styles.eyebrow}>Assessment invitation</p>
          <h1>CodeBench invitation</h1>
          <p className={styles.lead}>
            Use the same email address that received this invitation. Opening this page
            does not accept the invitation or start a test.
          </p>

          {error && (
            <p className={styles.error} role="alert">
              {error}
            </p>
          )}

          {needLogin && (
            <p className={styles.notice}>
              Sign in or register in the new tab, then return here and click Review
              invitation again. Keep this tab open; refreshing removes its in-memory link
              token.
            </p>
          )}

          {!accepted && (
            <>
              <p className={styles.authLinks}>
                <Link
                  className={styles.link}
                  href="/login"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Sign in in a new tab
                </Link>
                <span aria-hidden="true">·</span>
                <Link
                  className={styles.link}
                  href="/register"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Register in a new tab
                </Link>
              </p>

              <p className={styles.small}>
                Signed in as a different user?{" "}
                <Link
                  className={styles.link}
                  href="/dashboard"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Open account in a new tab
                </Link>
                , sign out there, then sign in with the invited email. Return to this
                invitation tab afterward.
              </p>

              <button
                type="button"
                className={styles.button}
                disabled={!token || busy}
                onClick={() => action("inspect")}
              >
                {busy && !info ? "Checking…" : "Review invitation"}
              </button>

              {info && (
                <section className={styles.infoBox}>
                  <h2>{info.title}</h2>
                  <p className={styles.infoMeta}>
                    {info.organization} · {info.durationMinutes} minutes ·{" "}
                    {info.maximumMarks} marks
                  </p>
                  <p className={styles.infoNote}>
                    Link expires: {new Date(info.expiresAt).toLocaleString()}
                  </p>
                  <p className={styles.infoNote}>
                    Accepting associates this published version with your account and
                    verifies the matching email address using this email link. It does not
                    start an attempt.
                  </p>
                  <button
                    type="button"
                    className={styles.button}
                    disabled={busy}
                    onClick={() => action("accept")}
                  >
                    {busy ? "Accepting…" : "Accept assignment"}
                  </button>
                </section>
              )}
            </>
          )}

          {accepted && (
            <div>
              <p className={styles.notice}>
                Assignment accepted. Your matching account email has been verified.
              </p>
              <Link
                className={styles.acceptedCta}
                href={`/candidate/assignments/${accepted}`}
              >
                View assigned assessment →
              </Link>
            </div>
          )}

          <p className={styles.footerNote}>
            Never share this email link. If the link expires or is revoked, ask the
            recruiter for a new invitation. Accepting does not start the timer. Start your
            attempt separately from the assignment page.
          </p>
        </section>
      </main>
    </div>
  );
}
