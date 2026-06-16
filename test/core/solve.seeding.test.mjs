import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { solveSystemResponse } from "../../src/core/SolveSystemResponse.js";

const fx = JSON.parse(readFileSync(new URL("../fixtures/stage3.json", import.meta.url)));
const args = [fx.enriched, fx.wl_grid, fx.T_sys_R, fx.T_sys_G, fx.T_sys_B, "T"];

test("Stage 3 prior seeding does not worsen RMS; incompatible prior is rejected", () => {
  const first = solveSystemResponse(...args, { nCtrl: 8 });
  const seeded = solveSystemResponse(...args, { nCtrl: 8, priorResponse: first });
  assert.equal(seeded.stage, 3);
  assert.ok(seeded.residual_rms <= first.residual_rms * 1.05);

  const badPrior = JSON.parse(JSON.stringify(first));
  for (const c of ["R", "G", "B"]) badPrior.ctrl_points[c].n_ctrl = 16; // scale mismatch
  const rejected = solveSystemResponse(...args, { nCtrl: 8, priorResponse: badPrior });
  assert.ok(Math.abs(rejected.residual_rms - first.residual_rms) <= first.residual_rms * 0.05);
});
