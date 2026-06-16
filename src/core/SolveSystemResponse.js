import { trapz, interp, polyfit2, lstsqAffine, median, mad, clip, linspace, arange } from "./LinAlg.js";
import { WL_GRID } from "./Grid.js";

const STAGE1_MIN = 5, STAGE2_MIN = 50, STAGE3_MIN = 200;
const EPS = 1e-30;

// Per-channel passband thresholds (upstream sssc_upstream.py:788).
const PASSBAND_THRESH_PER_CH = { R: 0.30, G: 0.707, B: 0.30 };

// ── Stage 3 W-matrix construction (hat-function basis) ───────────────────────
// Faithful port of reference/sssc_upstream.py:747-819 (the Stage-3 setup only —
// NOT the coordinate descent). Returns the per-channel control points, hat-basis
// W matrix, passband mask, and normalized measurements used by the descent.
//
//   data = { enriched, T_sys_R, T_sys_G, T_sys_B }
//   returns { R: chan, G: chan, B: chan, nXp }
//     chan = { ctrl_wl, W, pb, pb_wl, T_pb, meas_n, Wsum }  (or null if channel absent)
export function buildStage3Channels(data, nCtrl) {
  const { enriched, T_sys_R, T_sys_G, T_sys_B } = data;
  const eps = EPS;

  const T_G_f64 = Array.from(T_sys_G, Number);
  const T_R_f64 = Array.from(T_sys_R, Number);
  const T_B_f64 = Array.from(T_sys_B, Number);

  // xp_indices: enriched stars whose xp_flux is present and length === WL_GRID.
  const xp_indices = [];
  for (let i = 0; i < enriched.length; ++i) {
    const f = enriched[i]["xp_flux"];
    if (f != null && f.length === WL_GRID.length) xp_indices.push(i);
  }
  const nXp = xp_indices.length;

  // Per-spectrum G-band normalisation.
  const fl_xp_norm = [];        // nXp × 8001
  const g_integrals = new Array(nXp);
  for (let s = 0; s < nXp; ++s) {
    const flux_raw = enriched[xp_indices[s]]["xp_flux"];
    const fl = new Array(WL_GRID.length);
    for (let k = 0; k < WL_GRID.length; ++k) {
      const v = Number(flux_raw[k]);
      fl[k] = v > 0 ? v : 0.0;
    }
    const flTimesG = fl.map((v, k) => v * T_G_f64[k]);
    let g_int = trapz(flTimesG, WL_GRID);
    if (g_int < eps) {
      let fmax = 0.0;
      for (let k = 0; k < fl.length; ++k) if (fl[k] > fmax) fmax = fl[k];
      g_int = fmax > 0 ? fmax : 1.0;
    }
    fl_xp_norm.push(fl.map((v) => v / g_int));
    g_integrals[s] = g_int;
  }

  // meas_n per channel: (R/G/B_meas of xp-valid stars) / g_integrals.
  const Rm_xp_n = new Array(nXp);
  const Gm_xp_n = new Array(nXp);
  const Bm_xp_n = new Array(nXp);
  for (let s = 0; s < nXp; ++s) {
    const e = enriched[xp_indices[s]];
    Rm_xp_n[s] = parseFloat(e["R_meas"]) / g_integrals[s];
    Gm_xp_n[s] = parseFloat(e["G_meas"]) / g_integrals[s];
    Bm_xp_n[s] = parseFloat(e["B_meas"]) / g_integrals[s];
  }

  const N_CTRL = Math.max(4, Math.trunc(nCtrl));

  const channels_cfg = [
    ["R", T_R_f64, Rm_xp_n],
    ["G", T_G_f64, Gm_xp_n],
    ["B", T_B_f64, Bm_xp_n],
  ];

  const result = { nXp };
  for (const [ch_name, T_c, meas_n] of channels_cfg) {
    let T_peak = 0.0;
    for (let k = 0; k < T_c.length; ++k) if (T_c[k] > T_peak) T_peak = T_c[k];
    if (T_peak < eps) { result[ch_name] = null; continue; }

    const thresh = PASSBAND_THRESH_PER_CH[ch_name] * T_peak;
    const pb = new Array(WL_GRID.length);
    const pb_wl = [];
    const T_pb = [];
    const pb_idx = []; // indices into the full grid that pass
    for (let k = 0; k < WL_GRID.length; ++k) {
      const inPb = T_c[k] >= thresh;
      pb[k] = inPb;
      if (inPb) { pb_wl.push(WL_GRID[k]); T_pb.push(T_c[k]); pb_idx.push(k); }
    }
    const nPb = pb_wl.length;

    const ctrl_wl = Array.from(linspace(pb_wl[0], pb_wl[nPb - 1], N_CTRL));

    // Each star's normalized flux restricted to the passband.
    const fl_pb_all = new Array(nXp); // nXp × nPb
    for (let i = 0; i < nXp; ++i) {
      const src = fl_xp_norm[i];
      const dst = new Array(nPb);
      for (let p = 0; p < nPb; ++p) dst[p] = src[pb_idx[p]];
      fl_pb_all[i] = dst;
    }

    const W = Array.from({ length: nXp }, () => new Array(N_CTRL).fill(0.0));
    let Wsum = 0.0;
    for (let j = 0; j < N_CTRL; ++j) {
      const hat = new Array(nPb).fill(0.0);
      if (j === 0) {
        const denom = ctrl_wl[1] - ctrl_wl[0];
        for (let p = 0; p < nPb; ++p)
          if (pb_wl[p] <= ctrl_wl[1]) hat[p] = (ctrl_wl[1] - pb_wl[p]) / denom;
      } else if (j === N_CTRL - 1) {
        const denom = ctrl_wl[N_CTRL - 1] - ctrl_wl[N_CTRL - 2];
        for (let p = 0; p < nPb; ++p)
          if (pb_wl[p] >= ctrl_wl[N_CTRL - 2]) hat[p] = (pb_wl[p] - ctrl_wl[N_CTRL - 2]) / denom;
      } else {
        const lDen = ctrl_wl[j] - ctrl_wl[j - 1];
        const rDen = ctrl_wl[j + 1] - ctrl_wl[j];
        for (let p = 0; p < nPb; ++p) {
          const w = pb_wl[p];
          if (w >= ctrl_wl[j - 1] && w <= ctrl_wl[j]) hat[p] = (w - ctrl_wl[j - 1]) / lDen;
          if (w >= ctrl_wl[j] && w <= ctrl_wl[j + 1]) hat[p] = (ctrl_wl[j + 1] - w) / rDen;
        }
      }

      for (let i = 0; i < nXp; ++i) {
        const fl_pb = fl_pb_all[i];
        const integrand = new Array(nPb);
        for (let p = 0; p < nPb; ++p) integrand[p] = fl_pb[p] * T_pb[p] * hat[p];
        const wij = trapz(integrand, pb_wl);
        W[i][j] = wij;
        Wsum += wij;
      }
    }

    result[ch_name] = { ctrl_wl, W, pb, pb_wl, T_pb, meas_n, Wsum };
  }

  return result;
}

