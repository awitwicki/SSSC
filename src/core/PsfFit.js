// core/PsfFit.js — pure numerics for fixed-kernel ("optimal") PSF photometry.
// A 2D circular Gaussian of fixed width σ is fit to a background-subtracted ROI
// by *linear* least squares for [amplitude A, background bg] (closed-form 2×2),
// and the flux is the analytic integral 2π·A·σ². Fitting the profile (not summing
// a fixed aperture) is far less noisy and — since σ is measured per channel —
// accounts for per-channel FWHM differences that a fixed aperture cannot.
//
// ROIs are row-major: sample(x,y) = samples[y*w + x]. No PixInsight here.

import { median } from "./LinAlg.js";

// Background-subtracted moment width (σ, px) of the star in an ROI centred near
// (cx,cy). Uses positive (sample−bg) as weights within radius rMax. NaN if no signal.
export function gaussianSigmaMoments(samples, w, h, cx, cy, bg, rMax) {
  const r2Max = rMax * rMax;
  let sw = 0, swr2 = 0;
  for (let y = 0; y < h; ++y) {
    for (let x = 0; x < w; ++x) {
      const dx = x - cx, dy = y - cy, r2 = dx * dx + dy * dy;
      if (r2 > r2Max) continue;
      const wgt = samples[y * w + x] - bg;
      if (wgt > 0) { sw += wgt; swr2 += wgt * r2; }
    }
  }
  if (sw <= 0) return NaN;
  // For a Gaussian, ⟨r²⟩ = 2σ²  →  σ = sqrt(⟨r²⟩/2).
  return Math.sqrt((swr2 / sw) / 2);
}

// Median sample over the whole ROI — a robust background proxy (the star occupies
// only the centre of a sufficiently large box).
export function roiBackground(samples) {
  return median(Array.prototype.slice.call(samples));
}

/**
 * Fixed-kernel PSF photometry: fit samples ≈ A·exp(-r²/2σ²) + bg (linear in A,bg)
 * within radius rMax of (cx,cy); return analytic flux = 2π·A·σ².
 * @returns {{A:number, bg:number, flux:number, peak:number, n:number, ok:boolean}}
 */
export function psfFluxFixed(samples, w, h, cx, cy, sigma, satLevel, rMax) {
  if (!(sigma > 0)) return { A: 0, bg: 0, flux: 0, peak: 0, n: 0, ok: false };
  const inv2s2 = 1 / (2 * sigma * sigma);
  const r2Max = rMax * rMax;
  let Sgg = 0, Sg = 0, S1 = 0, Sgy = 0, Sy = 0, peak = -Infinity, n = 0;
  for (let y = 0; y < h; ++y) {
    for (let x = 0; x < w; ++x) {
      const dx = x - cx, dy = y - cy, r2 = dx * dx + dy * dy;
      if (r2 > r2Max) continue;
      const val = samples[y * w + x];
      if (val > peak) peak = val;
      const g = Math.exp(-r2 * inv2s2);
      Sgg += g * g; Sg += g; S1 += 1; Sgy += g * val; Sy += val; n++;
    }
  }
  const det = Sgg * S1 - Sg * Sg;
  if (n < 6 || det === 0 || !isFinite(det)) return { A: 0, bg: 0, flux: 0, peak: peak, n: n, ok: false };
  const A = (Sgy * S1 - Sg * Sy) / det;
  const bg = (Sgg * Sy - Sg * Sgy) / det;
  const flux = 2 * Math.PI * A * sigma * sigma;
  const ok = isFinite(A) && isFinite(bg) && A > 0 && flux > 0 &&
             (satLevel == null || peak < satLevel);
  return { A: A, bg: bg, flux: flux, peak: peak, n: n, ok: ok };
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { gaussianSigmaMoments, roiBackground, psfFluxFixed };
}
