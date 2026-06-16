import { test } from "node:test";
import assert from "node:assert/strict";
import { fetchStars, runSSSC, WL_GRID } from "../../src/engine/SSSCEngine.js";

function ramp343() { const a = new Array(343); for (let k = 0; k < 343; ++k) a[k] = k + 1; return a; }

// Fake PixInsight adapter producing n stars that all match a Gaia source 1:1 at the
// same sky positions (so matchByPosition links every one).
function fakePI(n, { hasSolution = true } = {}) {
  const det = [];
  for (let i = 0; i < n; ++i) det.push({ x: 100 + i * 10, y: 200 + i * 5, flux: 10 - i * 0.1, bkg: 0.01, size: 20 });
  const skyOf = (i) => ({ ra: 56.0 + i * 0.001, dec: 24.0 + i * 0.001 });
  return {
    hasSolution: () => hasSolution,
    fieldCone: () => ({ centerRA: 56.75, centerDec: 24.12, radiusDeg: 0.5 }),
    detectStars: () => det,
    measureRGB: (win, ss) => ss.map((s, i) => ({ x: s.x, y: s.y, R_meas: 1.2 + 0.01 * i, G_meas: 1.0, B_meas: 0.85 + 0.01 * i, ok: true })),
    pixelsToSky: (win, xs) => xs.map((_, i) => skyOf(i)),
    queryGaiaField: () => ({
      sources: det.map((_, i) => ({ ...skyOf(i), magG: 8 + 0.1 * i, magBP: 8.2 + 0.1 * i, magRP: 7.8 + 0.05 * i, flags: 0, flux: ramp343() })),
      spectrumStartNm: 336, spectrumStepNm: 2, spectrumCount: 343,
    }),
    status: () => {},
  };
}

test("fetchStars builds Star[] with 8001-length xp_flux and a positive B-V span", () => {
  const pi = fakePI(8);
  const r = fetchStars(pi, {}, { dbPaths: ["x"] });
  assert.equal(r.nMatched, 8);
  assert.equal(r.stars.length, 8);
  assert.equal(r.stars[0].xp_flux.length, WL_GRID.length); // 8001
  assert.ok(r.bvSpan > 0, `bvSpan ${r.bvSpan}`);
  // R_meas/G_meas/B_meas carried through
  assert.ok(r.stars[7].R_meas > r.stars[0].R_meas);
});

test("runSSSC computes S_star integrals and solves (8 stars -> Stage 1)", () => {
  const pi = fakePI(8);
  const { stars } = fetchStars(pi, {}, { dbPaths: ["x"] });
  const { sr } = runSSSC(stars, { sessionId: "T" });
  assert.equal(sr.stage, 1);
  assert.equal(sr.gains.length, 3);
  assert.ok(stars[0].S_star_G > 0, "S_star_G should be positive");
});

test("fetchStars throws without an astrometric solution", () => {
  const pi = fakePI(8, { hasSolution: false });
  assert.throws(() => fetchStars(pi, {}, { dbPaths: ["x"] }), /astrometric solution/);
});

test("runSSSC honors an injected session cache (save + prior load)", () => {
  const store = new Map();
  const cache = {
    loadLatest: () => null,
    save: (sr) => { store.set(sr.session_id, sr); },
  };
  const pi = fakePI(8);
  const { stars } = fetchStars(pi, {}, { dbPaths: ["x"] });
  runSSSC(stars, { sessionId: "S1", cache });
  assert.ok(store.has("S1"), "cache.save should have been called for the session");
});
