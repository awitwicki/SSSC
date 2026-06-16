import { interp } from "./LinAlg.js";

// Johnson (B−V) from Gaia (BP−RP), used by SSSC only for its color SPAN (Stage-3
// gating + the diagnostics histogram) — never in the photometric solve.
//
// Upstream SASpro derives a *synthetic* Johnson B−V from each XP spectrum (gaiaxpy).
// Gaia's official Johnson-Cousins relations cover G−V/G−R/G−I/V−I but NOT Johnson B
// (BP is too blue-limited for a reliable B), so there is no official BP−RP→B−V
// polynomial to port. Instead we map BP−RP→B−V through the standard main-sequence
// colour sequence (Pecaut & Mamajek 2013, "Modern Mean Dwarf Stellar Colour…") by
// monotonic linear interpolation, clamped at the ends. This is curve-free and
// principled (real stellar colours), and crucially compresses the red end — unlike a
// flat scale, which inflates B−V for red stars and over-triggers Stage 3.
const _BPRP = [-0.50, -0.20, 0.00, 0.30, 0.50, 0.70, 0.82, 1.00, 1.30, 1.60, 2.00, 2.50, 3.00, 4.00, 5.00];
const _BV   = [-0.30, -0.20, 0.00, 0.20, 0.35, 0.50, 0.63, 0.78, 1.00, 1.20, 1.40, 1.50, 1.55, 1.65, 1.75];

export function bvFromBpRp(bp, rp) {
  return interp(bp - rp, _BPRP, _BV); // interp clamps outside [_BPRP[0], _BPRP[last]]
}

// Resample a Gaia sampled spectrum (count samples, starting at startNm, stepNm spacing,
// in nanometers) onto an Angstrom grid (e.g. the core _WL_GRID, 3000..11000 Å). Outside
// the spectrum's wavelength coverage the result is 0 (numpy-interp-with-zero-edges style).
export function resampleSpectrumToGrid(flux, startNm, stepNm, gridAngstrom) {
  const n = flux.length;
  const wlNm = new Float64Array(n);
  for (let i = 0; i < n; ++i) wlNm[i] = startNm + stepNm * i;
  const loNm = wlNm[0], hiNm = wlNm[n - 1];
  const out = new Float64Array(gridAngstrom.length);
  for (let i = 0; i < gridAngstrom.length; ++i) {
    const nm = gridAngstrom[i] / 10.0;     // Å → nm
    out[i] = (nm < loNm || nm > hiNm) ? 0.0 : interp(nm, wlNm, flux);
  }
  return out;
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { bvFromBpRp, resampleSpectrumToGrid };
}
