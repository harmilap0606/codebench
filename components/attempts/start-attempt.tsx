"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import type { AttemptReceipt } from "@/lib/attempts/core";
import { SCORING_NOTICE } from "@/lib/grading/core";
import { setProctorPreflightStreams, stopProctorPreflightStreams } from "./proctor-preflight-streams";
import s from "@/components/authoring/authoring.module.css";

type ProctorMode = "OFF" | "BASIC" | "CAMERA" | "CAMERA_SCREEN";
type AssignmentState = { attempt: AttemptReceipt | null; proctoring: { enabled: boolean; mode: ProctorMode } };
const needsCamera = (mode: ProctorMode) => mode === "CAMERA" || mode === "CAMERA_SCREEN";

export default function StartAttempt({ invitationId }: { invitationId: string }) {
  const router = useRouter();
  const [assignment, setAssignment] = useState<AssignmentState | null>(null);
  const [loading, setLoading] = useState(true), [busy, setBusy] = useState(false), [error, setError] = useState(""), [noticeAccepted, setNoticeAccepted] = useState(false);
  const [cameraStream, setCameraStream] = useState<MediaStream | null>(null), [displayStream, setDisplayStream] = useState<MediaStream | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null), handedOff = useRef(false);
  const mode = assignment?.proctoring.enabled ? assignment.proctoring.mode : "OFF";
  const cameraRequired = needsCamera(mode);
  const displayRequired = mode === "CAMERA_SCREEN";

  useEffect(() => {
    let active = true;
    fetch(`/api/candidate/assignments/${invitationId}/attempt`, { cache: "no-store" })
      .then(async response => { const data = await response.json(); if (!response.ok) throw Error(data.error ?? "Unable to check attempt."); if (active) setAssignment(data); })
      .catch(e => { if (active) setError(e.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; if (!handedOff.current) stopProctorPreflightStreams(); };
  }, [invitationId]);

  useEffect(() => { if (videoRef.current && cameraStream) videoRef.current.srcObject = cameraStream; }, [cameraStream]);

  async function start() {
    if (!assignment || busy) return;
    setError("");
    if (mode !== "OFF" && !noticeAccepted) { setError("Please review and accept the proctoring notice before continuing."); return; }
    if (!window.isSecureContext && cameraRequired) { setError("Camera access requires HTTPS or localhost."); return; }
    if (cameraRequired && !cameraStream?.active) {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw Error("This browser does not support camera access required for this assessment.");
        const stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 640 }, height: { ideal: 480 } }, audio: false });
        setCameraStream(stream); setProctorPreflightStreams(stream, null);
      } catch (e) { setError(e instanceof Error ? e.message : "Camera permission is required."); }
      return;
    }
    if (displayRequired && !displayStream?.active) {
      try {
        if (!navigator.mediaDevices?.getDisplayMedia) throw Error("This browser does not support required screen sharing.");
        const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
        const track = stream.getVideoTracks()[0];
        if (!track || track.getSettings().displaySurface !== "monitor") { stream.getTracks().forEach(item => item.stop()); throw Error("Select Entire Screen to continue."); }
        setDisplayStream(stream); setProctorPreflightStreams(cameraStream, stream);
      } catch (e) { setError(e instanceof Error ? e.message : "Choose the entire screen to continue."); }
      return;
    }
    if (!confirm("Start your one permitted attempt? The server timer starts immediately and continues if you close the browser.")) return;
    setBusy(true);
    try {
      const response = await fetch(`/api/candidate/assignments/${invitationId}/attempt`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ proctoringConsent: mode !== "OFF", cameraOptOut: false, cameraPreflight: cameraRequired, screenPreflight: displayRequired }),
      });
      const data = await response.json();
      if (!response.ok) throw Error(data.error ?? "Unable to start.");
      handedOff.current = true;
      router.push(`/candidate/attempts/${data.attempt.id}`);
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to connect."); setBusy(false); }
  }

  const notice = mode === "BASIC"
    ? "This assessment records browser tab and fullscreen changes, copy and paste counts, connection events, and saved code revisions for recruiter review. It does not record clipboard text or your screen. These signals are advisory."
    : mode === "CAMERA_SCREEN"
    ? "This assessment records browser activity and required camera snapshots. The exam also requires an active entire-screen share. Your browser gives this page a local screen stream; CodeBench does not upload or store screen frames or audio. Close other apps if you do not want their contents visible on your screen. Signals are advisory."
      : mode === "CAMERA"
        ? "This assessment records browser activity, required camera snapshots, and saved code revisions for recruiter review. You may optionally start an entire-screen check during the exam; CodeBench does not upload or store screen frames or audio. Signals are advisory."
        : "";

  return <section className={`${s.panel} ${s.assessmentStart}`}>
    <p className={s.stepEyebrow}>READY WHEN YOU ARE</p><h2>Your attempt</h2>
    <p>One attempt per candidate and published version. The deadline is the earlier of the duration limit or assessment closing time. Closing the browser does not pause it.</p>
    <p>MCQ choices and code save to the server. Final submission locks the saved answers.</p><p className={s.small}>{SCORING_NOTICE}</p>
    {error && <p role="alert" className={s.error}>{error}</p>}
    {loading ? <p>Checking saved attempt…</p> : assignment?.attempt ? <><p>Status: <strong>{assignment.attempt.state}</strong></p><Link className={s.startLink} href={`/candidate/attempts/${assignment.attempt.id}`}>{assignment.attempt.state === "IN_PROGRESS" ? "Resume attempt" : "View submission receipt"} <span aria-hidden="true">→</span></Link></> : assignment && <>
      {mode !== "OFF" && <fieldset className={s.panel}>
        <legend>Proctoring notice · {mode.replace("_", " + ")}</legend><p>{notice}</p>
        {cameraRequired && <><p>Camera access is mandatory for this assessment. The camera will be active while you work; the browser will show its camera indicator. You can review its preview before the timer starts.</p><label><input type="checkbox" checked={noticeAccepted} onChange={event => setNoticeAccepted(event.target.checked)}/> I understand what this assessment records and agree to continue.</label></>}
        {!cameraRequired && <label><input type="checkbox" checked={noticeAccepted} onChange={event => setNoticeAccepted(event.target.checked)}/> I understand what this assessment records and agree to continue.</label>}
      </fieldset>}
      {cameraStream && <div><video ref={videoRef} muted playsInline autoPlay style={{ width: 320, maxWidth: "100%", borderRadius: 12, background: "#111" }} aria-label="Camera preview"/><p className={s.small}>Camera check passed. No attempt timer has started.</p></div>}
      {displayStream?.active && <p role="status">Entire-screen selection checked. CodeBench does not record screen frames; only the share start and stop status is logged.</p>}
      <button className={s.button} disabled={busy || (mode !== "OFF" && !noticeAccepted)} onClick={start}>{busy ? "Starting…" : cameraRequired && !cameraStream?.active ? "Check required camera" : displayRequired && !displayStream?.active ? "Choose entire screen" : "Start assessment"}</button>
    </>}
  </section>;
}
