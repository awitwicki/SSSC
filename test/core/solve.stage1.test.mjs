import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { solveSystemResponse } from "../../src/core/SolveSystemResponse.js";

const fx = JSON.parse(readFileSync(new URL("../fixtures/stage1.json", import.meta.url)));
const relClose = (a, b, rel) => Math.abs(a - b) <= rel * Math.abs(b) + 1e-12;

test("Stage 1: scalar gains match reference within 0.5%", () => {
  const sr = solveSystemResponse(
    fx.enriched, fx.wl_grid, fx.T_sys_R, fx.T_sys_G, fx.T_sys_B, "TESTSESSION", { nCtrl: 8 });
  assert.equal(sr.stage, 1);
  assert.ok(relClose(sr.gains[0], fx.expected.gains[0], 0.005), `k_R ${sr.gains[0]} vs ${fx.expected.gains[0]}`);
  assert.equal(sr.gains[1], 1.0);
  assert.ok(relClose(sr.gains[2], fx.expected.gains[2], 0.005), `k_B ${sr.gains[2]} vs ${fx.expected.gains[2]}`);
});

test("Stage 1: too few stars throws", () => {
  const few = { ...fx, enriched: fx.enriched.slice(0, 3) };
  assert.throws(() => solveSystemResponse(few.enriched, few.wl_grid, few.T_sys_R, few.T_sys_G, few.T_sys_B, "S", {}));
});
