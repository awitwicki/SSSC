// engine/SSSCEngine.js — orchestration (SASpro fetch_stars + run_sssc).
// PixInsight ops arrive via an injected `pi` adapter object, so this file is
// Node-testable with fakes; the numeric work is the (tested) Plan-1 core.
//
// pi = {
//   hasSolution(win) -> bool,
//   fieldCone(win) -> { centerRA, centerDec, radiusDeg },
//   detectStars(win, opts) -> [{ x, y, flux, bkg, size }],
//   measureRGB(win, stars, opts) -> [{ x, y, R_meas, G_meas, B_meas, ok }],
//   pixelsToSky(win, xs, ys) -> [{ ra, dec }],
//   queryGaiaField(opts) -> { sources:[{ra,dec,magG,magBP,magRP,flags,flux[]}], spectrumStartNm, spectrumStepNm, spectrumCount },
//   status(msg)  (optional)
// }

import { resampleSpectrumToGrid, bvFromBpRp } from "../core/GaiaTransform.js";
import { matchByPosition } from "../core/StarMatch.js";
import { makeGenericOscSeed } from "../core/SeedCurves.js";
import { WL_GRID } from "../core/Grid.js";
import { solveSystemResponse } from "../core/SolveSystemResponse.js";

export { WL_GRID };

function mulSum(a, b, x) {            // trapz(a*b dx) without allocating a product array
  let s = 0.0;
  for (let i = 1; i < a.length; ++i) {
    const p0 = a[i - 1] * b[i - 1], p1 = a[i] * b[i];
    s += (x[i] - x[i - 1]) * (p1 + p0) * 0.5;
  }
  return s;
}

// PHASE 1 — detect → measure → sky → Gaia cone → match → build Star[].
export function fetchStars(pi, win, opts = {}) {
  const status = pi.status || (() => {});
  if (!pi.hasSolution(win)) throw new Error("Active image has no astrometric solution. Plate-solve it first.");

  const cone = pi.fieldCone(win);
  status(`[SSSC] field center ${cone.centerRA.toFixed(4)},${cone.centerDec.toFixed(4)} r=${cone.radiusDeg.toFixed(3)}°`);

  const detected = pi.detectStars(win, opts.detect || {});
  status(`[SSSC] detected ${detected.length} stars`);

  const measured = pi.measureRGB(win, detected, opts.photometry || {});
  const okStars = measured.filter((s) => s.ok);
  status(`[SSSC] ${okStars.length}/${measured.length} stars measured OK`);
  if (!okStars.length) throw new Error("No stars passed photometry (saturation/edge/annulus). Adjust aperture settings.");

  const xs = okStars.map((s) => s.x), ys = okStars.map((s) => s.y);
  const sky = pi.pixelsToSky(win, xs, ys);
  for (let i = 0; i < okStars.length; ++i) { okStars[i].ra = sky[i].ra; okStars[i].dec = sky[i].dec; }

  const gaia = pi.queryGaiaField({
    centerRA: cone.centerRA, centerDec: cone.centerDec, radiusDeg: cone.radiusDeg,
    magLow: opts.magLow != null ? opts.magLow : 0,
    magHigh: opts.magHigh != null ? opts.magHigh : 16,
    sourceLimit: opts.sourceLimit != null ? opts.sourceLimit : 200000,
    dbPaths: opts.dbPaths, dataRelease: opts.dataRelease != null ? opts.dataRelease : 4,
    normalizeSpectrum: false,
  });
  status(`[SSSC] Gaia returned ${gaia.sources.length} sources (spectrum ${gaia.spectrumCount} samples)`);

  const matches = matchByPosition(okStars, gaia.sources, opts.matchRadiusArcsec != null ? opts.matchRadiusArcsec : 3.0);
  const stars = [];
  for (let i = 0; i < matches.length; ++i) {
    const m = matches[i];
    if (!m.catalog) continue;
    const g = m.catalog;
    const bv = bvFromBpRp(g.magBP, g.magRP);
    stars.push({
      ra: m.detected.ra, dec: m.detected.dec, x: m.detected.x, y: m.detected.y,
      R_meas: m.detected.R_meas, G_meas: m.detected.G_meas, B_meas: m.detected.B_meas,
      gaia_gmag: g.magG, gaia_B: bv, gaia_V: 0.0,  // (B−V) = gaia_B − gaia_V = bv proxy
      xp_flux: resampleSpectrumToGrid(g.flux, gaia.spectrumStartNm, gaia.spectrumStepNm, WL_GRID),
    });
  }
  const bvs = stars.map((s) => s.gaia_B - s.gaia_V);
  const bvSpan = bvs.length ? (Math.max.apply(null, bvs) - Math.min.apply(null, bvs)) : 0;
  status(`[SSSC] ${stars.length} calibrators matched to Gaia · B−V span ${bvSpan.toFixed(2)}`);
  return { stars, nDetected: detected.length, nMeasured: okStars.length, nMatched: stars.length, bvSpan };
}

// PHASE 2 — compute synthetic-flux integrals, load prior, solve. (Apply-to-view is a
// separate PI step; this returns the SystemResponse + seed for reporting/validation.)
export function runSSSC(stars, opts = {}) {
  const seed = opts.seed || makeGenericOscSeed(WL_GRID);
  const { T_sys_R, T_sys_G, T_sys_B } = seed;
  for (let i = 0; i < stars.length; ++i) {
    const fl = stars[i].xp_flux;
    stars[i].S_star_R = mulSum(fl, T_sys_R, WL_GRID);
    stars[i].S_star_G = mulSum(fl, T_sys_G, WL_GRID);
    stars[i].S_star_B = mulSum(fl, T_sys_B, WL_GRID);
  }
  const sessionId = opts.sessionId || "default";
  const prior = opts.cache ? opts.cache.loadLatest(sessionId) : null;
  const sr = solveSystemResponse(stars, WL_GRID, T_sys_R, T_sys_G, T_sys_B, sessionId,
    { priorResponse: prior, nCtrl: opts.nCtrl != null ? opts.nCtrl : 8, robust: opts.robust === true,
      statusCb: opts.statusCb || null });
  if (opts.cache) opts.cache.save(Object.assign({}, sr, { session_id: sessionId, timestamp: opts.timestamp || "1970-01-01T00:00:00" }));
  return { sr, seed };
}

if (typeof module !== "undefined" && module.exports)
  module.exports = { WL_GRID, fetchStars, runSSSC };
