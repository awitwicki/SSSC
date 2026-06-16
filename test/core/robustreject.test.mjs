import { test } from "node:test";
import assert from "node:assert/strict";
import { robustRefineMask } from "../../src/core/SolveSystemResponse.js";

// Inliers follow exp = meas (identity quadratic); a few gross outliers do not.
function makeData(nInlier, outliers) {
  const meas_RG = [], exp_RG = [], meas_BG = [], exp_BG = [];
  for (let i = 0; i < nInlier; ++i) {
    const r = 0.5 + 0.5 * (i / nInlier);  // spread of ratios
    const b = 0.4 + 0.6 * (i / nInlier);
    meas_RG.push(r); exp_RG.push(r);       // perfect fit → ~0 residual
    meas_BG.push(b); exp_BG.push(b);
  }
  for (const o of outliers) {              // wildly off the model
    meas_RG.push(o); exp_RG.push(1.0);
    meas_BG.push(o); exp_BG.push(1.0);
  }
  return { meas_RG, exp_RG, meas_BG, exp_BG };
}

test("iterative clip removes gross outliers and keeps inliers", () => {
  const { meas_RG, exp_RG, meas_BG, exp_BG } = makeData(40, [6.0, 7.0, 0.02]);
  const keep0 = meas_RG.map(() => true);
  const keep = robustRefineMask(keep0, meas_RG, exp_RG, meas_BG, exp_BG, 3, 3.0);
  // the 3 trailing outliers must be rejected …
  const n = meas_RG.length;
  assert.equal(keep[n - 1], false);
  assert.equal(keep[n - 2], false);
  assert.equal(keep[n - 3], false);
  // … and (almost) all inliers retained
  let kept = 0;
  for (let i = 0; i < 40; ++i) if (keep[i]) kept++;
  assert.ok(kept >= 38, "expected ≥38/40 inliers kept, got " + kept);
});

test("clean data is left untouched (mask stays all-true)", () => {
  const { meas_RG, exp_RG, meas_BG, exp_BG } = makeData(30, []);
  const keep0 = meas_RG.map(() => true);
  const keep = robustRefineMask(keep0, meas_RG, exp_RG, meas_BG, exp_BG, 3, 3.0);
  assert.ok(keep.every(Boolean), "no inliers should be clipped from clean data");
});

test("bails out safely when too few stars to fit (<6)", () => {
  const { meas_RG, exp_RG, meas_BG, exp_BG } = makeData(4, []);
  const keep0 = meas_RG.map(() => true);
  const keep = robustRefineMask(keep0, meas_RG, exp_RG, meas_BG, exp_BG, 3, 3.0);
  assert.equal(keep.length, 4);
  assert.ok(keep.every(Boolean));
});
