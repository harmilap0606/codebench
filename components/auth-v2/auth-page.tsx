"use client";

import { useRef, useState, type FormEvent, type ReactNode } from "react";
import Link from "next/link";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import "@/components/landing-v2/landing-theme.css";
import ThemeToggle from "@/components/landing-v2/theme-toggle";
import { BrandMark } from "@/components/landing-v2/logo";
import AuthShowcase from "./auth-showcase";
import styles from "./auth-page.module.css";

type Mode = "login" | "register";
type Errors = Partial<Record<"name" | "email" | "password", string>>;

type Props = {
  initialMode: Mode;
  /** Show "Continue with Google". Leave off until the Google sign-in backend exists. */
  google?: boolean;
  /** Show the existing password recovery route. */
  reset?: boolean;
  /** Where each mode lives in the address bar. */
  paths?: Record<Mode, string>;
};

const EASE = [0.16, 1, 0.3, 1] as const;
const MIN_PASSWORD = 12;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const stroke = {
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.75,
  strokeLinecap: "round",
  strokeLinejoin: "round",
} as const;

const IconMail = () => (
  <svg width="17" height="17" viewBox="0 0 24 24" aria-hidden="true" {...stroke}>
    <rect x="3" y="5" width="18" height="14" rx="2" />
    <path d="M3 7l9 6 9-6" />
  </svg>
);

const IconUser = () => (
  <svg width="17" height="17" viewBox="0 0 24 24" aria-hidden="true" {...stroke}>
    <circle cx="12" cy="8" r="4" />
    <path d="M4 21c0-4 3.6-6 8-6s8 2 8 6" />
  </svg>
);

const IconLock = () => (
  <svg width="17" height="17" viewBox="0 0 24 24" aria-hidden="true" {...stroke}>
    <rect x="5" y="11" width="14" height="10" rx="2" />
    <path d="M8 11V8a4 4 0 0 1 8 0v3" />
  </svg>
);

const IconEye = ({ off }: { off: boolean }) => (
  <svg width="17" height="17" viewBox="0 0 24 24" aria-hidden="true" {...stroke}>
    <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" />
    <circle cx="12" cy="12" r="3" />
    {off && <path d="M4 4l16 16" />}
  </svg>
);

const IconAlert = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true" {...stroke}>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 8v5" />
    <circle cx="12" cy="16.5" r="0.6" fill="currentColor" />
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

function Field({
  id,
  label,
  labelRight,
  icon,
  error,
  hint,
  right,
  children,
}: {
  id: string;
  label: string;
  labelRight?: ReactNode;
  icon: ReactNode;
  error?: string;
  hint?: ReactNode;
  right?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className={styles.field}>
      <div className={styles.labelRow}>
        <label htmlFor={id}>{label}</label>
        {labelRight}
      </div>
      <div className={styles.control} data-invalid={Boolean(error)}>
        <span className={styles.icon}>{icon}</span>
        {children}
        {right}
      </div>
      {error ? (
        <p className={styles.error} id={`${id}-msg`} role="alert">
          {error}
        </p>
      ) : (
        hint
      )}
    </div>
  );
}

/**
 * Centered architectural split-sheet login & sign-up experience over CodeBench's
 * warm linen-sand / obsidian studio canvas.
 * Switching modes updates the URL without reloading so /login and /register work directly.
 * Talks to the existing /api/auth/login and /api/auth/register endpoints unchanged.
 */
