import { test } from "node:test";
import assert from "node:assert/strict";
import { apertureSum } from "../../src/core/Aperture.js";

// Build a 21x21 ROI: flat background 0.1, plus a 3x3 "star" of +0.3 each at center
// (10,10). Star pixels = 0.4, safely below the 0.98 saturation level.
function makeROI() {
  const w = 21, h = 21, s = new Array(w * h).fill(0.1);
  for (let dy = -1; dy <= 1; ++dy)
    for (let dx = -1; dx <= 1; ++dx)
      s[(10 + dy) * w + (10 + dx)] = 0.4; // 0.1 bkg + 0.3 signal
  return { s, w, h };
}

test("apertureSum recovers background-subtracted flux", () => {
  const { s, w, h } = makeROI();
  const r = apertureSum(s, w, h, 10, 10, 5, 8, 10, 0.98);
  assert.ok(r.ok, "should be ok");
  assert.ok(Math.abs(r.bkg - 0.1) < 1e-9, `bkg ${r.bkg}`);
  // 9 star pixels carry +0.3 each above background → flux ≈ 2.7
  assert.ok(Math.abs(r.flux - 2.7) < 1e-9, `flux ${r.flux}`);
});

test("apertureSum flags saturation", () => {
  const { s, w, h } = makeROI();
  s[10 * 21 + 10] = 0.999; // central pixel above satLevel
  const r = apertureSum(s, w, h, 10, 10, 5, 8, 10, 0.98);
  assert.ok(r.saturated, "should detect saturation");
  assert.ok(!r.ok, "saturated → not ok");
});

test("apertureSum not-ok when annulus too small", () => {
  const { s, w, h } = makeROI();
  // tiny annulus radii → fewer than 8 annulus pixels
  const r = apertureSum(s, w, h, 10, 10, 1, 1.2, 1.4, 0.98);
  assert.ok(!r.ok, "insufficient annulus → not ok");
});
