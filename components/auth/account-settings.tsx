"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import styles from "./account-settings.module.css";

type Props = {
  initialName: string;
  email: string;
  /** Read-only UI preview mode used only on /theme-preview when no DB session exists. */
  previewMode?: boolean;
};

type Theme = "light" | "dark";

const MIN_PASSWORD = 12;

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const response = await fetch(url, options);
  const data = await response.json();
  if (!response.ok) throw new Error(data.error ?? "The request could not be completed.");
  return data as T;
}

function resizePicture(file: File) {
  return new Promise<string>((resolve, reject) => {
    const image = new Image();
    const objectUrl = URL.createObjectURL(file);
    image.onload = () => {
      URL.revokeObjectURL(objectUrl);
      const scale = Math.min(1, 256 / Math.max(image.naturalWidth, image.naturalHeight));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      const context = canvas.getContext("2d");
      if (!context) {
        reject(new Error("This browser cannot process the selected picture."));
        return;
      }
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      let quality = 0.82;
      const encode = () => {
        const dataUrl = canvas.toDataURL("image/jpeg", quality);
        if (dataUrl.length <= 32700) {
          resolve(dataUrl);
        } else if (quality > 0.4) {
          quality -= 0.1;
          encode();
        } else {
          reject(new Error("Picture is too large after compression. Choose a smaller image."));
        }
      };
      encode();
    };
    image.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error("Unable to read the selected picture."));
    };
    image.src = objectUrl;
  });
}

