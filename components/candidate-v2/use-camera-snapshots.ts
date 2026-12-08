"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { RefObject } from "react";
import type { ProctorEventLike } from "@/lib/proctoring/core";
import { takeCameraPreflightStream } from "@/components/attempts/proctor-preflight-streams";

export function useCameraSnapshots({ attemptId, active, onEvent }: { attemptId: string; active: boolean; onEvent: (event: ProctorEventLike & { type: string }) => void }) {
  const videoRef = useRef<HTMLVideoElement>(null), sequence = useRef(0), requestRef = useRef<(() => Promise<void>) | null>(null);
  const [notice, setNotice] = useState(""), [cameraOn, setCameraOn] = useState(false);
  const requestCamera = useCallback(() => requestRef.current?.() ?? Promise.resolve(), []);
  useEffect(() => {
    if (!active) return;
    let stopped = false, stream: MediaStream | null = null, timer = 0;
    const stop = () => { if (timer) window.clearTimeout(timer); stream?.getTracks().forEach(track => track.stop()); stream = null; setCameraOn(false); };
    const schedule = () => { timer = window.setTimeout(() => void snapshot(), 60_000 + Math.floor(Math.random() * 15_001)); };
    const snapshot = async () => {
      if (stopped || !stream || !videoRef.current || videoRef.current.readyState < 2) { if (!stopped && stream?.active) schedule(); return; }
      try {
        const canvas = document.createElement("canvas"); canvas.width = 320; canvas.height = 240;
        canvas.getContext("2d")?.drawImage(videoRef.current, 0, 0, 320, 240);
        const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, "image/jpeg", 0.6));
        if (blob && !stopped) {
          let seq = sequence.current;
          for (let tries = 0; !stopped && tries < 400; tries += 1) {
            const response = await fetch(`/api/candidate/attempts/${attemptId}/proctor-snapshots?sequence=${seq}`, { method: "POST", headers: { "Content-Type": "image/jpeg" }, body: blob });
            if (response.status !== 409) { sequence.current = (seq + 1) % 400; break; }
            const result = await response.json().catch(() => null);
            if (result?.error !== "Snapshot sequence already exists.") break;
            seq = (seq + 1) % 400;
          }
        }
      } catch { /* A missed snapshot never exposes image data or interrupts camera monitoring. */ }
      if (!stopped && stream?.active) schedule();
    };
    const start = async () => {
      if (stream?.active) return;
      setNotice("Camera access is required to continue. Allow camera access to proceed.");
      setCameraOn(false);
      if (!window.isSecureContext) { setNotice("Camera access requires HTTPS or localhost. The assessment is paused until camera access is available."); return; }
      if (!navigator.mediaDevices?.getUserMedia) { setNotice("This browser does not support the required camera. The assessment cannot continue here."); return; }
      try {
        stream = takeCameraPreflightStream() ?? await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
        if (stopped) { stop(); return; }
        sequence.current = Math.floor(Math.random() * 400);
        if (videoRef.current) { videoRef.current.srcObject = stream; await videoRef.current.play().catch(() => undefined); }
        stream.getVideoTracks().forEach(track => { track.onended = () => { onEvent({ type: "CAMERA_STOPPED" }); setNotice("Camera stopped. Restore camera access to continue the assessment."); setCameraOn(false); }; });
        setCameraOn(true); setNotice(""); void snapshot();
      } catch { setNotice("Camera permission is required. Allow camera access and select Try again to continue."); setCameraOn(false); }
    };
    requestRef.current = start;
    void start();
    return () => { stopped = true; requestRef.current = null; stop(); if (videoRef.current) videoRef.current.srcObject = null; };
  }, [active, attemptId, onEvent]);
  return { videoRef: videoRef as RefObject<HTMLVideoElement>, notice, cameraOn, requestCamera };
}
