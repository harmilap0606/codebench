'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import type { AttemptReceipt } from '@/lib/attempts/core';
import { SCORING_NOTICE } from '@/lib/grading/core';
import styles from './assignment.module.css';

/**
 * Restyled copy of components/attempts/start-attempt.tsx.
 * The logic (state, the fetch on mount, the confirm() prompt, the POST, the redirect) is unchanged;
 * only the markup and class names are new.
 */
const RULES = [
  'One attempt per candidate and published version.',
  'The deadline is the earlier of the duration limit or the assessment closing time.',
  'Closing the browser does not pause the timer.',
  'MCQ choices and code save to the server. Final submission locks the saved answers.',
];

const Tick = () => <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M3 8.5l3.2 3L13 4.5" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></svg>;
const Arrow = () => <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M3 8h10M9 4l4 4-4 4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>;

export default function StartCard({ invitationId }: { invitationId: string }) {
    const [attempt, setAttempt] = useState<AttemptReceipt | null>(null), [loading, setLoading] = useState(true), [busy, setBusy] = useState(false), [error, setError] = useState('');
    useEffect(() => { let active = true; fetch(`/api/candidate/assignments/${invitationId}/attempt`, { cache: 'no-store' }).then(async (r) => { const d = await r.json(); if (!r.ok)
        throw Error(d.error ?? 'Unable to check attempt.'); if (active)
        setAttempt(d.attempt); }).catch(e => { if (active)
        setError(e.message); }).finally(() => { if (active)
        setLoading(false); }); return () => { active = false; }; }, [invitationId]);
    async function start() { if (!confirm('Start your one permitted attempt? The server timer starts immediately and continues if you close the browser.'))
        return; setBusy(true); setError(''); try {
        const r = await fetch(`/api/candidate/assignments/${invitationId}/attempt`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }), d = await r.json();
        if (!r.ok)
            throw Error(d.error ?? 'Unable to start.');
        location.assign(`/candidate/attempts/${d.attempt.id}`);
    }
    catch (e) {
        setError((e as Error).message);
        setBusy(false);
    } }

    const status = attempt ? attempt.state.replace(/_/g, ' ').toLowerCase().replace(/^./, c => c.toUpperCase()) : '';

    return <section className={styles.startCard}>
        <p className={styles.eyebrow}>Ready when you are</p>
        <h2>Your attempt</h2>
        <ul className={styles.rules}>
            {RULES.map(rule => <li key={rule}><span className={styles.tick}><Tick /></span>{rule}</li>)}
        </ul>
        <p className={styles.scoring}>{SCORING_NOTICE}</p>
        {error && <p role="alert" className={styles.error}>{error}</p>}
        {loading ? <p className={styles.checking}><i className={styles.spinner} />Checking saved attempt…</p>
            : attempt ? <div className={styles.resume}>
                <span className={styles.status}>Status: <b>{status}</b></span>
                <Link className={styles.cta} href={`/candidate/attempts/${attempt.id}`}>
                    <span>{attempt.state === 'IN_PROGRESS' ? 'Resume attempt' : 'View submission receipt'}</span>
                    <span className={styles.ctaDot}><Arrow /></span>
                </Link>
            </div>
            : <button type="button" className={styles.cta} disabled={busy} onClick={start}>
                <span>{busy ? 'Starting…' : 'Start assessment'}</span>
                <span className={styles.ctaDot}>{busy ? <i className={styles.spinnerDark} /> : <Arrow />}</span>
            </button>}
    </section>;
}
