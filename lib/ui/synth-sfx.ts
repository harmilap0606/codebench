"use client";

export type SynthSound = "tick" | "morph" | "run" | "pass" | "fail" | "open";

const STORAGE_KEY = "codebench-sfx-enabled";

let audioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!audioCtx) {
    audioCtx = new Ctor();
  }
  if (audioCtx.state === "suspended") {
    void audioCtx.resume();
  }
  return audioCtx;
}

export function getSfxEnabled(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

export function setSfxEnabled(enabled: boolean): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, enabled ? "1" : "0");
  } catch {
    // ignore storage errors
  }
  window.dispatchEvent(new Event("codebench-sfx-change"));
}

function playTone(
  ctx: AudioContext,
  freq: number,
  duration: number,
  type: OscillatorType,
  gainPeak: number,
  offsetSec = 0,
  endFreq?: number,
) {
  const now = ctx.currentTime + offsetSec;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  if (endFreq) {
    osc.frequency.exponentialRampToValueAtTime(endFreq, now + duration);
  }

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(gainPeak, now + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + duration + 0.01);
}

/**
 * Subtle, Braun / Teenage-Engineering inspired Web Audio tactile synthesizer.
 * Muted by default until the user explicitly toggles SFX ON.
 */
export function playSynth(sound: SynthSound, force = false): void {
  if (!force && !getSfxEnabled()) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    if (sound === "tick") {
      playTone(ctx, 880, 0.032, "square", 0.025, 0, 620);
    } else if (sound === "open") {
      playTone(ctx, 420, 0.05, "triangle", 0.04, 0, 680);
    } else if (sound === "morph") {
      playTone(ctx, 260, 0.11, "sawtooth", 0.028, 0, 520);
      playTone(ctx, 520, 0.08, "triangle", 0.024, 0.06, 780);
    } else if (sound === "run") {
      playTone(ctx, 520, 0.045, "square", 0.022, 0);
      playTone(ctx, 660, 0.045, "square", 0.022, 0.055);
    } else if (sound === "pass") {
      playTone(ctx, 523.25, 0.075, "triangle", 0.042, 0);
      playTone(ctx, 659.25, 0.075, "triangle", 0.042, 0.075);
      playTone(ctx, 783.99, 0.14, "triangle", 0.046, 0.15);
    } else if (sound === "fail") {
      playTone(ctx, 210, 0.11, "sawtooth", 0.036, 0, 145);
      playTone(ctx, 155, 0.14, "sawtooth", 0.032, 0.09, 110);
    }
  } catch {
    // Ignore audio context autoplay errors
  }
}