// Robust (opt-in) refinement of the Stage-2 keep mask: iteratively refit the
// per-channel quadratic on the kept set, then re-clip ALL valid stars at
// med + kSigma·MAD of the combined fractional residual against that quadratic.
// Standard iterative sigma-clipping (stars may re-enter). Returns the final mask.
// Upstream does a single Stage-1-residual clip; this tightens it against the
// actual fitted model and removes outliers the first pass missed.
export function robustRefineMask(initialKeep, meas_RG, exp_RG, meas_BG, exp_BG, maxIters, kSigma) {
  const epsR = 1e-8;
  let keep = initialKeep.slice();
  for (let iter = 0; iter < maxIters; ++iter) {
    const mrg = [], erg = [], mbg = [], ebg = [];
    for (let i = 0; i < keep.length; ++i) if (keep[i]) { mrg.push(meas_RG[i]); erg.push(exp_RG[i]); mbg.push(meas_BG[i]); ebg.push(exp_BG[i]); }
    if (mrg.length < 6) break;
    let cR, cB;
    try { cR = polyfit2(mrg, erg); cB = polyfit2(mbg, ebg); }
    catch (e) { break; }
    if (!isFinite(cR[0]) || !isFinite(cB[0])) break;
    const resid = new Array(meas_RG.length);
    for (let i = 0; i < meas_RG.length; ++i) {
      let pR = cR[0] * meas_RG[i] * meas_RG[i] + cR[1] * meas_RG[i] + cR[2];
      let pB = cB[0] * meas_BG[i] * meas_BG[i] + cB[1] * meas_BG[i] + cB[2];
      if (pR < epsR) pR = epsR;
      if (pB < epsR) pB = epsR;
      resid[i] = Math.abs(meas_RG[i] / pR - 1.0) + Math.abs(meas_BG[i] / pB - 1.0);
    }
    const med_r = median(resid);
    const mad_r = 1.4826 * mad(resid, med_r);
    if (!(mad_r > 0)) break;
    const newKeep = resid.map((v) => v < med_r + kSigma * mad_r);
    let changed = false;
    for (let i = 0; i < newKeep.length; ++i) if (newKeep[i] !== keep[i]) { changed = true; break; }
    keep = newKeep;
    if (!changed) break;
  }
  return keep;
}

