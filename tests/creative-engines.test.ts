import test from "node:test";
import assert from "node:assert/strict";
import {
  SCULPTURE_POINT_COUNT,
  SCULPTURE_SHAPES,
  generateShapeCloud,
  nextSculptureShape,
  projectCloudToScanlines,
} from "../lib/ui/sculpture-3d";
import {
  ARENA_CHALLENGES,
  evaluateArenaChallenge,
} from "../lib/ui/sandbox-evaluator";
import {
  RACE_WORKLOADS,
  computeRaceSnapshots,
} from "../lib/ui/benchmark-race";

test("3D sculpture generator produces fixed point counts for seamless morphing and bounded scanlines", () => {
  for (const shape of SCULPTURE_SHAPES) {
    const cloud = generateShapeCloud(shape.id);
    assert.equal(cloud.length, SCULPTURE_POINT_COUNT);
    for (const p of cloud) {
      assert.ok(Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z));
    }
  }

  const from = generateShapeCloud("monolith");
  const to = generateShapeCloud("torus");
  const slices = projectCloudToScanlines({
    fromCloud: from,
    toCloud: to,
    morphT: 0.5,
    rotX: 0.25,
    rotY: 1.1,
    width: 420,
    height: 460,
    burstProgress: 0.4,
    pointerNormX: 0.7,
    pointerNormY: 0.5,
  });

  assert.ok(slices.length > 20, "should project visible scanlines");
  for (const s of slices) {
    assert.ok(s.x >= 0 && s.x + s.width <= 420, "slice must remain inside canvas width");
    assert.ok(s.opacity > 0 && s.opacity <= 1, "opacity must stay in (0, 1]");
  }
  assert.equal(nextSculptureShape("helix"), "monolith");
});

test("sandbox evaluator passes starter/solution code, fails broken code, and blocks forbidden globals", () => {
  for (const challenge of ARENA_CHALLENGES) {
    const passRes = evaluateArenaChallenge(challenge, challenge.solutionCode);
    assert.equal(passRes.ok, true, `${challenge.id} solution must pass`);
    assert.equal(passRes.passedCount, challenge.tests.length);

    const failRes = evaluateArenaChallenge(challenge, challenge.brokenCode);
    assert.equal(failRes.ok, false, `${challenge.id} broken code must fail`);
    assert.ok(failRes.passedCount < challenge.tests.length);
  }

  const blocked = evaluateArenaChallenge(
    ARENA_CHALLENGES[0],
    "function allowBurst(){ return window.location; }",
  );
  assert.equal(blocked.ok, false);
  assert.match(blocked.compileError ?? "", /Sandbox guard/i);
});

test("multi-runtime sandbox race completes deterministically and isolates OOM faults to a single lane", () => {
  const workload = RACE_WORKLOADS[0];
  const mid = computeRaceSnapshots(workload, 600, false);
  assert.equal(mid.length, workload.lanes.length);
  assert.ok(mid.some((l) => l.status === "PASS" || l.status === "RUNNING"));

  const doneClean = computeRaceSnapshots(workload, 2200, false);
  assert.ok(doneClean.every((l) => l.status === "PASS" && l.progress === 1));

  const doneFault = computeRaceSnapshots(workload, 2200, true);
  const faulted = doneFault.filter((l) => l.status === "OOM_ISOLATED");
  const clean = doneFault.filter((l) => l.status === "PASS");
  assert.equal(faulted.length, 1, "only one container should be OOM-killed");
  assert.equal(faulted[0].id, workload.faultLaneId);
  assert.equal(clean.length, workload.lanes.length - 1, "all other sandboxes must finish unaffected");
});
