"use client";

let cameraStream: MediaStream | null = null;
let displayStream: MediaStream | null = null;

export function setProctorPreflightStreams(camera: MediaStream | null, display: MediaStream | null) {
  if (cameraStream && cameraStream !== camera) cameraStream.getTracks().forEach(track => track.stop());
  if (displayStream && displayStream !== display) displayStream.getTracks().forEach(track => track.stop());
  cameraStream = camera;
  displayStream = display;
}

export function takeCameraPreflightStream() {
  const value = cameraStream;
  cameraStream = null;
  return value;
}

export function takeDisplayPreflightStream() {
  const value = displayStream;
  displayStream = null;
  return value;
}

export function stopProctorPreflightStreams() {
  cameraStream?.getTracks().forEach(track => track.stop());
  displayStream?.getTracks().forEach(track => track.stop());
  cameraStream = null;
  displayStream = null;
}
