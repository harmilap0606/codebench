"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import type { DraftDTO } from "@/lib/authoring/types";
import s from "./validation-panel.module.css";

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
        projectCases: { projectItemId: string; state: string }[];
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
    const failedProjectItems = status?.run?.state === "FAILED" ? status.run.projectCases.filter(item => item.state === "FAILED") : [];
    const hasOutputMismatch = failedCases.some(test => test.verdict === "OUTPUT_MISMATCH");
    const validationState = status?.run?.state ?? "NOT REQUESTED";
    const chipClass = draft.state === "PUBLISHED" || validationState === "PASSED" ? s.statusGood
        : ["FAILED", "UNAVAILABLE"].includes(validationState) ? s.statusBad
        : ["QUEUED", "RUNNING"].includes(validationState) ? s.statusRunning : "";
    return (
        <section className={s.panel}>
            <div className={s.head}>
                <h2 className={s.title}>{draft.state === "PUBLISHED" ? "Published version" : "Validate and publish"}</h2>
                <span className={`${s.statusChip} ${chipClass}`}>
                    {draft.state === "PUBLISHED" ? "PUBLISHED" : validationState}
                </span>
            </div>

            <details className={s.intro}>
                <summary>How validation works</summary>
                <p>Reference validation checks supplied solutions against supplied tests—not independent proof that the problem or expected answers are correct. Review the complete assessment before publishing. Hidden tests and reference code remain private.</p>
            </details>

            {error && <p className={s.error} role="alert">{error}</p>}

            {status && <>
                <p className={s.meta} aria-live="polite">Revision {status.revision} · validation {validationState}</p>
                {status.configurationNotice && <p className={s.notice}>{status.configurationNotice}</p>}

                {status.structuralIssues.length > 0 && <ul className={s.issues}>{status.structuralIssues.map(i => {
                    const match = /^Question (\d+):/.exec(i);
                    const item = match ? draft.items[Number(match[1]) - 1] : undefined;
                    return <li className={s.issue} key={i}>{i}{item && !isAdmin && <button type="button" className={`${s.button} ${s.buttonSecondary}`} disabled={busy || dirty} onClick={() => onEditQuestion(item.id)}>Edit question {match?.[1]}</button>}</li>;
                })}</ul>}

                {status.structuralIssues.some(i => i.includes("test harness")) && <p className={s.notice}>For each affected coding question, open its private test harness field and add the code that parses standard input, calls the named function with those values, and prints its return value. Save the question, then validate the updated draft again.</p>}
                {status.aiReviewRequired && <p className={s.notice}>AI-generated questions must be reviewed and marked reviewed before publication.</p>}
                {generating && <p className={s.notice}>Wait for AI generation to finish before validating or publishing this draft.</p>}
                {status.structuralIssues.length === 0 && status.run?.issues.length ? <ul className={s.issues}>{status.run.issues.map(i => <li className={s.issue} key={i}>{i}</li>)}</ul> : null}

                {status.run?.state === "FAILED" && <>
                    <p className={s.notice}>{failedProjectItems.length > 0
                        ? "A project reference solution failed its private checks. Review the project reference files and private grader, save a new revision, and validate again."
                        : hasOutputMismatch
                        ? "A reference solution did not produce the expected output. Correct the solution or its test cases, then save. This creates a new revision of this draft; you do not need a new assessment version."
                        : "Validation found a problem in this saved revision. Fix the reported question or settings and save to create a new revision of this draft; you do not need a new assessment version."}</p>
                    {!isAdmin && failedItemIds.length > 0 && <div className={s.failedActions}>{failedItemIds.map(itemId => {
                        const questionNumber = draft.items.findIndex(item => item.id === itemId) + 1;
                        return questionNumber > 0 && <button type="button" className={`${s.button} ${s.buttonSecondary}`} key={itemId} disabled={busy || dirty} onClick={() => onEditQuestion(itemId)}>Edit failed question {questionNumber}</button>;
                    })}</div>}
                    {!isAdmin && failedProjectItems.length > 0 && <div className={s.failedActions}>{failedProjectItems.map(item => {
                        const project = draft.projectItems?.find(value => value.id === item.projectItemId);
                        return project && <Link className={`${s.button} ${s.buttonSecondary}`} href={`/recruiter/project-drafts/${project.project.id}`} key={item.projectItemId}>Edit failed project: {project.project.title}</Link>;
                    })}</div>}
                </>}

                {running && <p className={s.notice}>Runs asynchronously in the validation worker. You may close this page. If progress stops, check the worker, VM and SSH tunnel; an expired worker lease is recovered after restart.</p>}

                {status.run && status.run.cases.length > 0 && <>
                    <div className={s.cases}>
                        <strong className={s.casesValue}>{status.run.cases.filter(c => c.state === "PASSED").length}/{status.run.cases.length}</strong>
                        <span className={s.casesLabel}>reference executions passed</span>
                    </div>
                    <details className={s.details}>
                        <summary>Execution outcomes (private author view)</summary>
                        {status.run.cases.map((c, i) => <p className={s.case} key={i}>Question {draft.items.findIndex(q => q.id === c.itemId) + 1} · {c.language} · case {c.testPosition}: {c.verdict ?? c.state}{c.time ? ` · ${c.time}s` : ""}{c.memory !== null ? ` · ${c.memory} KB` : ""}</p>)}
                    </details>
                </>}
                {status.run && status.run.projectCases.length > 0 && <div className={s.cases}>
                    <strong className={s.casesValue}>{status.run.projectCases.filter(item => item.state === "PASSED").length}/{status.run.projectCases.length}</strong>
                    <span className={s.casesLabel}>project reference solutions passed all private tests</span>
                    <details className={s.details}>
                        <summary>Project reference outcomes (private author view)</summary>
                        {status.run.projectCases.map(item => {
                            const project = draft.projectItems?.find(value => value.id === item.projectItemId);
                            return <p className={s.case} key={item.projectItemId}>{project?.project.title ?? "Project task"}: {item.state}</p>;
                        })}
                    </details>
                </div>}
            </>}

            <div className={s.actions}>{draft.state === "DRAFT" ? <>
                <button className={s.button} disabled={busy || dirty || generating || Boolean(running) || !isCurrent || status?.run?.state === "FAILED"} onClick={() => action("validation")}>{status?.run?.state === "FAILED" ? "Fix failed questions first" : status?.run?.state === "UNAVAILABLE" ? "Retry validation" : "Validate saved assessment"}</button>
                {!isAdmin && <button className={`${s.button} ${s.buttonSecondary}`} disabled={busy || dirty || generating || !isCurrent || !status?.publishable} onClick={() => action("publish")}>Publish reviewed version</button>}
            </> : <>
                <p className={s.notice}>This version is immutable. You may invite candidates to this version. Accepted candidates can explicitly start a timed attempt. Final saved answers are graded by the execution worker; scores follow the published result-visibility setting.</p>
                {!isAdmin && <><button className={s.button} disabled={busy} onClick={() => action("new-draft")}>Create editable next version</button>{newId && <Link className={s.link} href={`/recruiter/assessments/${newId}`}>Open new draft</Link>}</>}
            </>}</div>
        </section>
    );
}
