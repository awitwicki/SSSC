import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { solveSystemResponse } from "../../src/core/SolveSystemResponse.js";

const fx = JSON.parse(readFileSync(new URL("../fixtures/stage2.json", import.meta.url)));
const relClose = (a, b, rel) => Math.abs(a - b) <= rel * Math.abs(b) + 1e-9;

test("Stage 2: nine-element gains + RMS match reference", () => {
  const sr = solveSystemResponse(fx.enriched, fx.wl_grid, fx.T_sys_R, fx.T_sys_G, fx.T_sys_B, "T", { nCtrl: 8 });
  assert.equal(sr.stage, 2);
  assert.equal(sr.gains.length, 9);
  for (let i = 0; i < 9; ++i)
    assert.ok(relClose(sr.gains[i], fx.expected.gains[i], 0.01), `gain[${i}] ${sr.gains[i]} vs ${fx.expected.gains[i]}`);
  assert.ok(relClose(sr.residual_rms, fx.expected.residual_rms, 0.03), `rms ${sr.residual_rms} vs ${fx.expected.residual_rms}`);
});
