"use client";

import { useRef, useState, type FormEvent, type ReactNode } from "react";
import Link from "next/link";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import "@/components/landing-v2/landing-theme.css";
import Logo from "@/components/landing-v2/logo";
import ThemeToggle from "@/components/landing-v2/theme-toggle";
import ArtPanel from "./art-panel";
import styles from "./auth-page.module.css";

type Mode = "login" | "register";
type Errors = Partial<Record<"name" | "email" | "password", string>>;

type Props = {
  initialMode: Mode;
  /** Show "Continue with Google". Leave off until the Google sign-in backend exists. */
  google?: boolean;
  /** Show "Forgot password?". Leave off until the password-reset backend exists. */
  reset?: boolean;
  /** Where each mode lives in the address bar. */
  paths?: Record<Mode, string>;
};

const EASE = [0.22, 1, 0.36, 1] as const;
const MIN_PASSWORD = 12;

const stroke = { fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round", strokeLinejoin: "round" } as const;
const IconMail = () => <svg width="18" height="18" viewBox="0 0 24 24" {...stroke}><rect x="3" y="5" width="18" height="14" rx="2" /><path d="M3 7l9 6 9-6" /></svg>;
const IconUser = () => <svg width="18" height="18" viewBox="0 0 24 24" {...stroke}><circle cx="12" cy="8" r="4" /><path d="M4 21c0-4 3.6-6 8-6s8 2 8 6" /></svg>;
const IconLock = () => <svg width="18" height="18" viewBox="0 0 24 24" {...stroke}><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></svg>;
const IconEye = ({ off }: { off: boolean }) => (
  <svg width="18" height="18" viewBox="0 0 24 24" {...stroke}>
    <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" />
    {off && <path d="M4 4l16 16" />}
  </svg>
);
const GoogleG = () => (
  <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
    <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
    <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
    <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
    <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
  </svg>
);

function Field({ id, label, icon, error, hint, right, children }: {
  id: string; label: string; icon: ReactNode; error?: string; hint?: ReactNode; right?: ReactNode; children: ReactNode;
}) {
  return (
    <div className={styles.field}>
      <label htmlFor={id}>{label}</label>
      <div className={styles.control} data-invalid={Boolean(error)}>
        <span className={styles.icon}>{icon}</span>
        {children}
        {right}
      </div>
      {error ? <p className={styles.error} id={`${id}-msg`}>{error}</p> : hint}
    </div>
  );
}

/**
 * Login and sign-up on one page. The toggle switches modes without reloading and updates the address bar,
 * so /login and /register both work as direct links. It talks to the existing /api/auth/login and
 * /api/auth/register endpoints unchanged.
 */
export default function AuthPage({ initialMode, google = false, reset = false, paths = { login: "/login", register: "/register" } }: Props) {
  const reduce = useReducedMotion();
  const [mode, setMode] = useState<Mode>(initialMode);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [serverError, setServerError] = useState("");
  const [busy, setBusy] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const registration = mode === "register";

  function switchMode(next: Mode) {
    if (next === mode || busy) return;
    setMode(next); setErrors({}); setServerError(""); setShow(false);
    window.history.replaceState(null, "", paths[next]);
  }

  function validate(): Errors {
    const e: Errors = {};
    if (registration && !name.trim()) e.name = "Enter your name.";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) e.email = "Enter a valid email address.";
    if (registration) { if (password.length < MIN_PASSWORD) e.password = `Use at least ${MIN_PASSWORD} characters.`; }
    else if (!password) e.password = "Enter your password.";
    return e;
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setServerError("");
    const found = validate();
    setErrors(found);
    const first = (["name", "email", "password"] as const).find((k) => found[k]);
    if (first) { formRef.current?.querySelector<HTMLInputElement>(`[name="${first}"]`)?.focus(); return; }

    setBusy(true);
    try {
      const response = await fetch(`/api/auth/${mode}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password, ...(registration ? { name } : {}) }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error ?? "Unable to complete sign-in.");
      // Same fixed destinations as before; the browser never supplies a redirect URL.
      window.location.assign(registration ? "/candidate" : "/dashboard");
    } catch (e) {
      setServerError(e instanceof Error ? e.message : "Unable to connect.");
      setBusy(false);
    }
  }

  const fill = Math.min(1, password.length / MIN_PASSWORD);

  return (
    <div className={`cb-landing ${styles.page}`}>
      <header className={styles.top}>
        <Link href="/" className={styles.brand} aria-label="CodeBench home"><Logo size={30} animate={false} /></Link>
        <div className={styles.topRight}>
          <Link href="/practice" className={styles.topLink}>Practice IDE</Link>
          <ThemeToggle />
        </div>
      </header>

      <main className={styles.stage}>
        <motion.div className={styles.card}
          initial={reduce ? false : { opacity: 0, y: 28 }} animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.7, ease: EASE }}>
          <ArtPanel mode={mode} />

          <section className={styles.formSide}>
            <div className={styles.toggle} role="tablist" aria-label="Sign in or create an account">
              {(["login", "register"] as const).map((m) => (
                <button key={m} type="button" role="tab" aria-selected={mode === m} className={styles.tab}
                  data-active={mode === m} onClick={() => switchMode(m)}>
                  {mode === m && <motion.span layoutId="auth-pill" className={styles.pill} transition={{ type: "spring", stiffness: 420, damping: 36 }} />}
                  <span className={styles.tabLabel}>{m === "login" ? "Sign in" : "Create account"}</span>
                </button>
              ))}
            </div>

            <AnimatePresence mode="wait" initial={false}>
              <motion.div key={mode} className={styles.heading}
                initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.25, ease: EASE }}>
                <h1>{registration ? "Create your account" : "Welcome back"}</h1>
                <p>{registration ? "Start as a candidate: take assessments and practice." : "Sign in to your CodeBench workspace."}</p>
              </motion.div>
            </AnimatePresence>

            <form ref={formRef} method="post" onSubmit={submit} noValidate className={styles.form}>
              <AnimatePresence initial={false}>
                {registration && (
                  <motion.div key="name" style={{ overflow: "hidden" }}
                    initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }}
                    transition={{ duration: 0.35, ease: EASE }}>
                    <Field id="name" label="Full name" icon={<IconUser />} error={errors.name}>
                      <input id="name" name="name" autoComplete="name" maxLength={120} disabled={busy}
                        value={name} onChange={(e) => setName(e.target.value)}
                        aria-invalid={Boolean(errors.name)} aria-describedby={errors.name ? "name-msg" : undefined} />
                    </Field>
                  </motion.div>
                )}
              </AnimatePresence>

              <Field id="email" label="Email" icon={<IconMail />} error={errors.email}>
                <input id="email" name="email" type="email" autoComplete="username" maxLength={254} disabled={busy}
                  value={email} onChange={(e) => setEmail(e.target.value)}
                  aria-invalid={Boolean(errors.email)} aria-describedby={errors.email ? "email-msg" : undefined} />
              </Field>

              <Field id="password" label="Password" icon={<IconLock />} error={errors.password}
                right={
                  <button type="button" className={styles.eye} onClick={() => setShow((s) => !s)}
                    aria-pressed={show} aria-label={show ? "Hide password" : "Show password"}>
                    <IconEye off={show} />
                  </button>
                }
                hint={registration ? (
                  <div className={styles.meter}>
                    <span className={styles.track}><span className={styles.fill} data-full={fill >= 1} style={{ transform: `scaleX(${fill})` }} /></span>
                    <span className={styles.meterText}>
                      {password.length === 0 ? `At least ${MIN_PASSWORD} characters. Length matters more than symbols.`
                        : password.length < MIN_PASSWORD ? `${password.length} of ${MIN_PASSWORD} characters`
                        : "Meets the length requirement"}
                    </span>
                  </div>
                ) : undefined}>
                <input id="password" name="password" type={show ? "text" : "password"} disabled={busy}
                  autoComplete={registration ? "new-password" : "current-password"} maxLength={128}
                  value={password} onChange={(e) => setPassword(e.target.value)}
                  aria-invalid={Boolean(errors.password)} aria-describedby={errors.password ? "password-msg" : undefined} />
              </Field>

              {!registration && (
                <div className={styles.forgot}>
                  {reset ? <Link href="/forgot-password">Forgot password?</Link>
                    : <span>Forgot your password? Recovery is not available yet. Ask your administrator.</span>}
                </div>
              )}

              {serverError && <p className={styles.alert} role="alert">{serverError}</p>}

              <button type="submit" className={styles.submit} disabled={busy}>
                <span>{busy ? "Please wait…" : registration ? "Create account" : "Sign in"}</span>
                <span className={styles.arrow} aria-hidden="true">
                  {busy ? <i className={styles.spinner} /> : (
                    <svg width="16" height="16" viewBox="0 0 16 16" fill="none"><path d="M3 8h10M9 4l4 4-4 4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
                  )}
                </span>
              </button>
            </form>

            {google && (
              <>
                <div className={styles.or}><span>or</span></div>
                <a className={styles.google} href="/api/auth/google"><GoogleG /> Continue with Google</a>
              </>
            )}

            {registration && (
              <p className={styles.notice}>
                Every new account starts as a candidate. Recruiter access is granted by an administrator. We will email you a link to verify your address.
              </p>
            )}
          </section>
        </motion.div>
      </main>
    </div>
  );
}
