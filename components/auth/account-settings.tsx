"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import styles from "./account-settings.module.css";

type Props = { initialName: string; email: string };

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

export default function AccountSettings({ initialName, email }: Props) {
  const router = useRouter();
  const [name, setName] = useState(initialName);
  const [picture, setPicture] = useState<string | null>(null);
  const [profileStatus, setProfileStatus] = useState("");
  const [profileError, setProfileError] = useState("");
  const [passwordStatus, setPasswordStatus] = useState("");
  const [passwordError, setPasswordError] = useState("");
  const [busy, setBusy] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    request<{ picture: string | null }>("/api/settings/picture")
      .then(result => setPicture(result.picture))
      .catch(error => setProfileError(error instanceof Error ? error.message : "Unable to load profile picture."));
  }, []);

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setProfileError("");
    setProfileStatus("");
    try {
      const result = await request<{ user: { name: string } }>("/api/settings/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name }),
      });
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
    setBusy(true);
    setProfileError("");
    setProfileStatus("");
    try {
      if (!file.type.startsWith("image/")) throw new Error("Choose an image file.");
      if (file.size > 5 * 1024 * 1024) throw new Error("Choose an image smaller than 5 MB.");
      const encoded = await resizePicture(file);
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
    setBusy(true);
    setProfileError("");
    setProfileStatus("");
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
    setBusy(true);
    setPasswordError("");
    setPasswordStatus("");
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const currentPassword = String(form.get("currentPassword") ?? "");
    const newPassword = String(form.get("newPassword") ?? "");
    const confirmation = String(form.get("confirmPassword") ?? "");
    if (newPassword !== confirmation) {
      setPasswordError("New password and confirmation do not match.");
      setBusy(false);
      return;
    }
    try {
      const result = await request<{ message: string }>("/api/settings/password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      formElement.reset();
      setPasswordStatus(result.message);
    } catch (error) {
      setPasswordError(error instanceof Error ? error.message : "Unable to change password.");
    } finally {
      setBusy(false);
    }
  }

  const initials = name.trim().split(/\s+/).map(part => part[0]).join("").slice(0, 2).toUpperCase();
  return <div className={styles.settingsGrid}>
    <section className={styles.card} aria-labelledby="profile-heading">
      <div className={styles.cardHeading}><div><h2 id="profile-heading">Profile</h2><p>Update the name and picture shown in your workspace.</p></div></div>
      <div className={styles.pictureRow}>
        <div className={styles.picture} aria-label="Profile picture preview">
          {picture ? <img src={picture} alt="Your profile"/> : <span>{initials || "?"}</span>}
        </div>
        <div className={styles.pictureActions}>
          <strong>Profile picture</strong>
          <span>Images are resized and stored privately for your account.</span>
          <div className={styles.actions}>
            <button className={styles.button} type="button" disabled={busy} onClick={() => fileInput.current?.click()}>{picture ? "Change picture" : "Add picture"}</button>
            {picture && <button className={styles.secondary} type="button" disabled={busy} onClick={removePicture}>Remove</button>}
          </div>
          <input ref={fileInput} className={styles.fileInput} type="file" accept="image/*" aria-label="Choose profile picture" disabled={busy} onChange={event => void uploadPicture(event.target.files?.[0])}/>
        </div>
      </div>
      <form className={styles.form} onSubmit={saveProfile}>
        <div className={styles.field}>
          <label className={styles.label} htmlFor="profile-name">Username</label>
          <input className={styles.input} id="profile-name" name="name" value={name} maxLength={120} required disabled={busy} onChange={event => setName(event.target.value)}/>
        </div>
        <div className={styles.field}>
          <label className={styles.label} htmlFor="profile-email">Email address</label>
          <input className={styles.input} id="profile-email" value={email} readOnly/>
          <p className={styles.help}>Email address changes are not available here.</p>
        </div>
        <div className={styles.formFooter}>
          {profileError && <p className={styles.error} role="alert">{profileError}</p>}
          {profileStatus && <p className={styles.success} role="status">{profileStatus}</p>}
          <button className={styles.button} disabled={busy || name.trim() === initialName}>{busy ? "Saving…" : "Save profile"}</button>
        </div>
      </form>
    </section>

    <section className={styles.card} aria-labelledby="password-heading">
      <div className={styles.cardHeading}><div><h2 id="password-heading">Change password</h2><p>Use a unique password of 12–128 characters.</p></div></div>
      <form className={styles.form} onSubmit={changePassword}>
        <div className={styles.field}>
          <label className={styles.label} htmlFor="current-password">Current password</label>
          <input className={styles.input} id="current-password" name="currentPassword" type="password" autoComplete="current-password" maxLength={128} required disabled={busy}/>
        </div>
        <div className={styles.field}>
          <label className={styles.label} htmlFor="new-password">New password</label>
          <input className={styles.input} id="new-password" name="newPassword" type="password" autoComplete="new-password" minLength={12} maxLength={128} required disabled={busy}/>
        </div>
        <div className={styles.field}>
          <label className={styles.label} htmlFor="confirm-password">Confirm new password</label>
          <input className={styles.input} id="confirm-password" name="confirmPassword" type="password" autoComplete="new-password" minLength={12} maxLength={128} required disabled={busy}/>
          <p className={styles.help}>Changing your password signs out other active sessions.</p>
        </div>
        <div className={styles.formFooter}>
          {passwordError && <p className={styles.error} role="alert">{passwordError}</p>}
          {passwordStatus && <p className={styles.success} role="status">{passwordStatus}</p>}
          <button className={styles.button} disabled={busy}>{busy ? "Updating…" : "Update password"}</button>
        </div>
      </form>
    </section>
  </div>;
}
