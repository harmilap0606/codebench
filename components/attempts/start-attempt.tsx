'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import type { AttemptReceipt } from '@/lib/attempts/core';
import {SCORING_NOTICE} from '@/lib/grading/core';
import s from '@/components/authoring/authoring.module.css';
export default function StartAttempt({ invitationId }: {
    invitationId: string;
}) {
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
    return <section className={`${s.panel} ${s.assessmentStart}`}><p className={s.stepEyebrow}>READY WHEN YOU ARE</p><h2>Your attempt</h2><p>One attempt per candidate and published version. The deadline is the earlier of the duration limit or assessment closing time. Closing the browser does not pause it.</p><p>MCQ choices and code save to the server. Final submission locks the saved answers.</p><p className={s.small}>{SCORING_NOTICE}</p>{error && <p role="alert" className={s.error}>{error}</p>}{loading ? <p>Checking saved attempt…</p> : attempt ? <><p>Status: <strong>{attempt.state}</strong></p><Link className={s.startLink} href={`/candidate/attempts/${attempt.id}`}>{attempt.state === 'IN_PROGRESS' ? 'Resume attempt' : 'View submission receipt'} <span aria-hidden="true">→</span></Link></> : <button className={s.button} disabled={busy} onClick={start}>{busy ? 'Starting…' : 'Start assessment'}</button>}</section>;
}
