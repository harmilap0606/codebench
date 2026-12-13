import test from "node:test";
import assert from "node:assert/strict";
import { buildCodebenchScanlineArt } from "../lib/ui/scanline-art";

test("buildCodebenchScanlineArt produces deterministic bounded monochrome primitives", () => {
  const first = buildCodebenchScanlineArt(420, 520, 6);
  const second = buildCodebenchScanlineArt(420, 520, 6);

  assert.deepEqual(first, second);
  assert.equal(first.width, 420);
  assert.equal(first.height, 520);
  assert.ok(first.lines.length > 40, "expected rich horizontal scanline density");
  assert.ok(first.blocks.length > 20, "expected quantized monochrome shading blocks");

  for (const seg of first.lines) {
    assert.ok(seg.width > 0 && seg.height > 0, `segment ${seg.id} must have positive size`);
    assert.ok(seg.opacity > 0 && seg.opacity <= 1, `segment ${seg.id} opacity must be in (0, 1]`);
    assert.ok(seg.x >= 0 && seg.x < first.width, `segment ${seg.id} x must stay inside canvas`);
    assert.ok(seg.y >= 0 && seg.y < first.height, `segment ${seg.id} y must stay inside canvas`);
  }

  for (const blk of first.blocks) {
    assert.ok(blk.size > 0, `block ${blk.id} must have positive size`);
    assert.ok(blk.opacity > 0 && blk.opacity <= 1, `block ${blk.id} opacity must be in (0, 1]`);
  }
});

test("buildCodebenchScanlineArt clamps undersized inputs safely", () => {
  const tiny = buildCodebenchScanlineArt(10, 10, 1);
  assert.equal(tiny.width, 120);
  assert.equal(tiny.height, 120);
  assert.ok(tiny.lines.length > 0);
  assert.ok(tiny.blocks.length > 0);
});
