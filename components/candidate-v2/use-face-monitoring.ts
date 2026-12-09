"use client";

import { useEffect, useState } from "react";
import type { FaceLandmarker } from "@mediapipe/tasks-vision";
import type { ProctorEventLike } from "@/lib/proctoring/core";
import {
  advanceSustainedSignal,
  hasHeadOrientationChanged,
  headOrientation,
  type HeadOrientation,
  type SustainedSignalState,
} from "@/lib/proctoring/signals";

type VideoRef = { readonly current: HTMLVideoElement | null };
type Event = ProctorEventLike & { type: string };
export type FaceAnalysisStatus = "inactive" | "loading" | "active" | "unavailable";

const SAMPLE_INTERVAL_MS = 500;
const NO_FACE_THRESHOLD_MS = 5_000;
const MULTIPLE_FACES_THRESHOLD_MS = 3_000;
const HEAD_MOVEMENT_THRESHOLD_MS = 4_000;
const MAX_SIGNAL_DURATION_MS = 86_400_000;

const emptySignal = (): SustainedSignalState => ({ since: null, active: false });

export function useFaceMonitoring({ videoRef, active, onEvent }: { videoRef: VideoRef; active: boolean; onEvent: (event: Event) => void }) {
  const [status, setStatus] = useState<FaceAnalysisStatus>("inactive");

  useEffect(() => {
    if (!active) {
      setStatus("inactive");
      return;
    }

    let disposed = false;
    let timer = 0;
    let landmarker: FaceLandmarker | null = null;
    let lastVideoTime = -1;
    let analysisFailureReported = false;
    let noFaceState = emptySignal();
    let multipleFacesState = emptySignal();
    let headMovementState = emptySignal();
    const calibration: HeadOrientation[] = [];
    let baseline: HeadOrientation | null = null;

    const schedule = () => {
      if (!disposed) timer = window.setTimeout(inspect, SAMPLE_INTERVAL_MS);
    };

    const emitTransition = (transition: ReturnType<typeof advanceSustainedSignal>, startType: string, endType: string) => {
      if (transition.started) onEvent({ type: startType });
      if (transition.ended) onEvent({ type: endType, durationMs: Math.min(transition.durationMs ?? 0, MAX_SIGNAL_DURATION_MS) });
      return transition.state;
    };

    const failAnalysis = (error: unknown) => {
      if (!analysisFailureReported) {
        analysisFailureReported = true;
        console.error("Local face/head analysis failed:", error);
        onEvent({ type: "FACE_ANALYSIS_UNAVAILABLE" });
      }
      landmarker?.close();
      landmarker = null;
      setStatus("unavailable");
    };

    const inspect = () => {
      if (disposed || !landmarker) return;
      const video = videoRef.current;
      if (!video || video.readyState < 2 || video.currentTime === lastVideoTime) {
        schedule();
        return;
      }
      try {
        lastVideoTime = video.currentTime;
        const now = performance.now();
        const result = landmarker.detectForVideo(video, now);
        const faces = result.faceLandmarks;
        const faceCount = faces.length;
        noFaceState = emitTransition(
          advanceSustainedSignal(noFaceState, faceCount === 0, now, NO_FACE_THRESHOLD_MS),
          "NO_FACE",
          "FACE_RETURNED",
        );
        multipleFacesState = emitTransition(
          advanceSustainedSignal(multipleFacesState, faceCount > 1, now, MULTIPLE_FACES_THRESHOLD_MS),
          "MULTIPLE_FACES",
          "FACE_COUNT_NORMAL",
        );

        const orientation = faceCount === 1 ? headOrientation(faces[0]) : null;
        if (orientation && !baseline) {
          calibration.push(orientation);
          if (calibration.length >= 6) {
            baseline = calibration.reduce(
              (average, sample) => ({ yaw: average.yaw + sample.yaw / calibration.length, pitch: average.pitch + sample.pitch / calibration.length }),
              { yaw: 0, pitch: 0 },
            );
          }
        }
        const changed = Boolean(orientation && baseline && hasHeadOrientationChanged(orientation, baseline));
        headMovementState = emitTransition(
          advanceSustainedSignal(headMovementState, changed, now, HEAD_MOVEMENT_THRESHOLD_MS),
          "HEAD_MOVEMENT",
          "HEAD_MOVEMENT_ENDED",
        );
        schedule();
      } catch (error) {
        failAnalysis(error);
      }
    };

    const initialize = async () => {
      setStatus("loading");
      try {
        const { FaceLandmarker, FilesetResolver } = await import("@mediapipe/tasks-vision");
        const files = await FilesetResolver.forVisionTasks("/mediapipe", true);
        const instance = await FaceLandmarker.createFromOptions(files, {
          baseOptions: { modelAssetPath: "/models/face_landmarker.task", delegate: "CPU" },
          runningMode: "VIDEO",
          numFaces: 2,
          minFaceDetectionConfidence: 0.6,
          minFacePresenceConfidence: 0.6,
          minTrackingConfidence: 0.6,
        });
        if (disposed) {
          instance.close();
          return;
        }
        landmarker = instance;
        setStatus("active");
        inspect();
      } catch (error) {
        if (!disposed) failAnalysis(error);
      }
    };

    void initialize();
    return () => {
      disposed = true;
      window.clearTimeout(timer);
      landmarker?.close();
      landmarker = null;
    };
  }, [active, onEvent, videoRef]);

  return status;
}
