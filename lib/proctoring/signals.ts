export type SustainedSignalState = { since: number | null; active: boolean };
export type SustainedSignalTransition = { state: SustainedSignalState; started: boolean; ended: boolean; durationMs?: number };
export type HeadOrientation = { yaw: number; pitch: number };
export type FaceLandmarkPoint = { x: number; y: number };

export function advanceSustainedSignal(state: SustainedSignalState, condition: boolean, now: number, thresholdMs: number): SustainedSignalTransition {
  if (condition) {
    const since = state.since ?? now;
    const started = !state.active && now - since >= thresholdMs;
    return { state: { since, active: state.active || started }, started, ended: false };
  }
  if (state.since === null) return { state, started: false, ended: false };
  return {
    state: { since: null, active: false },
    started: false,
    ended: state.active,
    ...(state.active ? { durationMs: Math.max(0, Math.round(now - state.since)) } : {}),
  };
}

export function headOrientation(landmarks: FaceLandmarkPoint[]): HeadOrientation | null {
  const leftEye = landmarks[33], rightEye = landmarks[263], nose = landmarks[1], upperLip = landmarks[13], lowerLip = landmarks[14];
  if (!leftEye || !rightEye || !nose || !upperLip || !lowerLip) return null;
  const eyeCenterX = (leftEye.x + rightEye.x) / 2;
  const eyeCenterY = (leftEye.y + rightEye.y) / 2;
  const eyeWidth = Math.hypot(rightEye.x - leftEye.x, rightEye.y - leftEye.y);
  const mouthCenterY = (upperLip.y + lowerLip.y) / 2;
  const eyeToMouth = mouthCenterY - eyeCenterY;
  if (!Number.isFinite(eyeWidth) || !Number.isFinite(eyeToMouth) || eyeWidth < 0.001 || eyeToMouth < 0.001) return null;
  return { yaw: (nose.x - eyeCenterX) / eyeWidth, pitch: (nose.y - eyeCenterY) / eyeToMouth };
}

export function hasHeadOrientationChanged(current: HeadOrientation, baseline: HeadOrientation) {
  return Math.abs(current.yaw - baseline.yaw) >= 0.2 || Math.abs(current.pitch - baseline.pitch) >= 0.25;
}
