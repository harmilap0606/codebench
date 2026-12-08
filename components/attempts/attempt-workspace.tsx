'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import Editor, { loader } from '@monaco-editor/react';
import type { AnswerInput, AttemptData, AttemptReceipt, CandidateQuestion } from '@/lib/attempts/core';
import { assessmentLanguageCatalog, type AssessmentLanguage } from '@/lib/assessment-languages';
import s from '@/components/authoring/authoring.module.css';
import a from './attempts.module.css';
import SampleRunner from '@/components/grading/sample-runner';
import CandidateResult from '@/components/grading/candidate-result';
import ProjectTerminal from './project-terminal';
import {SCORING_NOTICE} from '@/lib/grading/core';
loader.config({ paths: { vs: '/monaco/vs' } });
type Draft = {
    kind: 'MCQ';
    optionId: string | null;
} | {
    kind: 'CODING';
    language: AssessmentLanguage;
    sourceCode: string;
} | {
    kind: 'PROJECT';
    files: { path: string; content: string }[];
};
type Pending = {
    draft: Draft;
    sequence: number;
};
function ProjectFilesEditor({ question, draft, readOnly, onEdit }: {
    question: Extract<CandidateQuestion, { kind: 'PROJECT' }>;
    draft: Extract<Draft, { kind: 'PROJECT' }>;
    readOnly: boolean;
    onEdit: (files: { path: string; content: string }[]) => void;
}) {
    const [selectedPath, setSelectedPath] = useState(question.projectFiles[0]?.path ?? '');
    const template = question.projectFiles.find(file => file.path === selectedPath) ?? question.projectFiles[0];
    const saved = draft.files.find(file => file.path === template?.path);
    const content = template?.role === 'CANDIDATE' ? (saved?.content ?? template.content) : template?.content ?? '';
    return <div className={a.projectWorkspace}>
        <aside aria-label="Project files"><strong>PROJECT FILES</strong>{question.projectFiles.map(file => <button key={file.path} className={file.path === template?.path ? a.projectFileSelected : ''} onClick={() => setSelectedPath(file.path)}>{file.path}<small>{file.role === 'VISIBLE_TEST' ? 'visible test · read only' : file.editable ? 'editable' : 'read only'}</small></button>)}</aside>
        <div className={a.projectEditor}><div className={a.projectEditorHeader}>{template?.path ?? 'No project files'}{template?.role === 'VISIBLE_TEST' && <span>Visible tests</span>}</div>
            {template && <Editor key={template.path} height="460px" language="plaintext" value={content} theme="vs" onChange={value => {
                if (!template.editable || template.role !== 'CANDIDATE' || readOnly) return;
                onEdit(draft.files.map(file => file.path === template.path ? { ...file, content: value ?? '' } : file));
            }} options={{ readOnly: readOnly || template.role !== 'CANDIDATE' || !template.editable, minimap: { enabled: false }, automaticLayout: true, wordWrap: 'on', scrollBeyondLastLine: false, ariaLabel: `Project file ${template.path}` }} />}
        </div>
    </div>;
}
async function request(path: string, body?: unknown, method = 'POST') {
    const r = await fetch(path, { cache: 'no-store', signal: AbortSignal.timeout(15000), ...(body === undefined ? {} : { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }) });
    const data = await r.json();
    if (r.status === 401) data.error = "Session expired. Keep this tab open, sign in again in a new tab, then retry saving before the deadline.";
    return { r, data };
}
function draftFor(q: CandidateQuestion): Draft {
    if (q.kind === 'MCQ') return { kind: 'MCQ', optionId: q.answer.optionId };
    if (q.kind === 'CODING') return { kind: 'CODING', language: q.answer.codeSubmission?.language ?? q.languages[0]?.language ?? 'python', sourceCode: q.answer.codeSubmission?.sourceCode ?? q.languages[0]?.starterCode ?? '' };
    const saved = q.answer.projectFiles;
    return { kind: 'PROJECT', files: saved ?? q.projectFiles.filter(file => file.role === 'CANDIDATE').map(file => ({ path: file.path, content: file.content })) };
}
export default function AttemptWorkspace({ attemptId }: {
    attemptId: string;
}) {
    const [data, setData] = useState<AttemptData | null>(null), [drafts, setDrafts] = useState<Record<string, Draft>>({}), [selected, setSelected] = useState(0), [error, setError] = useState(''), [status, setStatus] = useState('Loading saved attempt…'), [dirtyCount, setDirtyCount] = useState(0), [saving, setSaving] = useState(false), [submitting, setSubmitting] = useState(false), [blocked, setBlocked] = useState(false), [remaining, setRemaining] = useState(0), [dark, setDark] = useState(false);
    const current = useRef<AttemptData | null>(null), pending = useRef(new Map<string, Pending>()), sequence = useRef(0), busy = useRef(false), finalizing = useRef(false), conflict = useRef(false), clock = useRef({ remaining: 0, syncedAt: 0 }), mounted = useRef(false);
    const base = `/api/candidate/attempts/${attemptId}`;
    const syncReceipt = useCallback((receipt: AttemptReceipt) => { clock.current = { remaining: Math.max(0, Date.parse(receipt.deadlineAt) - Date.parse(receipt.serverNow)), syncedAt: performance.now() }; setRemaining(clock.current.remaining); if (current.current) {
        current.current = { ...current.current, attempt: receipt };
        setData(current.current);
    } }, []);
    const load = useCallback(async () => { setError(''); try {
        const { r, data: d } = await request(base);
        if (!r.ok)
            throw Error(d.error ?? 'Unable to load attempt.');
        current.current = d;
        pending.current.clear();
        conflict.current = false;
        setBlocked(false);
        setDirtyCount(0);
        setData(d);
        setDrafts(Object.fromEntries((d.questions as CandidateQuestion[]).map(q => [q.id, draftFor(q)])));
        syncReceipt(d.attempt);
        setStatus('Displaying answers saved on the server.');
    }
    catch (e) {
        setError((e as Error).message);
    } }, [base, syncReceipt]);
    useEffect(() => { mounted.current = true; void load(); const update = () => setDark(document.documentElement.dataset.theme !== 'light'); update(); window.addEventListener('codebench-theme-change', update); return () => { mounted.current = false; window.removeEventListener('codebench-theme-change', update); }; }, [load]);
    const flush = useCallback(async () => {
        if (busy.current || conflict.current || !current.current || current.current.attempt.state !== 'IN_PROGRESS')
            return false;
        busy.current = true;
        setSaving(true);
        try {
            while (pending.current.size) {
                const [id, entry] = pending.current.entries().next().value as [
                    string,
                    Pending
                ];
                const q = current.current!.questions.find(q => q.id === id)!;
                const body = { ...entry.draft, revision: q.answer.revision } as AnswerInput;
                const before = current.current!.attempt.revision;
                const { r, data: d } = await request(`${base}/answers/${id}`, body, 'PUT');
                if (d.closed) {
                    syncReceipt(d.attempt);
                    setError('The attempt is closed. Unsaved changes were not included; only server-saved answers are final.');
                    return false;
                }
                if (!r.ok) {
                    if (r.status === 409) {
                        conflict.current = true;
                        setBlocked(true);
                    }
                    throw Error(d.error ?? 'Save failed. Keep this tab open and retry.');
                }
                current.current = { ...current.current!, questions: current.current!.questions.map(q => {
                    if (q.id !== id) return q;
                    if (q.kind === 'PROJECT' && body.kind === 'PROJECT') return { ...q, answer: { revision: d.answerRevision, optionId: null, codeSubmission: null, projectFiles: body.files } };
                    if (q.kind === 'MCQ' && body.kind === 'MCQ') return { ...q, answer: { revision: d.answerRevision, optionId: body.optionId, codeSubmission: null } };
                    if (q.kind === 'CODING' && body.kind === 'CODING') return { ...q, answer: { revision: d.answerRevision, optionId: null, codeSubmission: { language: body.language, sourceCode: body.sourceCode } } };
                    return q;
                }) };
                const changedElsewhere = d.answerRevision > q.answer.revision + 1 || d.attempt.revision > before + (d.answerRevision > q.answer.revision ? 1 : 0);
                syncReceipt(d.attempt);
                if (pending.current.get(id)?.sequence === entry.sequence)
                    pending.current.delete(id);
                setDirtyCount(pending.current.size);
                if (changedElsewhere) {
                    conflict.current = true;
                    setBlocked(true);
                    throw Error('Another request changed saved answers while saving. Copy unsaved work, then reload saved answers before submitting.');
                }
            }
            setStatus('All changes saved on the server.');
            setError('');
            return true;
        }
        catch (e) {
            setStatus('Not all changes are saved. Keep this tab open.');
            setError((e as Error).message);
            return false;
        }
        finally {
            busy.current = false;
            if (mounted.current)
                setSaving(false);
        }
    }, [base, syncReceipt]);
    useEffect(() => { const timer = setInterval(() => { if (!finalizing.current && pending.current.size)
        void flush(); }, 5000); return () => clearInterval(timer); }, [flush]);
    const poll = useCallback(async () => {
        if (busy.current || finalizing.current || !current.current || current.current.attempt.state !== 'IN_PROGRESS')
            return;
        try {
            const { r, data: d } = await request(base);
            if (!r.ok) {
                setError(d.error ?? 'Unable to verify saved attempt.');
                return;
            }
            if (busy.current || finalizing.current)
                return;
            if (d.attempt.state === 'IN_PROGRESS' && d.attempt.revision !== current.current.attempt.revision) {
                conflict.current = true;
                setBlocked(true);
                setError('Another tab/request changed this attempt. Copy unsaved work, then reload saved answers.');
                return;
            }
            syncReceipt(d.attempt);
        }
        catch {
            setError('Connection unavailable. The server timer continues; keep this tab open and retry saving before the deadline.');
        }
    }, [base, syncReceipt]);
    useEffect(() => { const timer = setInterval(() => void poll(), 10000); const online = () => { void poll(); if (!finalizing.current)
        void flush(); }; window.addEventListener('online', online); return () => { clearInterval(timer); window.removeEventListener('online', online); }; }, [poll, flush]);
    useEffect(() => { const timer = setInterval(() => { setRemaining(Math.max(0, clock.current.remaining - (performance.now() - clock.current.syncedAt))); }, 500); return () => clearInterval(timer); }, []);
    useEffect(() => { if (data?.attempt.state === 'IN_PROGRESS' && remaining === 0)
        void poll(); }, [remaining, data?.attempt.state, poll]);
    useEffect(() => { const warn = (e: BeforeUnloadEvent) => { if (pending.current.size || busy.current) {
        e.preventDefault();
        e.returnValue = '';
    } }; window.addEventListener('beforeunload', warn); return () => window.removeEventListener('beforeunload', warn); }, []);
    function edit(q: CandidateQuestion, value: Draft) { if (finalizing.current || conflict.current || current.current?.attempt.state !== 'IN_PROGRESS' || remaining <= 0)
        return; setDrafts(old => ({ ...old, [q.id]: value })); pending.current.set(q.id, { draft: value, sequence: ++sequence.current }); setDirtyCount(pending.current.size); setStatus('Unsaved changes — autosave checks every 5 seconds.'); }
 async function prepareProject(q: Extract<CandidateQuestion, { kind: 'PROJECT' }>, draft: Extract<Draft, { kind: 'PROJECT' }>) {
    const attempt = current.current;
    if (!attempt || busy.current || finalizing.current || conflict.current || attempt.attempt.state !== 'IN_PROGRESS' || remaining <= 0) return null;
    const saved = attempt.questions.find(item => item.id === q.id);
    if (!saved || saved.kind !== 'PROJECT') return null;
    if (saved.answer.revision === 0 && !pending.current.has(q.id)) {
        pending.current.set(q.id, { draft, sequence: ++sequence.current });
        setDirtyCount(pending.current.size);
    }
    if (pending.current.size && !await flush()) return null;
    const latest = current.current?.questions.find(item => item.id === q.id);
    return latest?.kind === 'PROJECT' ? latest.answer.revision : null;
 }
 function downloadCode() { const lines = Object.entries(drafts).filter(([, d]) => d.kind === 'CODING' || d.kind === 'PROJECT').map(([id, d]) => ({ itemId: id, ...d })); const url = URL.createObjectURL(new Blob([JSON.stringify(lines, null, 2)], { type: 'application/json' })); const link = document.createElement('a'); link.href = url; link.download = 'codebench-own-code-backup.json'; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); }
    async function submit() {
        if (busy.current || finalizing.current || conflict.current)
            return;
        if (!confirm('Submit this assessment finally? Saved answers will be locked and cannot be edited. Unanswered questions remain unanswered.'))
            return;
        finalizing.current = true;
        setSubmitting(true);
        setError('');
        try {
            if (pending.current.size && !await flush())
                return;
            const { r, data: d } = await request(`${base}/submit`, { revision: current.current!.attempt.revision });
            if (!r.ok) {
                if (r.status === 409) {
                    conflict.current = true;
                    setBlocked(true);
                }
                throw Error(d.error ?? 'Submission could not be confirmed. Retry to retrieve the authoritative receipt.');
            }
            syncReceipt(d.attempt);
            setStatus('Final submission confirmed by the server.');
        }
        catch (e) {
            setError((e as Error).message);
        }
        finally {
            finalizing.current = false;
            setSubmitting(false);
        }
    }
    if (!data)
        return <section className={s.panel}><p>{status}</p>{error && <p className={s.error} role="alert">{error} {/Session expired/.test(error) && <a href="/login" target="_blank" rel="noopener noreferrer">Sign in again in a new tab</a>}</p>}<button className={s.button} onClick={() => void load()}>Retry loading</button></section>;
    const closed = data.attempt.state !== 'IN_PROGRESS', q = data.questions[selected], draft = q ? drafts[q.id] : null, readOnly = closed || blocked || submitting || remaining <= 0, seconds = Math.ceil(remaining / 1000);
    return <><section className={`${s.panel} ${a.summary}`}><h2>{data.assessment.title}</h2><p>Published version {data.assessment.version} · {data.assessment.maximumMarks} marks</p><p>Status: <strong>{data.attempt.state}</strong> · Saved answers: {data.attempt.answeredCount}/{data.attempt.totalQuestions}</p>{!closed && <p className={a.timer} role="timer" aria-label="Time remaining">{Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')} remaining</p>}<p>Server deadline: {new Date(data.attempt.deadlineAt).toLocaleString()}</p><p className={s.small}>The server decides the deadline. Closing this tab does not pause the attempt. Public sample runs are separate from final grading. Only final server-saved answers are graded.</p></section>
 {error && <p className={s.error} role="alert">{error} {/Session expired/.test(error) && <a href="/login" target="_blank" rel="noopener noreferrer">Sign in again in a new tab</a>}</p>}
 {closed ? <><section className={s.panel}><h2>{data.attempt.state === 'SUBMITTED' ? 'Submission received' : 'Time ended'}</h2><p>Finalized: {data.attempt.finalizedAt ? new Date(data.attempt.finalizedAt).toLocaleString() : 'Awaiting server confirmation'}</p><p>Your server-saved answers are locked. {data.attempt.state === 'EXPIRED' ? 'Answers saved before the deadline were retained.' : ''} Grading is processed separately by the server.</p>{dirtyCount > 0 && <><p>There are unsaved changes in this tab. They are not part of your final submission.</p><button className={s.button} onClick={downloadCode}>Download this tab’s code copy</button></>}<a href="/candidate">Back to candidate workspace</a></section><CandidateResult attemptId={attemptId}/></> : <>
 <p className={s.small}>{SCORING_NOTICE}</p><p className={s.notice} aria-live="polite">{status} {saving ? 'Saving…' : `${dirtyCount} question(s) with unsaved changes.`} {remaining === 0 ? 'Deadline reached; verifying server status.' : ''}</p>
 {blocked && <div className={s.notice}><p>Automatic writes are paused to avoid overwriting another tab. Download/copy unsaved work before reloading.</p><button className={s.button} onClick={downloadCode}>Download code copy</button><button className={`${s.button} ${s.secondary}`} onClick={() => { if (confirm('Discard this tab’s unsaved changes and load server-saved answers?'))
            void load(); }}>Reload saved answers</button></div>}
 <nav className={a.navigation} aria-label="Assessment questions">{data.questions.map((item, i) => <button key={item.id} className={`${s.button} ${i === selected ? '' : s.secondary}`} onClick={() => setSelected(i)} aria-current={i === selected ? 'step' : undefined}>Question {i + 1}{pending.current.has(item.id) ? ' *' : ''}</button>)}</nav>
 {q && draft && <section className={s.panel}><h2>{q.position}. {q.title}</h2><p>{q.marks} marks{data.assessment.negativeMarking && q.kind === 'MCQ' ? ` · Incorrect-answer penalty: ${q.negativePenalty}` : ''}</p><p className={a.statement}>{q.statement}</p>
 {q.kind === 'MCQ' && draft.kind === 'MCQ' ? <fieldset disabled={readOnly} className={a.options}><legend>Select one answer</legend>{q.options.map(o => <label key={o.id}><input type="radio" name={q.id} checked={draft.optionId === o.id} onChange={() => edit(q, { kind: 'MCQ', optionId: o.id })}/><span>{o.text}</span></label>)}<button className={`${s.button} ${s.secondary}`} onClick={() => edit(q, { kind: 'MCQ', optionId: null })}>Clear answer</button></fieldset> : draft.kind === 'CODING' ? <>
 <h3>Input</h3><pre className={s.pre}>{q.inputFormat}</pre><h3>Output</h3><pre className={s.pre}>{q.outputFormat}</pre><h3>Constraints</h3><pre className={s.pre}>{q.constraints}</pre><p>CPU {q.cpuTimeMs} ms · Wall {q.wallTimeMs} ms · Memory {q.memoryKb} KB</p>
 {q.samples.map(t => <section key={t.position}><h3>Sample {t.position}</h3><div className={s.grid}><div>{q.languages.some(language => language.language === 'sql') ? 'Database fixture SQL' : 'Input'}<pre className={s.pre}>{t.input}</pre></div><div>Expected output<pre className={s.pre}>{t.expectedOutput}</pre></div></div>{t.explanation && <p>{t.explanation}</p>}</section>)}
 <label className={s.label} htmlFor="attempt-language">Programming language</label><select id="attempt-language" className={s.select} value={draft.language} disabled={readOnly || dirtyCount > 0 || saving} onChange={e => { const language = e.target.value as AssessmentLanguage; if (confirm('Switch language and load its starter code? Previously saved code remains in server history.'))
                    edit(q, { kind: 'CODING', language, sourceCode: q.languages.find(l => l.language === language)?.starterCode ?? '' }); }}>{q.languages.map(l => <option key={l.language} value={l.language}>{assessmentLanguageCatalog[l.language].label}</option>)}</select>
 {q.languages.find(l => l.language === draft.language)?.executionMode === 'FUNCTION' && <p className={s.notice}>Write the solution function only. CodeBench supplies the input parser and calls your function for each test case.</p>}
 {q.languages.find(l => l.language === draft.language)?.executionMode === 'SQL' && <p className={s.notice}>Write a SQLite query. Each public sample runs against its own fresh database fixture.</p>}
 <SampleRunner key={q.id} attemptId={attemptId} itemId={q.id} sampleCount={q.samples.length} disabled={readOnly||saving} prepare={async()=>{if(busy.current||finalizing.current||conflict.current)return null;if(current.current?.questions.find(item=>item.id===q.id)?.answer.revision===0&&!pending.current.has(q.id)){pending.current.set(q.id,{draft,sequence:++sequence.current});setDirtyCount(pending.current.size);}if(pending.current.size&&!await flush())return null;return current.current?.questions.find(item=>item.id===q.id)?.answer.revision??null;}}/>
 <div className={a.editor}><Editor key={q.id} height="360px" language={assessmentLanguageCatalog[draft.language].editor} value={draft.sourceCode} theme={dark ? 'vs-dark' : 'vs'} onChange={value => edit(q, { ...draft, sourceCode: value ?? '' })} options={{ readOnly, minimap: { enabled: false }, automaticLayout: true, wordWrap: 'on', scrollBeyondLastLine: false, ariaLabel: 'Assessment solution code' }}/></div>
 <details><summary>Plain-text editor fallback</summary><textarea aria-label="Plain-text solution code" className={`${s.textarea} ${s.code}`} value={draft.sourceCode} disabled={readOnly} onChange={e => edit(q, { ...draft, sourceCode: e.target.value })}/></details>
 <p className={s.small}>{q.languages.find(l => l.language === draft.language)?.executionMode === 'FUNCTION' ? 'Function-only solution. The private test harness reads each input and calls your function.' : 'Standard input/output program.'} Maximum saved source: 32 KiB. Changed code is saved as immutable revisions; the selected last saved revision is final. Public sample runs use saved code; final grading uses weighted hidden cases. Changing language replaces the current draft after confirmation.</p>
 </> : q.kind === 'PROJECT' && draft.kind === 'PROJECT' ? <><ProjectFilesEditor question={q} draft={draft} readOnly={readOnly} onEdit={files => edit(q, { kind: 'PROJECT', files })} /><ProjectTerminal attemptId={attemptId} projectItemId={q.id} files={draft.files} testCommand={q.testCommand} disabled={readOnly || submitting} prepare={() => prepareProject(q, draft)} /></> : null}</section>}
 <div className={s.actions}><button className={s.button} disabled={readOnly || saving || dirtyCount === 0} onClick={() => void flush()}>{saving ? 'Saving…' : 'Save now'}</button><button className={`${s.button} ${s.secondary}`} onClick={downloadCode}>Download code copy</button><button className={s.button} disabled={readOnly || saving} onClick={() => void submit()}>{submitting ? 'Confirming submission…' : 'Submit assessment finally'}</button></div>
 <p className={s.small}>Use one tab per attempt. Refresh restores only server-saved answers; unsaved changes stay in this tab’s memory and may be lost if you close it. If disconnected, keep this tab open and retry before the deadline. The deadline cannot be extended by a browser/network failure.</p>
 </>}</>;
}