export function solveSystemResponse(enriched, wlGrid, T_sys_R, T_sys_G, T_sys_B, sessionId, opts = {}) {
  const { priorResponse = null, nCtrl = 8, statusCb = null, robust = false } = opts;
  const status = statusCb || (() => {});

  const eps = 1e-30; // guard only against literal zeros/underflow

  // ── Build per-star measurement arrays ────────────────────────────────────
  let Rm_arr = enriched.map(e => parseFloat(e["R_meas"]));
  let Gm_arr = enriched.map(e => parseFloat(e["G_meas"]));
  let Bm_arr = enriched.map(e => parseFloat(e["B_meas"]));
  let Sr_arr = enriched.map(e => parseFloat(e["S_star_R"]));
  let Sg_arr = enriched.map(e => parseFloat(e["S_star_G"]));
  let Sb_arr = enriched.map(e => parseFloat(e["S_star_B"]));

  // Compute ratio_RG, ratio_BG, meas_RG, meas_BG for validity check
  const ratio_RG_pre = Sg_arr.map((sg, i) => sg > eps ? Sr_arr[i] / sg : NaN);
  const ratio_BG_pre = Sg_arr.map((sg, i) => sg > eps ? Sb_arr[i] / sg : NaN);
  const meas_RG_pre  = Gm_arr.map((gm, i) => gm > eps ? Rm_arr[i] / gm : NaN);
  const meas_BG_pre  = Gm_arr.map((gm, i) => gm > eps ? Bm_arr[i] / gm : NaN);

  // Build valid mask
  const isFinitePos = (v) => isFinite(v) && v > 0;
  const valid = Rm_arr.map((rm, i) =>
    isFinite(rm) && isFinite(Gm_arr[i]) && isFinite(Bm_arr[i]) &&
    isFinite(Sr_arr[i]) && isFinite(Sg_arr[i]) && isFinite(Sb_arr[i]) &&
    rm > 0 && Gm_arr[i] > 0 && Bm_arr[i] > 0 &&
    Sg_arr[i] > eps &&
    isFinite(ratio_RG_pre[i]) && isFinite(ratio_BG_pre[i]) &&
    isFinite(meas_RG_pre[i]) && isFinite(meas_BG_pre[i]) &&
    ratio_RG_pre[i] > 0 && ratio_BG_pre[i] > 0 &&
    meas_RG_pre[i] > 0 && meas_BG_pre[i] > 0
  );

  // Filter all arrays and enriched list
  const filterByValid = (arr) => arr.filter((_, i) => valid[i]);
  Rm_arr = filterByValid(Rm_arr);
  Gm_arr = filterByValid(Gm_arr);
  Bm_arr = filterByValid(Bm_arr);
  Sr_arr = filterByValid(Sr_arr);
  Sg_arr = filterByValid(Sg_arr);
  Sb_arr = filterByValid(Sb_arr);
  const enriched_valid = enriched.filter((_, i) => valid[i]);
  let enriched_stage3 = enriched_valid; // Stage-3 population (narrowed by robust reject)
  const n_stars = Rm_arr.length;

  if (n_stars < STAGE1_MIN) {
    throw new Error(
      `Too few valid calibrator stars (${n_stars}). Need at least ${STAGE1_MIN}.`
    );
  }

  // ── Determine bootstrap stage ─────────────────────────────────────────────
  const bv_vals = [];
  for (const e of enriched_valid) {
    const b = e["gaia_B"];
    const v = e["gaia_V"];
    if (b != null && v != null) {
      try {
        const bv = parseFloat(b) - parseFloat(v);
        if (isFinite(bv)) bv_vals.push(bv);
      } catch (_) {}
    }
  }

  const bv_range = bv_vals.length > 0
    ? [Math.min(...bv_vals), Math.max(...bv_vals)]
    : [0.0, 0.0];
  const bv_span = bv_range[1] - bv_range[0];

  let stage;
  if (n_stars >= STAGE3_MIN && bv_span >= 1.5) {
    stage = 3;
  } else if (n_stars >= STAGE2_MIN) {
    stage = 2;
  } else {
    stage = 1;
  }

  status(
    `[SSSC] ${n_stars} calibrator stars · B-V span=${bv_span.toFixed(2)} · ` +
    `${["", "Stage 1 (scalar)", "Stage 2 (band-level)", "Stage 3 (full R(λ))"][stage]}`
  );

  // ── Stage 1: solve scalar per-channel gains k_R, k_G, k_B ───────────────
  const Rm = Rm_arr, Gm = Gm_arr, Bm = Bm_arr;
  const Sr = Sr_arr, Sg = Sg_arr, Sb = Sb_arr;

  const meas_RG = Rm.map((v, i) => v / Gm[i]);
  const meas_BG = Bm.map((v, i) => v / Gm[i]);
  const exp_RG  = Sr.map((v, i) => v / Sg[i]);
  const exp_BG  = Sb.map((v, i) => v / Sg[i]);
  const ratio_RG = median(meas_RG.map((v, i) => v / Math.max(exp_RG[i], eps)));
  const ratio_BG = median(meas_BG.map((v, i) => v / Math.max(exp_BG[i], eps)));
  let k_G = 1.0;
  let k_R = clip(ratio_RG, 0.1, 10.0);
  let k_B = clip(ratio_BG, 0.1, 10.0);
  let gains = [k_R, k_G, k_B];

  status(`[SSSC] Stage 1 gains: k_R=${k_R.toFixed(4)}  k_G=${k_G.toFixed(4)}  k_B=${k_B.toFixed(4)}`);

  // Stage 1 fallback RMS
  const pred_RG = exp_RG.map((v, i) => k_R * v);
  const pred_BG = exp_BG.map((v, i) => k_B * v);
  const resid_RG = meas_RG.map((v, i) => (v / Math.max(pred_RG[i], eps)) - 1.0);
  const resid_BG = meas_BG.map((v, i) => (v / Math.max(pred_BG[i], eps)) - 1.0);
  const rms_stage1_raw = Math.sqrt(
    resid_RG.reduce((acc, v, i) => acc + v * v + resid_BG[i] * resid_BG[i], 0) / resid_RG.length / 2.0
  );
  let residual_rms = rms_stage1_raw; // fallback; overwritten by Stage 2/3 if they run

  let response = Array(WL_GRID.length).fill(1.0);
  let poly_coeffs = null;
  let ctrl_points = null;
  let channel_response = null;
  let stage_rms = {};
  let rms_stage1 = null;

  // ── Stage 2: color-dependent gain — quadratic model per channel ──────────
  if (stage >= 2) {
    status("[SSSC] Stage 2: fitting color-dependent band response…");

    const _rms_frac = (pred, exp_v) => {
      let acc = 0.0;
      const n = pred.length;
      for (let i = 0; i < n; ++i) {
        const d = exp_v[i] > eps ? exp_v[i] : eps;
        const t = pred[i] / d - 1.0;
        acc += t * t;
      }
      return Math.sqrt(acc / n);
    };

    // Sigma clip on combined absolute residuals.
    const raw_resid = resid_RG.map((v, i) => Math.abs(v) + Math.abs(resid_BG[i]));
    const med_r = median(raw_resid);
    const mad_r = 1.4826 * mad(raw_resid, med_r);
    let keep2;
    if (mad_r > 0) {
      keep2 = raw_resid.map((v) => v < med_r + 3.0 * mad_r);
    } else {
      keep2 = raw_resid.map(() => true);
    }

    // Opt-in robust refinement: iterate the clip against the fitted quadratic and
    // carry the cleaned population into Stage 3 (upstream clips once and lets the
    // outliers back into the Stage-3 R(λ) solve).
    if (robust) {
      const before = keep2.filter(Boolean).length;
      keep2 = robustRefineMask(keep2, meas_RG, exp_RG, meas_BG, exp_BG, 3, 3.0);
      enriched_stage3 = enriched_valid.filter((_, i) => keep2[i]);
      status(`[SSSC] robust reject: ${before} → ${keep2.filter(Boolean).length} stars kept (iterative 3σ)`);
    }

    const mrg = meas_RG.filter((_, i) => keep2[i]);
    const erg = exp_RG.filter((_, i) => keep2[i]);
    const mbg = meas_BG.filter((_, i) => keep2[i]);
    const ebg = exp_BG.filter((_, i) => keep2[i]);

    // Slope-only
    let denR = 0.0, denB = 0.0, numR = 0.0, numB = 0.0;
    for (let i = 0; i < mrg.length; ++i) {
      denR += mrg[i] * mrg[i];
      numR += mrg[i] * erg[i];
    }
    for (let i = 0; i < mbg.length; ++i) {
      denB += mbg[i] * mbg[i];
      numB += mbg[i] * ebg[i];
    }
    const mR_s = denR > 0 ? numR / denR : 1.0;
    const mB_s = denB > 0 ? numB / denB : 1.0;
    const rms_s = _rms_frac(mrg.map((v) => mR_s * v), erg) +
                  _rms_frac(mbg.map((v) => mB_s * v), ebg);

    // Stage 1 RMS using the SAME metric, population, and _rms_frac as Stage 2.
    const _r1_R = _rms_frac(mrg.map((v) => k_R * v), erg);
    const _r1_B = _rms_frac(mbg.map((v) => k_B * v), ebg);
    rms_stage1 = Math.sqrt((_r1_R * _r1_R + _r1_B * _r1_B) / 2.0);
    stage_rms[1] = rms_stage1;
    status(`[SSSC] Stage 1 RMS=${rms_stage1.toFixed(4)}  (scalar k_R=${k_R.toFixed(4)} k_B=${k_B.toFixed(4)})`);

    // Affine
    const [mR_a, bR_a] = lstsqAffine(mrg, erg);
    const [mB_a, bB_a] = lstsqAffine(mbg, ebg);
    const rms_a = _rms_frac(mrg.map((v) => mR_a * v + bR_a), erg) +
                  _rms_frac(mbg.map((v) => mB_a * v + bB_a), ebg);

    // Quadratic — fit on clipped population, then validate before accepting.
    let aR_q, bR_q, cR_q, aB_q, bB_q, cB_q, rms_q;
    if (mrg.length >= 6) {
      try {
        [aR_q, bR_q, cR_q] = polyfit2(mrg, erg);
        [aB_q, bB_q, cB_q] = polyfit2(mbg, ebg);
        const pred_q_R = mrg.map((v) => aR_q * v * v + bR_q * v + cR_q);
        const pred_q_B = mbg.map((v) => aB_q * v * v + bB_q * v + cB_q);
        const pred_q_R_full = meas_RG.map((v) => aR_q * v * v + bR_q * v + cR_q);
        const pred_q_B_full = meas_BG.map((v) => aB_q * v * v + bB_q * v + cB_q);
        const quad_ok = (
          pred_q_R.every((v) => v > 0) && pred_q_B.every((v) => v > 0) &&
          pred_q_R_full.every((v) => v > 0) && pred_q_B_full.every((v) => v > 0) &&
          isFinite(aR_q) && isFinite(aB_q) &&
          (Math.abs(aR_q) < 1e6 && Math.abs(aB_q) < 1e6)
        );
        if (quad_ok) {
          rms_q = _rms_frac(pred_q_R, erg) + _rms_frac(pred_q_B, ebg);
          if (!isFinite(rms_q)) rms_q = Infinity;
        } else {
          rms_q = Infinity;
        }
      } catch (_) {
        aR_q = bR_q = aB_q = bB_q = 0.0;
        cR_q = cB_q = 1.0;
        rms_q = Infinity;
      }
    } else {
      aR_q = bR_q = aB_q = bB_q = 0.0;
      cR_q = cB_q = 1.0;
      rms_q = Infinity;
    }

    // Model selection — argmin([rms_s, rms_a, rms_q]).
    const cand = [rms_s, rms_a, rms_q];
    let idx2 = 0;
    for (let i = 1; i < 3; ++i) if (cand[i] < cand[idx2]) idx2 = i;

    let coeff_R2, coeff_B2, model2;
    if (idx2 === 0) {
      coeff_R2 = [0.0, mR_s, 0.0];
      coeff_B2 = [0.0, mB_s, 0.0];
      model2 = "slope-only";
    } else if (idx2 === 1) {
      coeff_R2 = [0.0, mR_a, bR_a];
      coeff_B2 = [0.0, mB_a, bB_a];
      model2 = "affine";
    } else {
      coeff_R2 = [aR_q, bR_q, cR_q];
      coeff_B2 = [aB_q, bB_q, cB_q];
      model2 = "quadratic";
    }

    const _poly2 = (c, x) => c[0] * x * x + c[1] * x + c[2];

    // Final residual RMS on the full population.
    const pred2_RG = meas_RG.map((v) => _poly2(coeff_R2, v));
    const pred2_BG = meas_BG.map((v) => _poly2(coeff_B2, v));
    let sumsq = 0.0;
    const nfull = meas_RG.length;
    for (let i = 0; i < nfull; ++i) {
      const pR = pred2_RG[i] > eps ? pred2_RG[i] : eps;
      const pB = pred2_BG[i] > eps ? pred2_BG[i] : eps;
      const rR = meas_RG[i] / pR - 1.0;
      const rB = meas_BG[i] / pB - 1.0;
      sumsq += rR * rR + rB * rB;
    }
    const residual_rms_raw = Math.sqrt(sumsq / nfull / 2.0);

    // Guard: degenerate quadratic → fall back to Stage 1 RMS.
    if (!isFinite(residual_rms_raw) || residual_rms_raw > 1e6) {
      residual_rms = rms_stage1;
      model2 = model2 + " [degenerate→S1 fallback]";
    } else {
      residual_rms = residual_rms_raw;
    }

    gains = [
      k_R, k_G, k_B,
      coeff_R2[0], coeff_R2[1], coeff_R2[2],
      coeff_B2[0], coeff_B2[1], coeff_B2[2],
    ];

    stage_rms[2] = residual_rms;

    status(
      `[SSSC] Stage 2 model=${model2}  RMS=${residual_rms.toFixed(4)}  ` +
      `(${keep2.filter(Boolean).length} stars after sigma clip)`
    );
  }

  // ── Stage 3: full R(λ) via coordinate descent ─────────────────────────────
  // The W-matrix (hat-function basis) is built here; the coordinate descent
  // that fills ctrl_points / channel_response is a later task.
  let stage3 = null;
  if (stage >= 3) {
    const have_flux = (e) => {
      const f = e["xp_flux"];
      return f != null && f.length === WL_GRID.length;
    };
    const nXp = enriched_stage3.reduce((acc, e) => acc + (have_flux(e) ? 1 : 0), 0);

    if (nXp < STAGE3_MIN) {
      status(
        `[SSSC] Stage 3: only ${nXp} XP stars — need ${STAGE3_MIN}, keeping Stage 2`
      );
      stage = 2;
    } else {
      stage3 = buildStage3Channels(
        { enriched: enriched_stage3, T_sys_R, T_sys_G, T_sys_B },
        nCtrl
      );

      const N_CTRL = Math.max(4, Math.trunc(nCtrl));
      const s3_gains = { R: k_R, G: 1.0, B: k_B };

      // Active channels present after the W-matrix build.
      const active = [["R", stage3.R], ["G", stage3.G], ["B", stage3.B]]
        .filter(([, cd]) => cd != null);
      const nActive = active.length;

      // Transmission arrays (Numbers) for the stitch.
      const T_R_f64 = Array.from(T_sys_R, Number);
      const T_G_f64 = Array.from(T_sys_G, Number);
      const T_B_f64 = Array.from(T_sys_B, Number);

      // ── x0: flat per-channel scale (upstream 842-856) ─────────────────────
      let x0 = new Float64Array(nActive * N_CTRL);
      for (let ci = 0; ci < nActive; ++ci) {
        const [ch_name, cd] = active[ci];
        const W = cd.W;
        const k_c = s3_gains[ch_name];
        // Row sums of W.
        const W_flat = new Array(W.length);
        for (let i = 0; i < W.length; ++i) {
          let s = 0.0;
          const row = W[i];
          for (let j = 0; j < N_CTRL; ++j) s += row[j];
          W_flat[i] = s;
        }
        const W_pos = W_flat.filter((v) => v > eps);
        const W_med = W_pos.length ? median(W_pos) : 0.0;
        let scale;
        if (W_med > eps && k_c > eps) {
          scale = median(cd.meas_n) / (k_c * W_med);
          scale = Math.max(scale, eps);
        } else {
          scale = 1.0;
        }
        x0.fill(scale, ci * N_CTRL, (ci + 1) * N_CTRL);
      }

      // ── Prior-session seeding (upstream 858-957) ──────────────────────────
      // Seed x0 from a compatible prior ctrl_points if available, then apply
      // a 5× sanity gate before accepting the seed.

      // _quick_loss: same form as _rms_loss but inlined here for clarity
      // and called before _rms_loss is defined (upstream 910-917).
      const _quick_loss = (xTest) => {
        let total = 0.0;
        for (let ci2 = 0; ci2 < nActive; ++ci2) {
          const [ch2, cd2] = active[ci2];
          const W2 = cd2.W, meas_n2 = cd2.meas_n, k_c2 = s3_gains[ch2];
          const base2 = ci2 * N_CTRL;
          for (let i = 0; i < W2.length; ++i) {
            const row2 = W2[i];
            let I = 0.0;
            for (let j = 0; j < N_CTRL; ++j) {
              const rj = xTest[base2 + j] > 0 ? xTest[base2 + j] : 0.0;
              I += row2[j] * rj;
            }
            const I_safe = I > eps ? I : eps;
            const resid = meas_n2[i] / (k_c2 * I_safe) - 1.0;
            total += resid * resid;
          }
        }
        return total;
      };

      // Read prior_n_ctrl (upstream 874-879).
      let prior_n_ctrl = null;
      if (priorResponse != null && priorResponse.ctrl_points != null) {
        const firstCp = Object.values(priorResponse.ctrl_points)[0];
        if (firstCp) {
          prior_n_ctrl = firstCp.n_ctrl != null
            ? Math.trunc(firstCp.n_ctrl)
            : firstCp.wl.length;
        }
      }

      // can_seed conditions (upstream 881-887).
      const can_seed = (
        priorResponse != null &&
        priorResponse.stage >= 3 &&
        priorResponse.residual_rms < 2.0 &&
        priorResponse.ctrl_points != null &&
        prior_n_ctrl === N_CTRL
      );

      let seededFromPrior = false;
      if (can_seed) {
        // Build candidate seeded x0 (upstream 889-905).
        const x0_seeded = x0.slice();
        for (let ci = 0; ci < nActive; ++ci) {
          const [ch_name, cd] = active[ci];
          const prior_cp = priorResponse.ctrl_points[ch_name];
          if (prior_cp == null) continue;
          const prior_wl = prior_cp.wl;
          const prior_vals = prior_cp.vals;
          if (prior_wl.length < 2 || prior_vals.length < 2) continue;
          for (let k = 0; k < N_CTRL; ++k) {
            const seeded = interp(cd.ctrl_wl[k], prior_wl, prior_vals);
            x0_seeded[ci * N_CTRL + k] = Math.max(seeded, eps);
          }
        }

        // Sanity gate: accept only if seeded loss <= 5× flat loss (upstream 922-924).
        const loss_flat = _quick_loss(x0);
        const loss_seeded = _quick_loss(x0_seeded);
        if (loss_seeded <= 5.0 * loss_flat) {
          x0 = x0_seeded;
          seededFromPrior = true;
          status(
            `[SSSC] Stage 3: seeding from prior ctrl_points ` +
            `(RMS=${priorResponse.residual_rms.toFixed(4)}, N_CTRL=${N_CTRL})`
          );
        } else {
          status(
            `[SSSC] Stage 3: prior seed rejected — ` +
            `seeded loss (${loss_seeded.toFixed(1)}) > 5x flat loss (${loss_flat.toFixed(1)}), ` +
            `starting from Stage 2 operating point`
          );
        }
      }

      // ── Loss closures (upstream 959-981) ──────────────────────────────────
      const _rms_loss = (x) => {
        let total = 0.0;
        for (let ci = 0; ci < nActive; ++ci) {
          const [ch_name, cd] = active[ci];
          const W = cd.W, meas_n = cd.meas_n, k_c = s3_gains[ch_name];
          const base = ci * N_CTRL;
          for (let i = 0; i < W.length; ++i) {
            const row = W[i];
            let I = 0.0;
            for (let j = 0; j < N_CTRL; ++j) {
              const rj = x[base + j] > 0 ? x[base + j] : 0.0;
              I += row[j] * rj;
            }
            const I_safe = I > eps ? I : eps;
            const resid = meas_n[i] / (k_c * I_safe) - 1.0;
            total += resid * resid;
          }
        }
        return total;
      };

      // 1D loss: only this channel, only this control point varies.
      const _rms_loss_1d = (cd, ch_name, j, I_rest, r_j) => {
        if (r_j < 0) r_j = 0.0;
        const W = cd.W, meas_n = cd.meas_n, k_c = s3_gains[ch_name];
        let total = 0.0;
        for (let i = 0; i < W.length; ++i) {
          let I = r_j * W[i][j] + I_rest[i];
          const I_safe = I > eps ? I : eps;
          const resid = meas_n[i] / (k_c * I_safe) - 1.0;
          total += resid * resid;
        }
        return total;
      };

      // ── Coordinate descent (upstream 1000-1062) ───────────────────────────
      const STEPS_UP = [1.1, 1.2];
      const STEPS_DOWN = [0.9, 0.8];

      const x_cur = x0.slice();
      let loss_prev = _rms_loss(x_cur);
      let sweepsRun = 0;

      for (let sweep = 0; sweep < 60; ++sweep) {
        sweepsRun = sweep + 1;
        let any_improved = false;
        for (let ci = 0; ci < nActive; ++ci) {
          const [ch_name, cd] = active[ci];
          const W = cd.W;
          const base = ci * N_CTRL;
          const r_vals = new Array(N_CTRL);
          for (let k = 0; k < N_CTRL; ++k)
            r_vals[k] = x_cur[base + k] > 0 ? x_cur[base + k] : 0.0;

          for (let j = 0; j < N_CTRL; ++j) {
            const r_j = r_vals[j];
            // I_rest[i] = (W @ r_vals)[i] - r_j * W[i][j]
            const I_rest = new Float64Array(W.length);
            for (let i = 0; i < W.length; ++i) {
              const row = W[i];
              let dot = 0.0;
              for (let k = 0; k < N_CTRL; ++k) dot += row[k] * r_vals[k];
              I_rest[i] = dot - r_j * row[j];
            }
            const cur_loss = _rms_loss_1d(cd, ch_name, j, I_rest, r_j);
            let best_r = r_j;
            let best_loss = cur_loss;

            // Try UP first.
            for (const s of STEPS_UP) {
              const l = _rms_loss_1d(cd, ch_name, j, I_rest, r_j * s);
              if (l < best_loss) { best_loss = l; best_r = r_j * s; }
            }

            // Only try DOWN if UP didn't improve.
            if (best_r === r_j) {
              for (const s of STEPS_DOWN) {
                const l = _rms_loss_1d(cd, ch_name, j, I_rest, r_j * s);
                if (l < best_loss) { best_loss = l; best_r = r_j * s; }
              }
            }

            if (best_r !== r_j) {
              r_vals[j] = best_r;
              any_improved = true;
            }
          }
          for (let k = 0; k < N_CTRL; ++k) x_cur[base + k] = r_vals[k];
        }

        const loss_new = _rms_loss(x_cur);
        const delta = loss_prev - loss_new;
        if (!any_improved || delta < 1e-4) break;
        loss_prev = loss_new;
      }
      const x_opt = x_cur;

      // ── Reconstruct per-channel R(λ) on full grid (upstream 1066-1117) ─────
      const R_channels = {};
      for (let ci = 0; ci < nActive; ++ci) {
        const [ch_name, cd] = active[ci];
        const base = ci * N_CTRL;
        const r_vals = new Array(N_CTRL);
        for (let k = 0; k < N_CTRL; ++k)
          r_vals[k] = x_opt[base + k] > 0 ? x_opt[base + k] : 0.0;
        const R_full = new Float64Array(WL_GRID.length);
        const pb = cd.pb;
        let p = 0;
        for (let gi = 0; gi < WL_GRID.length; ++gi) {
          if (pb[gi]) {
            R_full[gi] = interp(cd.pb_wl[p], cd.ctrl_wl, r_vals);
            ++p;
          }
        }
        R_channels[ch_name] = R_full;
      }

      // Stitch into single R(λ) weighted by filter transmission.
      const onesGrid = () => { const a = new Float64Array(WL_GRID.length); a.fill(1.0); return a; };
      const R_R = R_channels.R || onesGrid();
      const R_G = R_channels.G || onesGrid();
      const R_B = R_channels.B || onesGrid();
      const response_iter = new Array(WL_GRID.length);
      let r_max = 0.0;
      for (let i = 0; i < WL_GRID.length; ++i) {
        const T_sum = T_R_f64[i] + T_G_f64[i] + T_B_f64[i];
        const T_safe = T_sum > eps ? T_sum : eps;
        let v = (R_R[i] * T_R_f64[i] + R_G[i] * T_G_f64[i] + R_B[i] * T_B_f64[i]) / T_safe;
        if (v < 0) v = 0.0;
        response_iter[i] = v;
        if (v > r_max) r_max = v;
      }
      if (r_max > eps) {
        for (let i = 0; i < response_iter.length; ++i) response_iter[i] /= r_max;
      }

      // ctrl_points (upstream 1093-1102).
      ctrl_points = {};
      for (let ci = 0; ci < nActive; ++ci) {
        const [ch_name, cd] = active[ci];
        const base = ci * N_CTRL;
        const vals = new Array(N_CTRL);
        for (let k = 0; k < N_CTRL; ++k)
          vals[k] = x_opt[base + k] > 0 ? x_opt[base + k] : 0.0;
        ctrl_points[ch_name] = {
          wl: Array.from(cd.ctrl_wl),
          vals,
          n_ctrl: N_CTRL,
        };
      }

      // channel_response — normalized together by the single global max.
      const ch_response_norm = {};
      let global_ch_max = -Infinity;
      for (const ch_name of Object.keys(R_channels)) {
        const R_full = R_channels[ch_name];
        let m = 0.0;
        for (let i = 0; i < R_full.length; ++i) if (R_full[i] > m) m = R_full[i];
        if (m > eps && m > global_ch_max) global_ch_max = m;
      }
      if (!(global_ch_max > eps)) global_ch_max = 1.0;
      for (const ch_name of Object.keys(R_channels)) {
        const R_full = R_channels[ch_name];
        const out = new Array(R_full.length);
        for (let i = 0; i < R_full.length; ++i) out[i] = R_full[i] / global_ch_max;
        ch_response_norm[ch_name] = out;
      }

      // ── Final RMS (upstream 1119-1128) ────────────────────────────────────
      const rms_terms = [];
      for (let ci = 0; ci < nActive; ++ci) {
        const [ch_name, cd] = active[ci];
        const W = cd.W, meas_n = cd.meas_n, k_use = s3_gains[ch_name];
        const base = ci * N_CTRL;
        const r_vals = new Array(N_CTRL);
        for (let k = 0; k < N_CTRL; ++k)
          r_vals[k] = x_opt[base + k] > 0 ? x_opt[base + k] : 0.0;
        let sumsq = 0.0;
        for (let i = 0; i < W.length; ++i) {
          const row = W[i];
          let I = 0.0;
          for (let j = 0; j < N_CTRL; ++j) I += row[j] * r_vals[j];
          const I_safe = I > eps ? I : eps;
          const resid = meas_n[i] / (k_use * I_safe) - 1.0;
          sumsq += resid * resid;
        }
        rms_terms.push(sumsq / W.length);
      }
      let rms_mean = 0.0;
      for (const t of rms_terms) rms_mean += t;
      rms_mean /= rms_terms.length;
      residual_rms = Math.sqrt(rms_mean);

      // gains stays the 9-element Stage-2 array (upstream 1089).
      response = response_iter;
      poly_coeffs = null;
      stage_rms[3] = residual_rms;
      channel_response = ch_response_norm;

      status(
        `[SSSC] Stage 3 complete — k_R=${k_R.toFixed(4)} k_G=1.0000 ` +
        `k_B=${k_B.toFixed(4)} RMS=${residual_rms.toFixed(4)} (${sweepsRun} sweeps)`
      );
    }
  }

  // If Stage 2 never ran (< STAGE2_MIN stars), fill stage_rms[1] with raw fallback
  if (!(1 in stage_rms)) {
    stage_rms[1] = rms_stage1_raw;
  }

  return {
    wl_ang: Array.from(WL_GRID),
    response,                 // Stage 1: Array(8001).fill(1.0)
    stage,                    // 1
    n_stars,
    bv_range,                 // [min, max]
    session_id: sessionId,
    gains,                    // [k_R, k_G, k_B]
    residual_rms,
    poly_coeffs,
    ctrl_points,
    stage_rms,                // { "1": rms_stage1_raw }
    channel_response,
  };
}

if (typeof module !== "undefined" && module.exports) { module.exports = { solveSystemResponse, buildStage3Channels, robustRefineMask }; }
