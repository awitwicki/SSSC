import { test } from "node:test";
import assert from "node:assert/strict";
import { sampleSensorQE, qeToCsv } from "../../src/core/SensorQE.js";

// Build a small uniform Ångström grid 3000..(3000+N-1) for indexing tests.
function grid(n) { return Array.from({ length: n }, (_, i) => 3000 + i); }

test("Stage 3 uses the data-derived channel_response and normalises to a common peak", () => {
  const n = 8001; // 3000..11000 Å = 300..1100 nm, like the real grid
  const wl = grid(n);
  // Put a known spike: R peaks at 620 nm (idx 6200-3000=3200) with value 2.0 (the global peak).
  const R = new Array(n).fill(0), G = new Array(n).fill(0), B = new Array(n).fill(0);
  R[3200] = 2.0;  // 620 nm
  G[2300] = 1.0;  // 530 nm
  B[1600] = 0.5;  // 460 nm
  const sr = { stage: 3, wl_ang: wl, channel_response: { R, G, B } };

  const qe = sampleSensorQE(sr, null, { loNm: 350, hiNm: 720, stepNm: 5 });
  assert.equal(qe.derived, true);
  assert.equal(qe.stage, 3);
  // 620 nm sample present and normalised to 1.0 (it was the global peak of 2.0).
  const i620 = qe.wl_nm.indexOf(620);
  assert.ok(i620 >= 0);
  assert.ok(Math.abs(qe.R[i620] - 1.0) < 1e-9);
  // 530 nm green = 1.0/2.0 = 0.5 ; 460 nm blue = 0.5/2.0 = 0.25
  assert.ok(Math.abs(qe.G[qe.wl_nm.indexOf(530)] - 0.5) < 1e-9);
  assert.ok(Math.abs(qe.B[qe.wl_nm.indexOf(460)] - 0.25) < 1e-9);
});

test("Stage <3 falls back to the seed curves and flags derived=false", () => {
  const n = 8001;
  const wl = grid(n);
  const seedR = new Array(n).fill(0), seedG = new Array(n).fill(0), seedB = new Array(n).fill(0);
  seedG[2300] = 1.0; // green seed peak at 530 nm
  const sr = { stage: 2, wl_ang: wl, channel_response: null };
  const qe = sampleSensorQE(sr, { T_sys_R: seedR, T_sys_G: seedG, T_sys_B: seedB });
  assert.equal(qe.derived, false);
  assert.equal(qe.stage, 2);
  assert.ok(Math.abs(qe.G[qe.wl_nm.indexOf(530)] - 1.0) < 1e-9);
});

test("qeToCsv emits a header and one row per wavelength", () => {
  const qe = { wl_nm: [350, 355], R: [0.1, 0.2], G: [0.3, 0.4], B: [0.5, 0.6], stage: 3, derived: true };
  const csv = qeToCsv(qe).split("\n");
  assert.equal(csv[0], "wavelength_nm,R,G,B");
  assert.equal(csv.length, 3);
  assert.equal(csv[1], "350.0,0.100000,0.300000,0.500000");
});