export default function AuthPage({
  initialMode,
  google = false,
  reset = true,
  paths = { login: "/login", register: "/register" },
}: Props) {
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
  const filledSegments = Math.min(4, Math.floor(password.length / 3));
  const passwordReady = password.length >= MIN_PASSWORD;

  function switchMode(next: Mode) {
    if (next === mode || busy) return;
    setMode(next);
    setErrors({});
    setServerError("");
    setShow(false);
    window.history.replaceState(null, "", paths[next]);
  }

  function validate(): Errors {
    const e: Errors = {};
    if (registration && !name.trim()) e.name = "Enter your full name.";
    if (!EMAIL_PATTERN.test(email.trim())) {
      e.email = "Enter a valid email address.";
    }
    if (registration) {
      if (password.length < MIN_PASSWORD) {
        e.password = `Use at least ${MIN_PASSWORD} characters.`;
      }
    } else if (!password) {
      e.password = "Enter your password.";
    }
    return e;
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setServerError("");
    const found = validate();
    setErrors(found);
    const first = (["name", "email", "password"] as const).find((k) => found[k]);
    if (first) {
      formRef.current?.querySelector<HTMLInputElement>(`[name="${first}"]`)?.focus();
      return;
    }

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

  return (
    <div className={`cb-landing ${styles.page}`}>
      {/* Clean top bar over the warm linen-sand / obsidian canvas */}
      <header className={styles.header}>
        <div className={styles.headerInner}>
          <Link href="/" className={styles.brand} aria-label="CodeBench home">
            <BrandMark size={24} animate={false} />
            <span>CODEBENCH</span>
          </Link>

          <nav className={styles.headerNav} aria-label="Utility navigation">
            <Link href="/" className={styles.headerLink}>
              Home
            </Link>
            <Link href="/theme-preview" className={styles.headerLink}>
              Preview Pages
            </Link>
            <Link href="/practice" className={styles.headerLink}>
              Practice IDE
            </Link>
            <ThemeToggle />
          </nav>
        </div>
      </header>

      {/* Centered architectural split-sheet */}
      <main className={styles.stage}>
        <motion.section
          className={styles.sheet}
          aria-label={registration ? "Create a CodeBench account" : "Sign in to CodeBench"}
          initial={false}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25, ease: EASE }}
        >
          {/* Left column: precision form */}
          <div className={styles.formPane}>
            <div className={styles.modeTabs} role="tablist" aria-label="Authentication mode">
              {(["login", "register"] as const).map((m) => {
                const active = mode === m;
                return (
                  <button
                    key={m}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    className={`${styles.modeTab} ${active ? styles.modeTabActive : ""}`}
                    onClick={() => switchMode(m)}
                  >
                    <span>{m === "login" ? "Sign in" : "Create account"}</span>
                    {active && (
                      <motion.span
                        layoutId="auth-mode-underline"
                        className={styles.modeIndicator}
                        transition={{ type: "spring", stiffness: 460, damping: 38 }}
                      />
                    )}
                  </button>
                );
              })}
            </div>

            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={mode}
                className={styles.heading}
                initial={reduce ? false : { opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={reduce ? undefined : { opacity: 0, y: -6 }}
                transition={{ duration: 0.18, ease: EASE }}
              >
                <h1>{registration ? "Create your account" : "Welcome back"}</h1>
                <p>
                  {registration
                    ? "Start with a candidate workspace for practice and invited assessments."
                    : "Enter your credentials to resume your CodeBench workspace."}
                </p>
              </motion.div>
            </AnimatePresence>

            <form ref={formRef} method="post" onSubmit={submit} noValidate className={styles.form}>
              <AnimatePresence initial={false}>
                {registration && (
                  <motion.div
                    key="name-field"
                    style={{ overflow: "hidden" }}
                    initial={reduce ? false : { height: 0, opacity: 0 }}
                    animate={{ height: "auto", opacity: 1 }}
                    exit={reduce ? undefined : { height: 0, opacity: 0 }}
                    transition={{ duration: 0.24, ease: EASE }}
                  >
                    <div className={styles.nameSpacer}>
                      <Field id="name" label="Full name" icon={<IconUser />} error={errors.name}>
                        <input
                          id="name"
                          name="name"
                          autoComplete="name"
                          placeholder="Ada Lovelace"
                          maxLength={120}
                          disabled={busy}
                          value={name}
                          onChange={(e) => {
                            setName(e.target.value);
                            if (errors.name) setErrors((prev) => ({ ...prev, name: undefined }));
                          }}
                          aria-invalid={Boolean(errors.name)}
                          aria-describedby={errors.name ? "name-msg" : undefined}
                        />
                      </Field>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              <Field id="email" label="Email address" icon={<IconMail />} error={errors.email}>
                <input
                  id="email"
                  name="email"
                  type="email"
                  autoComplete="username"
                  placeholder="you@company.com"
                  maxLength={254}
                  disabled={busy}
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (errors.email) setErrors((prev) => ({ ...prev, email: undefined }));
                  }}
                  aria-invalid={Boolean(errors.email)}
                  aria-describedby={errors.email ? "email-msg" : undefined}
                />
              </Field>

              <Field
                id="password"
                label="Password"
                labelRight={
                  registration ? (
                    <span
                      className={`${styles.charCounter} ${passwordReady ? styles.charCounterReady : ""}`}
                    >
                      {password.length} / {MIN_PASSWORD} chars
                    </span>
                  ) : reset ? (
                    <Link href="/forgot-password" className={styles.forgotInlineLink}>
                      Forgot password?
                    </Link>
                  ) : undefined
                }
                icon={<IconLock />}
                error={errors.password}
                right={
                  <button
                    type="button"
                    className={styles.eye}
                    onClick={() => setShow((s) => !s)}
                    aria-pressed={show}
                    aria-label={show ? "Hide password" : "Show password"}
                  >
                    <IconEye off={show} />
                  </button>
                }
                hint={
                  registration ? (
                    <div className={styles.strengthWrap} aria-live="polite">
                      <div className={styles.segments} aria-hidden="true">
                        {[0, 1, 2, 3].map((segment) => (
                          <span
                            key={segment}
                            className={`${styles.segment} ${
                              segment < filledSegments
                                ? passwordReady
                                  ? styles.segmentReady
                                  : styles.segmentFilled
                                : ""
                            }`}
                          />
                        ))}
                      </div>
                      <span className={styles.strengthText}>
                        {password.length === 0
                          ? `Minimum ${MIN_PASSWORD} characters. Length matters more than symbols.`
                          : passwordReady
                            ? "Meets length requirement"
                            : `${MIN_PASSWORD - password.length} more character${MIN_PASSWORD - password.length === 1 ? "" : "s"} needed`}
                      </span>
                    </div>
                  ) : undefined
                }
              >
                <input
                  id="password"
                  name="password"
                  type={show ? "text" : "password"}
                  placeholder={registration ? "At least 12 characters" : "Enter your password"}
                  disabled={busy}
                  autoComplete={registration ? "new-password" : "current-password"}
                  maxLength={128}
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (errors.password) setErrors((prev) => ({ ...prev, password: undefined }));
                  }}
                  aria-invalid={Boolean(errors.password)}
                  aria-describedby={errors.password ? "password-msg" : undefined}
                />
              </Field>

              {serverError && (
                <div className={styles.alert} role="alert">
                  <IconAlert />
                  <span>{serverError}</span>
                </div>
              )}

              <button type="submit" className={styles.submit} disabled={busy}>
                <span>
                  {busy
                    ? "Please wait…"
                    : registration
                      ? "Create account"
                      : "Sign in to workspace"}
                </span>
                <span className={styles.submitIcon} aria-hidden="true">
                  {busy ? (
                    <i className={styles.spinner} />
                  ) : (
                    <svg width="17" height="17" viewBox="0 0 16 16" fill="none">
                      <path
                        d="M3 8h10M9 4l4 4-4 4"
                        stroke="currentColor"
                        strokeWidth="1.9"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  )}
                </span>
              </button>
            </form>

            {google && (
              <>
                <div className={styles.or}>
                  <span>or continue with</span>
                </div>
                <a className={styles.google} href="/api/auth/google">
                  <GoogleG />
                  <span>Continue with Google</span>
                </a>
              </>
            )}

            <Link href="/theme-preview" className={styles.previewBypassBtn}>
              <span>Preview all post-login pages (no backend)</span>
              <span aria-hidden="true">&gt;</span>
            </Link>

            <p className={styles.switchPrompt}>
              {registration ? "Already have an account?" : "New to CodeBench?"}{" "}
              <button
                type="button"
                className={styles.switchBtn}
                onClick={() => switchMode(registration ? "login" : "register")}
              >
                {registration ? "Sign in instead" : "Create an account"}
              </button>
            </p>

            <div className={styles.footnote}>
              {registration ? (
                <p>
                  Every new account starts as a candidate. Recruiter access is granted by an
                  organization administrator. We will email you a verification link.
                </p>
              ) : !reset ? (
                <p>
                  Need help signing in? Password recovery is not self-serve yet — contact your
                  organization administrator for assistance.
                </p>
              ) : null}
            </div>
          </div>

          {/* Right column: bespoke editorial studio photography */}
          <AuthShowcase mode={mode} />
        </motion.section>
      </main>

      {/* Quiet bottom metadata strip */}
      <footer className={styles.footer}>
        <span>CodeBench</span>
        <span aria-hidden="true">·</span>
        <span>Candidate &amp; recruiter portal</span>
        <span aria-hidden="true">·</span>
        <span>Server-verified attempts</span>
      </footer>
    </div>
  );
}
