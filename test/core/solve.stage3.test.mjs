import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { solveSystemResponse } from "../../src/core/SolveSystemResponse.js";

const fx = JSON.parse(readFileSync(new URL("../fixtures/stage3.json", import.meta.url)));
const relClose = (a, b, rel) => Math.abs(a - b) <= rel * Math.abs(b) + 1e-6;

test("Stage 3: control points + RMS converge to reference", () => {
  const sr = solveSystemResponse(fx.enriched, fx.wl_grid, fx.T_sys_R, fx.T_sys_G, fx.T_sys_B, "T", { nCtrl: 8 });
  assert.equal(sr.stage, 3);
  for (const c of ["R", "G", "B"]) {
    const exp = fx.expected.ctrl_points[c].vals;
    for (let j = 0; j < exp.length; ++j)
      assert.ok(relClose(sr.ctrl_points[c].vals[j], exp[j], 0.02),
        `${c} ctrl[${j}] ${sr.ctrl_points[c].vals[j]} vs ${exp[j]}`);
  }
  assert.ok(relClose(sr.residual_rms, fx.expected.residual_rms, 0.03), `rms ${sr.residual_rms} vs ${fx.expected.residual_rms}`);
  assert.equal(sr.gains.length, 9);
});
