import { test } from "node:test";
import assert from "node:assert/strict";
import { gaussianSigmaMoments, psfFluxFixed, roiBackground } from "../../src/core/PsfFit.js";

// Render a circular Gaussian + constant background into a w×h ROI (row-major).
function renderGaussian(w, h, cx, cy, A, sigma, bg) {
  const a = new Array(w * h);
  const inv2s2 = 1 / (2 * sigma * sigma);
  for (let y = 0; y < h; ++y)
    for (let x = 0; x < w; ++x) {
      const dx = x - cx, dy = y - cy;
      a[y * w + x] = bg + A * Math.exp(-(dx * dx + dy * dy) * inv2s2);
    }
  return a;
}

test("recovers the analytic flux of a known Gaussian (2π·A·σ²)", () => {
  const w = 21, h = 21, cx = 10, cy = 10, A = 0.5, sigma = 2.0, bg = 0.01;
  const a = renderGaussian(w, h, cx, cy, A, sigma, bg);
  const res = psfFluxFixed(a, w, h, cx, cy, sigma, 0.98, 8);
  assert.ok(res.ok);
  const truth = 2 * Math.PI * A * sigma * sigma;
  assert.ok(Math.abs(res.flux - truth) / truth < 1e-3, "flux " + res.flux + " vs " + truth);
  assert.ok(Math.abs(res.bg - bg) < 1e-3, "bg " + res.bg);
});

test("moment width recovers the true sigma", () => {
  const w = 25, h = 25, cx = 12, cy = 12, sigma = 2.5;
  const a = renderGaussian(w, h, cx, cy, 1.0, sigma, 0.02);
  const s = gaussianSigmaMoments(a, w, h, cx, cy, 0.02, 10);
  assert.ok(Math.abs(s - sigma) / sigma < 0.05, "sigma " + s + " vs " + sigma);
});

test("two channels with different FWHM give flux ∝ A·σ² (aperture would miss this)", () => {
  // Same amplitude, different widths → different true flux; PSF flux must track σ².
  const w = 31, h = 31, cx = 15, cy = 15, A = 0.4;
  const narrow = renderGaussian(w, h, cx, cy, A, 1.8, 0.0);
  const wide = renderGaussian(w, h, cx, cy, A, 2.6, 0.0);
  const fN = psfFluxFixed(narrow, w, h, cx, cy, 1.8, null, 12).flux;
  const fW = psfFluxFixed(wide, w, h, cx, cy, 2.6, null, 12).flux;
  const ratio = fW / fN, truth = (2.6 * 2.6) / (1.8 * 1.8);
  assert.ok(Math.abs(ratio - truth) / truth < 1e-3, "ratio " + ratio + " vs " + truth);
});

test("flags saturation (peak ≥ satLevel) as not-ok", () => {
  const w = 15, h = 15;
  const a = renderGaussian(w, h, 7, 7, 1.5, 1.5, 0.0); // peak ~1.5 > sat
  const res = psfFluxFixed(a, w, h, 7, 7, 1.5, 0.98, 6);
  assert.equal(res.ok, false);
});

test("flat field → amplitude ≈ 0, background ≈ level (no real flux)", () => {
  const w = 15, h = 15, a = new Array(w * h).fill(0.05);
  const res = psfFluxFixed(a, w, h, 7, 7, 1.8, 0.98, 6);
  assert.ok(Math.abs(res.A) < 1e-6, "A " + res.A);          // no peak → ~0 amplitude
  assert.ok(Math.abs(res.flux) < 1e-6, "flux " + res.flux); // → negligible flux
  assert.ok(Math.abs(res.bg - 0.05) < 1e-6, "bg " + res.bg);
  assert.ok(Math.abs(roiBackground(a) - 0.05) < 1e-9);
});
