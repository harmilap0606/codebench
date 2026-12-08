"use client";
import { useEffect, useState, type FormEvent } from "react";
import styles from "../authoring/authoring.module.css";
type Invite = {
    id: string;
    email: string;
    state: string;
    expiresAt: string;
    acceptedAt: string | null;
    generation: number;
    delivery: null | {
        state: string;
        attempts: number;
        lastErrorCode: string | null;
        sentAt: string | null;
    };
};
export default function RecruiterInvitations({ versionId }: {
    versionId: string;
}) {
    const [rows, setRows] = useState<Invite[]>([]), [error, setError] = useState(""), [message, setMessage] = useState(""), [busy, setBusy] = useState(false);
    const base = `/api/assessment-versions/${versionId}/invitations`;
    async function load() { const r = await fetch(base, { cache: "no-store" }); const data = await r.json(); if (!r.ok)
        throw new Error(data.error ?? "Invitations unavailable."); setRows(data.invitations); }
    useEffect(() => {
        let active = true;
        let timer: ReturnType<typeof setTimeout>;
        async function refresh() {
            try {
                const r = await fetch(base, { cache: "no-store" });
                const d = await r.json();
                if (!r.ok)
                    throw Error(d.error ?? "Invitations unavailable.");
                if (active)
                    setRows(d.invitations);
            }
            catch (e) {
                if (active)
                    setError(e instanceof Error ? e.message : "Connection failed.");
            }
            finally {
                if (active)
                    timer = setTimeout(() => void refresh(), 10000);
            }
        }
        void refresh();
        return () => {
            active = false;
            clearTimeout(timer);
        };
    }, [base]);
    async function create(event: FormEvent<HTMLFormElement>) { event.preventDefault(); const form = event.currentTarget, values = new FormData(form); setBusy(true); setError(""); setMessage(""); try {
        const emails = String(values.get("emails") ?? "").split(/[\s,;]+/).map(s => s.trim()).filter(Boolean);
        const r = await fetch(base, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ emails, expiresInHours: Number(values.get("hours")) }) });
        const d = await r.json();
        if (!r.ok)
            throw Error(d.error ?? "Unable to queue invitations.");
        setMessage(d.created.length === 0 && d.existing.length > 0
            ? `No new email was queued: ${d.existing.length} invitation(s) already existed. Use "Resend new link" to send another; the previous link will stop working.`
            : `${d.created.length} invitation(s) queued; ${d.existing.length} already existed and were not resent. Queued is not yet sent or delivered.`);
        form.reset();
        await load();
    }
    catch (e) {
        setError(e instanceof Error ? e.message : "Connection failed.");
    }
    finally {
        setBusy(false);
    } }
    async function action(row: Invite, name: "resend" | "revoke") { if (!confirm(name === "revoke" ? `Revoke ${row.email}'s access to this assignment?` : `Send a new link to ${row.email}? The old link will stop working.`))
        return; setBusy(true); setError(""); setMessage(""); try {
        const r = await fetch(`${base}/${row.id}/${name}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(name === "resend" ? { expiresInHours: 72 } : {}) });
        const d = await r.json();
        if (!r.ok)
            throw Error(d.error ?? "Unable to update invitation.");
        setMessage(name === "resend" ? "New link queued; the previous link is invalid. QUEUED is not yet sent or delivered." : "Invitation revoked. An email already in transit cannot be recalled, but its link no longer grants access.");
        await load();
    }
    catch (e) {
        setError(e instanceof Error ? e.message : "Connection failed.");
    }
    finally {
        setBusy(false);
    } }
    return <section className={styles.panel}><h2>Candidate email invitations</h2><p className={styles.small}>Invitations are bound to this published version and the recipient's signed-in email. Opening an email does not start a test. Accepted candidates explicitly start their own timed attempt; receiving or accepting an email does not start it.</p><p className={styles.notice}>Invitation links use this app's configured origin. Adding an address that already has an invitation does not send another email; use "Resend new link" instead. Resending invalidates the previous link.</p>
 <form onSubmit={create} onChange={() => { setError(""); setMessage(""); }} onInvalid={() => { setError(""); setMessage(""); }}><label className={styles.label} htmlFor="invitation-emails">Candidate emails (one per line or comma-separated; maximum 20)</label><textarea className={styles.textarea} id="invitation-emails" name="emails" maxLength={5200} required disabled={busy}/><label className={styles.label} htmlFor="invitation-hours">Link validity in hours (1–168; capped at assessment closing time)</label><input className={styles.input} id="invitation-hours" name="hours" type="number" min={1} max={168} defaultValue={72} required disabled={busy}/><p className={styles.small}>Only invite consenting test participants. Sender acceptance does not guarantee inbox delivery. This prototype limits each organization to 100 invitation emails per 24 hours.</p><button className={styles.button} disabled={busy}>{busy ? "Please wait…" : "Queue invitation emails"}</button></form>
 {error && <p className={styles.error} role="alert">{error}</p>}{message && <p className={styles.saved} aria-live="polite">{message}</p>}
 <h3>Invited candidates</h3>{rows.length === 0 ? <p>No invitations yet.</p> : rows.map(row => <article className={`${styles.row} ${styles.invitationRow}`} key={row.id}><strong style={{ overflowWrap: "anywhere" }}>{row.email}</strong><p>Invitation: {row.state} · Email: {row.delivery?.state ?? "NOT QUEUED"}</p><p className={styles.small}>Expires: {new Date(row.expiresAt).toLocaleString()} · Send attempts: {row.delivery?.attempts ?? 0}{row.delivery?.lastErrorCode ? ` · ${row.delivery.lastErrorCode}` : ""}</p><div className={styles.actions}><button className={`${styles.button} ${styles.secondary}`} disabled={busy || row.state === "ACCEPTED"} onClick={() => action(row, "resend")}>Resend new link</button><button className={`${styles.button} ${styles.secondary}`} disabled={busy || row.state === "REVOKED"} onClick={() => action(row, "revoke")}>Revoke invitation</button></div></article>)}<p className={styles.small}>Showing up to 100 invitations. SENT means the SMTP provider accepted the message, not that it reached the inbox. No passwords or secret invitation links are listed here.</p></section>;
}
