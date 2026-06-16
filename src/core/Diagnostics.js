// core/Diagnostics.js — human-readable quality report for an SSSC solve.
// Pure logic (no PixInsight calls): takes the matched calibrator list + the solved
// SystemResponse and returns a multi-line string. Node-testable; the dialog prints it.

import { clip } from "./LinAlg.js";

const STAGE_NAME = ["", "Stage 1 (scalar gains)", "Stage 2 (band response)", "Stage 3 (full R(λ))"];

// stage_rms is a sparse map keyed by stage number ({1:…,2:…,3:…}), not an array.
function perStageRms(stageRms) {
  if (!stageRms) return "";
  const parts = [];
  for (let s = 1; s <= 3; ++s) {
    if ((s in stageRms) && stageRms[s] != null) parts.push("S" + s + "=" + Number(stageRms[s]).toFixed(4));
  }
  return parts.length ? "   (per-stage " + parts.join(" ") + ")" : "";
}

// Implied scalar white balance (normalised to G=1): correction = clip(1/k, 0.25, 4).
function impliedWB(sr) {
  const g = sr.gains;
  return {
    R: clip(1.0 / Math.max(g[0], 1e-8), 0.25, 4.0),
    G: 1.0,
    B: clip(1.0 / Math.max(g[2], 1e-8), 0.25, 4.0),
  };
}

// Compact ASCII histogram of B−V across `nBins` equal-width bins.
function bvHistogram(bvs, nBins) {
  if (!bvs.length) return ["  (no calibrators)"];
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < bvs.length; ++i) { if (bvs[i] < lo) lo = bvs[i]; if (bvs[i] > hi) hi = bvs[i]; }
  const span = Math.max(hi - lo, 1e-9);
  const counts = new Array(nBins).fill(0);
  for (let i = 0; i < bvs.length; ++i) {
    let b = Math.floor(((bvs[i] - lo) / span) * nBins);
    if (b >= nBins) b = nBins - 1;     // hi edge falls in the last bin
    if (b < 0) b = 0;
    counts[b]++;
  }
  const peak = Math.max.apply(null, counts) || 1;
  const lines = [];
  for (let b = 0; b < nBins; ++b) {
    const edge0 = lo + (b / nBins) * span;
    const edge1 = lo + ((b + 1) / nBins) * span;
    const bar = "#".repeat(Math.round((counts[b] / peak) * 24));
    lines.push("  [" + edge0.toFixed(2) + "," + edge1.toFixed(2) + ")  " +
               String(counts[b]).padStart(4) + "  " + bar);
  }
  return lines;
}

/**
 * Build the diagnostics report.
 * @param {Array} stars  matched calibrators (each has gaia_B, gaia_V)
 * @param {{stage:number, gains:number[], residual_rms:number, stage_rms?:number[]}} sr
 * @param {{bins?:number}} [opts]
 * @returns {string}
 */
export function formatDiagnostics(stars, sr, opts) {
  opts = opts || {};
  const nBins = opts.bins || 8;
  const g = sr.gains;
  const wb = impliedWB(sr);
  const bvs = stars.map((s) => (s.gaia_B || 0) - (s.gaia_V || 0));
  const span = bvs.length ? (Math.max.apply(null, bvs) - Math.min.apply(null, bvs)) : 0;

  const L = [];
  L.push("──────── SSSC diagnostics ────────");
  L.push("solve     : " + (STAGE_NAME[sr.stage] || ("stage " + sr.stage)));
  L.push("gains     : k_R=" + g[0].toFixed(4) + "  k_G=" + g[1].toFixed(4) + "  k_B=" + g[2].toFixed(4));
  if (sr.stage >= 2 && g.length >= 9) {
    L.push("quad R    : a=" + g[3].toFixed(4) + " b=" + g[4].toFixed(4) + " c=" + g[5].toFixed(4));
    L.push("quad B    : a=" + g[6].toFixed(4) + " b=" + g[7].toFixed(4) + " c=" + g[8].toFixed(4));
  }
  L.push("white bal : R=" + wb.R.toFixed(4) + "  G=1.0000  B=" + wb.B.toFixed(4) +
         "   (R:B = " + (wb.R / Math.max(wb.B, 1e-8)).toFixed(4) + ")");
  L.push("vs SPCC   : compare R:B above (= k_B/k_R) to SPCC's WB_R/WB_B");
  L.push("residual  : RMS=" + sr.residual_rms.toFixed(4) + perStageRms(sr.stage_rms));
  L.push("calibrtrs : " + stars.length + " stars · B−V span " + span.toFixed(2) +
         (span < 1.5 ? "  (<1.5 → Stage 3 gated)" : ""));
  L.push("B−V distribution:");
  bvHistogram(bvs, nBins).forEach((ln) => L.push(ln));
  L.push("──────────────────────────────────");
  return L.join("\n");
}

if (typeof module !== "undefined" && module.exports) { module.exports = { formatDiagnostics }; }
