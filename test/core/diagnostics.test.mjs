import { test } from "node:test";
import assert from "node:assert/strict";
import { formatDiagnostics } from "../../src/core/Diagnostics.js";

function star(bv) { return { gaia_B: bv, gaia_V: 0 }; }

test("stage-2 report shows gains, implied white balance, R:B ratio, and quad coeffs", () => {
  const sr = {
    stage: 2,
    gains: [0.9807, 1.0, 1.0231, 2.629, -3.976, 2.337, 1.042, -0.474, 0.449],
    residual_rms: 0.0414,
    stage_rms: { 1: 0.06, 2: 0.0414 }, // real shape: sparse object keyed by stage
  };
  const stars = [0.1, 0.4, 0.8, 1.2, 1.58].map(star);
  const rpt = formatDiagnostics(stars, sr);

  assert.match(rpt, /Stage 2 \(band response\)/);
  assert.match(rpt, /k_R=0\.9807/);
  assert.match(rpt, /k_B=1\.0231/);
  // implied WB: 1/0.9807=1.0197, 1/1.0231=0.9774 ; R:B = 1.0197/0.9774 = 1.0432
  assert.match(rpt, /R=1\.0197/);
  assert.match(rpt, /B=0\.9774/);
  assert.match(rpt, /R:B = 1\.0432/);
  assert.match(rpt, /quad R    : a=2\.6290/);
  assert.match(rpt, /RMS=0\.0414/);
  assert.match(rpt, /per-stage S1=0\.0600 S2=0\.0414/);
  assert.match(rpt, /5 stars · B−V span 1\.48/);
});

test("B−V span under 1.5 is flagged as Stage-3 gated", () => {
  const sr = { stage: 2, gains: [1, 1, 1, 0, 0, 1, 0, 0, 1], residual_rms: 0.05 };
  const rpt = formatDiagnostics([star(0.1), star(1.0)], sr);
  assert.match(rpt, /<1\.5 → Stage 3 gated/);
});

test("histogram counts every calibrator exactly once (incl. the hi edge)", () => {
  const sr = { stage: 1, gains: [1.2, 1.0, 0.9], residual_rms: 0.03 };
  const bvs = [0.0, 0.25, 0.5, 0.75, 1.0, 1.0]; // includes max twice → both land in last bin
  const rpt = formatDiagnostics(bvs.map(star), sr, { bins: 4 });
  // Sum of the counts column equals the number of calibrators.
  const counts = rpt.split("\n")
    .map((l) => l.match(/\[\s*-?\d/ ) ? Number(l.trim().split(/\s+/)[1]) : null)
    .filter((v) => v != null);
  assert.equal(counts.reduce((a, b) => a + b, 0), bvs.length);
});

test("scalar stage omits the quadratic-coefficient lines", () => {
  const sr = { stage: 1, gains: [1.2, 1.0, 0.9], residual_rms: 0.03 };
  const rpt = formatDiagnostics([star(0.3)], sr);
  assert.doesNotMatch(rpt, /quad R/);
  assert.match(rpt, /Stage 1 \(scalar gains\)/);
});