export default function AccountSettings({ initialName, email, previewMode = false }: Props) {
  const router = useRouter();
  const [savedName, setSavedName] = useState(initialName);
  const [name, setName] = useState(initialName);
  const [picture, setPicture] = useState<string | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const [profileStatus, setProfileStatus] = useState("");
  const [profileError, setProfileError] = useState("");
  const [passwordStatus, setPasswordStatus] = useState("");
  const [passwordError, setPasswordError] = useState("");
  const [busy, setBusy] = useState(false);
  const [theme, setTheme] = useState<Theme>("light");
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const current = document.documentElement.dataset.theme === "dark" ? "dark" : "light";
    setTheme(current);
    const onThemeChange = () => {
      setTheme(document.documentElement.dataset.theme === "dark" ? "dark" : "light");
    };
    window.addEventListener("codebench-theme-change", onThemeChange);
    return () => window.removeEventListener("codebench-theme-change", onThemeChange);
  }, []);

  useEffect(() => {
    if (previewMode) return;
    request<{ picture: string | null }>("/api/settings/picture")
      .then((result) => setPicture(result.picture))
      .catch((error) =>
        setProfileError(error instanceof Error ? error.message : "Unable to load profile picture.")
      );
  }, [previewMode]);

  function selectTheme(nextTheme: Theme) {
    document.documentElement.dataset.theme = nextTheme;
    window.localStorage.setItem("codebench-theme", nextTheme);
    setTheme(nextTheme);
    window.dispatchEvent(new Event("codebench-theme-change"));
  }

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setProfileError("");
    setProfileStatus("");
    if (previewMode) {
      const cleaned = name.trim();
      if (!cleaned) {
        setProfileError("Enter a display name.");
        return;
      }
      setSavedName(cleaned);
      setName(cleaned);
      setProfileStatus("Profile updated in preview mode (connect database to persist).");
      return;
    }

    setBusy(true);
    try {
      const result = await request<{ user: { name: string } }>("/api/settings/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name }),
      });
      setSavedName(result.user.name);
      setName(result.user.name);
      setProfileStatus("Profile updated.");
      router.refresh();
    } catch (error) {
      setProfileError(error instanceof Error ? error.message : "Unable to update profile.");
    } finally {
      setBusy(false);
    }
  }

  async function uploadPicture(file?: File) {
    if (!file) return;
    setProfileError("");
    setProfileStatus("");
    try {
      if (!file.type.startsWith("image/")) throw new Error("Choose an image file.");
      if (file.size > 5 * 1024 * 1024) throw new Error("Choose an image smaller than 5 MB.");
      const encoded = await resizePicture(file);
      if (previewMode) {
        setPicture(encoded);
        setProfileStatus("Profile picture preview updated locally.");
        return;
      }
      setBusy(true);
      const result = await request<{ picture: string }>("/api/settings/picture", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ picture: encoded }),
      });
      setPicture(result.picture);
      setProfileStatus("Profile picture updated.");
      router.refresh();
    } catch (error) {
      setProfileError(error instanceof Error ? error.message : "Unable to update profile picture.");
    } finally {
      setBusy(false);
      if (fileInput.current) fileInput.current.value = "";
    }
  }

  async function removePicture() {
    setProfileError("");
    setProfileStatus("");
    if (previewMode) {
      setPicture(null);
      setProfileStatus("Profile picture removed in preview.");
      return;
    }
    setBusy(true);
    try {
      await request("/api/settings/picture", { method: "DELETE" });
      setPicture(null);
      setProfileStatus("Profile picture removed.");
      router.refresh();
    } catch (error) {
      setProfileError(error instanceof Error ? error.message : "Unable to remove profile picture.");
    } finally {
      setBusy(false);
    }
  }

  async function changePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPasswordError("");
    setPasswordStatus("");
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const currentPassword = String(form.get("currentPassword") ?? "");
    const nextPassword = String(form.get("newPassword") ?? "");
    const confirmation = String(form.get("confirmPassword") ?? "");
    if (nextPassword !== confirmation) {
      setPasswordError("New password and confirmation do not match.");
      return;
    }
    if (previewMode) {
      formElement.reset();
      setNewPassword("");
      setPasswordStatus("Password validation passed (connect database to update credentials).");
      return;
    }

    setBusy(true);
    try {
      const result = await request<{ message: string }>("/api/settings/password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword, newPassword: nextPassword }),
      });
      formElement.reset();
      setNewPassword("");
      setPasswordStatus(result.message);
    } catch (error) {
      setPasswordError(error instanceof Error ? error.message : "Unable to change password.");
    } finally {
      setBusy(false);
    }
  }

  const initials = name
    .trim()
    .split(/\s+/)
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
  const filledSegments = Math.min(4, Math.floor(newPassword.length / 3));
  const passwordReady = newPassword.length >= MIN_PASSWORD;

  return (
    <div className={styles.wrap}>
      <header className={styles.pageHead}>
        <p className={styles.eyebrow}>Account settings</p>
        <h1 className={styles.pageTitle}>Profile, security &amp; workspace theme</h1>
        <p className={styles.pageSub}>
          Manage the name and picture shown across CodeBench, update your password, and choose your
          preferred surface theme.
        </p>
      </header>

      <div className={styles.settingsGrid}>
        {/* Profile Card */}
        <section className={styles.card} aria-labelledby="profile-heading">
          <div className={styles.cardHeading}>
            <h2 id="profile-heading">Profile details</h2>
            <p>Update the display name and avatar shown in your workspace navigation.</p>
          </div>

          <div className={styles.pictureRow}>
            <div className={styles.picture} aria-label="Profile picture preview">
              {picture ? <img src={picture} alt="Your profile" /> : <span>{initials || "?"}</span>}
            </div>
            <div className={styles.pictureActions}>
              <strong>Profile picture</strong>
              <span>Resized automatically and stored privately for your account.</span>
              <div className={styles.actions}>
                <button
                  className={styles.secondary}
                  type="button"
                  disabled={busy}
                  onClick={() => fileInput.current?.click()}
                >
                  {picture ? "Change picture" : "Upload picture"}
                </button>
                {picture && (
                  <button
                    className={styles.ghostBtn}
                    type="button"
                    disabled={busy}
                    onClick={removePicture}
                  >
                    Remove
                  </button>
                )}
              </div>
              <input
                ref={fileInput}
                className={styles.fileInput}
                type="file"
                accept="image/*"
                aria-label="Choose profile picture"
                disabled={busy}
                onChange={(event) => void uploadPicture(event.target.files?.[0])}
              />
            </div>
          </div>

          <form className={styles.form} onSubmit={saveProfile}>
            <div className={styles.field}>
              <label className={styles.label} htmlFor="profile-name">
                Full name / username
              </label>
              <input
                className={styles.input}
                id="profile-name"
                name="name"
                value={name}
                maxLength={120}
                required
                disabled={busy}
                onChange={(event) => setName(event.target.value)}
              />
            </div>

            <div className={styles.field}>
              <label className={styles.label} htmlFor="profile-email">
                Email address
              </label>
              <input className={styles.input} id="profile-email" value={email} readOnly />
              <p className={styles.help}>Email address changes are managed by your administrator.</p>
            </div>

            <div className={styles.formFooter}>
              {profileError && (
                <p className={styles.error} role="alert">
                  {profileError}
                </p>
              )}
              {profileStatus && (
                <p className={styles.success} role="status">
                  {profileStatus}
                </p>
              )}
              <button
                className={styles.button}
                disabled={busy || name.trim() === savedName.trim()}
              >
                {busy ? "Saving…" : "Save profile"}
              </button>
            </div>
          </form>
        </section>

        {/* Password Security Card */}
        <section className={styles.card} aria-labelledby="password-heading">
          <div className={styles.cardHeading}>
            <h2 id="password-heading">Password &amp; security</h2>
            <p>Use a unique passphrase of at least 12 characters.</p>
          </div>

          <form className={styles.form} onSubmit={changePassword}>
            <div className={styles.field}>
              <label className={styles.label} htmlFor="current-password">
                Current password
              </label>
              <input
                className={styles.input}
                id="current-password"
                name="currentPassword"
                type="password"
                autoComplete="current-password"
                maxLength={128}
                required
                disabled={busy}
              />
            </div>

            <div className={styles.field}>
              <div className={styles.labelRow}>
                <label className={styles.label} htmlFor="new-password">
                  New password
                </label>
                <span
                  className={`${styles.charCounter} ${passwordReady ? styles.charCounterReady : ""}`}
                >
                  {newPassword.length} / {MIN_PASSWORD} chars
                </span>
              </div>
              <input
                className={styles.input}
                id="new-password"
                name="newPassword"
                type="password"
                autoComplete="new-password"
                minLength={MIN_PASSWORD}
                maxLength={128}
                required
                disabled={busy}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
              />
              <div className={styles.segments} aria-hidden="true">
                {[0, 1, 2, 3].map((seg) => (
                  <span
                    key={seg}
                    className={`${styles.segment} ${
                      seg < filledSegments
                        ? passwordReady
                          ? styles.segmentReady
                          : styles.segmentFilled
                        : ""
                    }`}
                  />
                ))}
              </div>
            </div>

            <div className={styles.field}>
              <label className={styles.label} htmlFor="confirm-password">
                Confirm new password
              </label>
              <input
                className={styles.input}
                id="confirm-password"
                name="confirmPassword"
                type="password"
                autoComplete="new-password"
                minLength={MIN_PASSWORD}
                maxLength={128}
                required
                disabled={busy}
              />
              <p className={styles.help}>
                Changing your password signs out other active sessions across devices.
              </p>
            </div>

            <div className={styles.formFooter}>
              {passwordError && (
                <p className={styles.error} role="alert">
                  {passwordError}
                </p>
              )}
              {passwordStatus && (
                <p className={styles.success} role="status">
                  {passwordStatus}
                </p>
              )}
              <button className={styles.button} disabled={busy}>
                {busy ? "Updating…" : "Update password"}
              </button>
            </div>
          </form>
        </section>
      </div>

      {/* Appearance & Surface Theme Strip */}
      <section className={styles.appearanceCard} aria-labelledby="appearance-heading">
        <div>
          <h2 id="appearance-heading">Workspace appearance</h2>
          <p>
            Choose between Warm Linen-Sand (light) and Deep Obsidian (dark) across every page.
          </p>
        </div>

        <div className={styles.themeSwitch} role="group" aria-label="Color theme">
          <button
            type="button"
            className={`${styles.themeBtn} ${theme === "light" ? styles.themeBtnActive : ""}`}
            aria-pressed={theme === "light"}
            onClick={() => selectTheme("light")}
          >
            Light studio
          </button>
          <button
            type="button"
            className={`${styles.themeBtn} ${theme === "dark" ? styles.themeBtnActive : ""}`}
            aria-pressed={theme === "dark"}
            onClick={() => selectTheme("dark")}
          >
            Dark obsidian
          </button>
        </div>
      </section>
    </div>
  );
}
