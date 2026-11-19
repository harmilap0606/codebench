"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import type { DraftDTO } from "@/lib/authoring/types";
import styles from "./authoring.module.css";
type Status = {
    revision: number;
    state: string;
    structuralIssues: string[];
    publishable: boolean;
    aiReviewRequired: boolean;
    configurationNotice?: string;
    run: null | {
        id: string;
        revision: number;
        state: string;
        issues: string[];
        leaseUntil: string | null;
        cases: {
            itemId: string;
            language: string;
            testPosition: number;
            state: string;
            verdict: string | null;
            time: string | null;
            memory: number | null;
        }[];
    };
};
export default function ValidationPanel({ draft, dirty, isAdmin = false, onPublished, onEditQuestion }: {
    draft: DraftDTO;
    dirty: boolean;
    isAdmin?: boolean;
    onPublished: (draft: DraftDTO) => void;
    onEditQuestion: (itemId: string) => void;
}) {
    const [status, setStatus] = useState<Status>(), [error, setError] = useState(""), [busy, setBusy] = useState(false), [newId, setNewId] = useState<string>();
    useEffect(() => {
        let stopped = false;
        let timer: ReturnType<typeof setTimeout>;
        async function poll() { try {
            const r = await fetch(`/api/assessment-versions/${draft.id}/validation`, { cache: "no-store" });
            const value = await r.json();
            if (!r.ok)
                throw new Error(value.error ?? "Validation status unavailable.");
            if (!stopped) {
                setStatus(value);
                setError("");
            }
        }
        catch (e) {
            if (!stopped)
                setError(e instanceof Error ? e.message : "Validation status unavailable.");
        }
        finally {
            if (!stopped)
                timer = setTimeout(poll, 3000);
        } }
        setStatus(undefined);
        void poll();
        return () => { stopped = true; clearTimeout(timer); };
    }, [draft.id, draft.revision, draft.state]);
    async function action(name: "validation" | "publish" | "new-draft") {
        if (dirty) {
            setError("Save or discard unsaved changes before continuing.");
            return;
        }
        if (name === "publish" && !confirm("I reviewed the questions, answer keys, test cases, marks and execution-validation results. Publish and permanently freeze this version?"))
            return;
        setBusy(true);
        setError("");
        try {
            const r = await fetch(`/api/assessment-versions/${draft.id}/${name}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ revision: draft.revision }) });
            const value = await r.json();
            if (!r.ok)
                throw new Error(value.error ?? "Request failed.");
            if (name === "publish")
                onPublished(value.draft);
            else if (name === "new-draft")
                setNewId(value.id);
            else {
                const latest = await fetch(`/api/assessment-versions/${draft.id}/validation`, { cache: "no-store" });
                if (latest.ok)
                    setStatus(await latest.json());
            }
        }
        catch (e) {
            setError(e instanceof Error ? e.message : "Connection failed.");
        }
        finally {
            setBusy(false);
        }
    }
    const running = status?.run && ["QUEUED", "RUNNING"].includes(status.run.state), isCurrent = status?.revision === draft.revision, generating = Boolean(draft.aiGenerationJob);
    const failedCases = status?.run?.state === "FAILED" ? status.run.cases.filter(test => test.state === "FAILED") : [];
    const failedItemIds = [...new Set(failedCases.map(test => test.itemId))];
    const hasOutputMismatch = failedCases.some(test => test.verdict === "OUTPUT_MISMATCH");
    return <section className={styles.panel}><h2>{draft.state === "PUBLISHED" ? "Published version" : "Validate and publish"}</h2>
 <p className={styles.small}>Reference validation checks supplied solutions against supplied tests—not independent proof that the problem or expected answers are correct. Review the complete assessment before publishing. Hidden tests and reference code remain private.</p>
 {error && <p className={styles.error} role="alert">{error}</p>}
 {status && <><p aria-live="polite">Validation: <strong>{status.run?.state ?? "NOT REQUESTED"}</strong> · revision {status.revision}</p>{status.configurationNotice && <p className={styles.notice}>{status.configurationNotice}</p>}
 {status.structuralIssues.length > 0 && <ul>{status.structuralIssues.map(i => {
     const match = /^Question (\d+):/.exec(i);
     const item = match ? draft.items[Number(match[1]) - 1] : undefined;
     return <li key={i}>{i}{item && !isAdmin && <button type="button" className={`${styles.button} ${styles.secondary}`} disabled={busy || dirty} onClick={() => onEditQuestion(item.id)}>Edit question {match?.[1]}</button>}</li>;
 })}</ul>}
 {status.structuralIssues.some(i => i.includes("test harness")) && <p className={styles.notice}>For each affected coding question, open its private test harness field and add the code that parses standard input, calls the named function with those values, and prints its return value. Save the question, then validate the updated draft again.</p>}
 {status.aiReviewRequired && <p className={styles.notice}>AI-generated questions must be reviewed and marked reviewed before publication.</p>}
 {generating && <p className={styles.notice}>Wait for AI generation to finish before validating or publishing this draft.</p>}
 {status.structuralIssues.length === 0 && status.run?.issues.length ? <ul>{status.run.issues.map(i => <li key={i}>{i}</li>)}</ul> : null}
 {status.run?.state === "FAILED" && <><p className={styles.notice}>{hasOutputMismatch
     ? "A reference solution did not produce the expected output. Correct the solution or its test cases, then save. This creates a new revision of this draft; you do not need a new assessment version."
     : "Validation found a problem in this saved revision. Fix the reported question or settings and save to create a new revision of this draft; you do not need a new assessment version."}</p>
   {!isAdmin && failedItemIds.map(itemId => {
     const questionNumber = draft.items.findIndex(item => item.id === itemId) + 1;
     return questionNumber > 0 && <button type="button" className={`${styles.button} ${styles.secondary}`} key={itemId} disabled={busy || dirty} onClick={() => onEditQuestion(itemId)}>Edit failed question {questionNumber}</button>;
   })}</>}
 {running && <p className={styles.notice}>Runs asynchronously in the validation worker. You may close this page. If progress stops, check the worker, VM and SSH tunnel; an expired worker lease is recovered after restart.</p>}
 {status.run && status.run.cases.length > 0 && <><p>{status.run.cases.filter(c => c.state === "PASSED").length}/{status.run.cases.length} reference executions passed.</p><details><summary>Execution outcomes (private author view)</summary>{status.run.cases.map((c, i) => <p className={styles.small} key={i}>Question {draft.items.findIndex(q => q.id === c.itemId) + 1} · {c.language} · case {c.testPosition}: {c.verdict ?? c.state}{c.time ? ` · ${c.time}s` : ""}{c.memory !== null ? ` · ${c.memory} KB` : ""}</p>)}</details></>}
 </>}
 <div className={styles.actions}>{draft.state === "DRAFT" ? <>
 <button className={styles.button} disabled={busy || dirty || generating || Boolean(running) || !isCurrent || status?.run?.state === "FAILED"} onClick={() => action("validation")}>{status?.run?.state === "FAILED" ? "Fix failed questions first" : status?.run?.state === "UNAVAILABLE" ? "Retry validation" : "Validate saved assessment"}</button>
 {!isAdmin && <button className={styles.button} disabled={busy || dirty || generating || !isCurrent || !status?.publishable} onClick={() => action("publish")}>Publish reviewed version</button>}
 </> : <><p>This version is immutable. You may invite candidates to this version. Accepted candidates can explicitly start a timed attempt. Final saved answers are graded by the execution worker; scores follow the published result-visibility setting.</p>{!isAdmin && <><button className={styles.button} disabled={busy} onClick={() => action("new-draft")}>Create editable next version</button>{newId && <Link href={`/recruiter/assessments/${newId}`}>Open new draft</Link>}</>}</>}</div>
 </section>;
}
