// Generic OSC R/G/B seed/nominal band curves on the core grid. These only DEFINE the
// channel passbands + a starting shape; SSSC solves the real response on top, so exact
// accuracy is non-critical (spec §2). Three Gaussians (Å) approximating a Bayer OSC.
// Pure (no PixInsight) → Node-testable.
//
// FIDELITY NOTE — INTENTIONAL DEPARTURE FROM UPSTREAM SASpro:
// Upstream SSSC is NOT sensor-agnostic — it integrates against the *real* per-channel
// filter throughput curves the user selects (load_curve), or a flat all-pass when a
// filter is "(None)", and refuses to run if all three are "(None)". There is no Gaussian
// seed anywhere upstream. This generic three-Gaussian seed is OUR construct, chosen so the
// tool runs with NO per-sensor curves to source or maintain. Trade-off: the synthetic
// expected colors (and thus the gains/QE curve) differ from what upstream produces with
// real curves. This is a deliberate design choice (sensor-agnostic > byte-faithful), not a
// porting bug. See README "Differences from upstream SASpro". The engine still accepts an
// explicit `opts.seed`, so a real-curve path could be added without touching the solver.
const GENERIC_OSC = {
  R: { center: 6200, sigma: 700 },
  G: { center: 5300, sigma: 600 },
  B: { center: 4600, sigma: 600 },
};

function gaussianOnGrid(grid, center, sigma) {
  const out = new Float64Array(grid.length);
  for (let i = 0; i < grid.length; ++i) {
    const z = (grid[i] - center) / sigma;
    out[i] = Math.exp(-0.5 * z * z);
  }
  return out; // peak = 1.0 at center
}

// Returns { T_sys_R, T_sys_G, T_sys_B } as Float64Arrays on `grid` (3000..11000 Å).
export function makeGenericOscSeed(grid, params = GENERIC_OSC) {
  return {
    T_sys_R: gaussianOnGrid(grid, params.R.center, params.R.sigma),
    T_sys_G: gaussianOnGrid(grid, params.G.center, params.G.sigma),
    T_sys_B: gaussianOnGrid(grid, params.B.center, params.B.sigma),
  };
}

if (typeof module !== "undefined" && module.exports) { module.exports = { makeGenericOscSeed }; }
