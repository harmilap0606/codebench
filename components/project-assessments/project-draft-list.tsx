"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import styles from "./project-assessments.module.css";

type ProjectSummary = {
  id: string; title: string; state: string; difficulty: string; durationMinutes: number;
  runtimeProfileId: string; revision: number; fileCount: number; updatedAt: string;
  assessmentItem: { id: string; position: number; marks: string } | null;
};

export default function ProjectDraftList({ assessmentVersionId, assessmentRevision, initial, canCreate }: {
  assessmentVersionId: string; assessmentRevision: number; initial: ProjectSummary[]; canCreate: boolean;
}) {
  const router = useRouter();
  const [projects, setProjects] = useState(initial);
  const [revision, setRevision] = useState(assessmentRevision);
  const [creating, setCreating] = useState(false);
  const [attaching, setAttaching] = useState<string | null>(null);
  const [marks, setMarks] = useState<Record<string, string>>({});
  const [error, setError] = useState("");

  async function createProject() {
    setCreating(true); setError("");
    try {
      const response = await fetch(`/api/assessment-versions/${assessmentVersionId}/project-drafts`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: "Untitled project question",
          description: "Complete the required behavior across the provided project files.",
          difficulty: "INTERMEDIATE", durationMinutes: 45, runtimeProfileId: "node20-express5-v1",
          commands: { install: "npm ci", build: null, run: "npm start", test: "npm test" },
          previewEnabled: false, previewPort: null,
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Could not create a project question.");
      setProjects(current => [{ ...data.draft, fileCount: data.draft.files.length }, ...current]);
      router.push(`/recruiter/project-drafts/${data.draft.id}`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not create a project question.");
    } finally { setCreating(false); }
  }

  async function attachProject(project: ProjectSummary) {
    setAttaching(project.id); setError("");
    try {
      const response = await fetch(`/api/project-drafts/${project.id}/assessment-item`, {
        method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ marks: marks[project.id] ?? project.assessmentItem?.marks ?? "10", revision }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Could not add project to the assessment.");
      setProjects(current => current.map(item => item.id === project.id ? { ...item, assessmentItem: data.item } : item));
      setRevision(data.item.revision);
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not add project to the assessment.");
    } finally { setAttaching(null); }
  }

  return <section className={styles.listPanel}>
    <div className={styles.listToolbar}><div><h2>Multi-file projects</h2><p>Each question has its own file tree, candidate-visible files, and private evaluator assets.</p></div>
      {canCreate && <button className={styles.primaryButton} disabled={creating} onClick={createProject}>{creating ? "Creating…" : "+ New project question"}</button>}
    </div>
    {error && <p className={styles.error} role="alert">{error}</p>}
    {projects.length === 0 ? <div className={styles.empty}><h3>No project questions yet</h3><p>Create one to start building a multi-file coding task.</p></div> :
      <div className={styles.projectRows}>{projects.map(project => <div className={styles.projectEntry} key={project.id}><Link className={styles.projectRow} href={`/recruiter/project-drafts/${project.id}`}>
        <span className={styles.projectIcon} aria-hidden="true">⌘</span><span className={styles.projectInfo}><strong>{project.title}</strong><small>{project.fileCount} files · {project.difficulty.toLowerCase()} · {project.durationMinutes} min</small></span>
        <span className={styles.projectState}>{project.assessmentItem ? `Assessment item ${project.assessmentItem.position} · ${project.assessmentItem.marks} marks` : `${project.state} · r${project.revision}`}</span><span aria-hidden="true">→</span>
      </Link><div className={styles.projectAttach}><label>Marks <input aria-label={`Marks for ${project.title}`} inputMode="decimal" value={marks[project.id] ?? project.assessmentItem?.marks ?? "10"} onChange={event => setMarks(current => ({ ...current, [project.id]: event.target.value }))} /></label>
        <button className={styles.secondaryButton} disabled={attaching !== null} onClick={() => void attachProject(project)}>{attaching === project.id ? "Saving…" : project.assessmentItem ? "Update assessment item" : "Add to assessment"}</button>
      </div></div>)}</div>}
  </section>;
}
