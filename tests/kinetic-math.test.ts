import test from "node:test";
import assert from "node:assert/strict";
import { computeScanlineDisplacement, scrambleTextFrame } from "../lib/ui/kinetic-math";

test("computeScanlineDisplacement stays strictly bounded and deterministic", () => {
  const input = {
    lineY: 220,
    sculptureHeight: 520,
    wavePhase: 1.7,
    pointerY: 220,
    pointerX: 0.85,
    shockwaveProgress: 0.25,
    shockwaveOriginY: 200,
    maxShift: 16,
  };

  const a = computeScanlineDisplacement(input);
  const b = computeScanlineDisplacement(input);

  assert.deepEqual(a, b);
  assert.ok(a.dx >= -16 && a.dx <= 16, `dx out of bounds: ${a.dx}`);
  assert.ok(a.extraWidth >= 0 && a.extraWidth <= 18, `extraWidth out of bounds: ${a.extraWidth}`);
  assert.ok(a.opacityBoost >= 0 && a.opacityBoost <= 0.55, `opacityBoost out of bounds: ${a.opacityBoost}`);
});

test("computeScanlineDisplacement responds to pointer proximity and handles NaN safely", () => {
  const idle = computeScanlineDisplacement({
    lineY: 260,
    sculptureHeight: 520,
    wavePhase: 0,
    pointerY: null,
    pointerX: null,
    shockwaveProgress: null,
  });

  const hovered = computeScanlineDisplacement({
    lineY: 260,
    sculptureHeight: 520,
    wavePhase: 0,
    pointerY: 260,
    pointerX: 0.9,
    shockwaveProgress: null,
  });

  assert.ok(hovered.dx > idle.dx + 4, "pointer hover should deflect nearby scanlines");
  assert.ok(hovered.extraWidth > idle.extraWidth, "pointer hover should widen nearby scanlines");

  const nanSafe = computeScanlineDisplacement({
    lineY: Number.NaN,
    sculptureHeight: 0,
    wavePhase: Number.NaN,
    pointerY: Number.NaN,
    pointerX: Number.NaN,
    shockwaveProgress: Number.NaN,
  });
  assert.ok(Number.isFinite(nanSafe.dx));
  assert.ok(Number.isFinite(nanSafe.extraWidth));
  assert.ok(Number.isFinite(nanSafe.opacityBoost));
});

test("scrambleTextFrame preserves spaces, exact length, and resolves cleanly at progress=1", () => {
  const target = "HIRE ON CODE";
  const start = scrambleTextFrame(target, 0, 3);
  const mid = scrambleTextFrame(target, 0.5, 3);
  const done = scrambleTextFrame(target, 1, 3);

  assert.equal(start.length, target.length);
  assert.equal(mid.length, target.length);
  assert.equal(done, target);
  assert.equal(start[4], " ");
  assert.equal(start[7], " ");
  assert.notEqual(start, target);
  assert.equal(mid.slice(0, 6), target.slice(0, 6));
});
