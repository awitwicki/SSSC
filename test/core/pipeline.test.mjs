import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { solveSystemResponse } from "../../src/core/SolveSystemResponse.js";
import { applyCorrection } from "../../src/core/ApplyCorrection.js";
import { SessionCache } from "../../src/core/SessionCache.js";

const load = (n) => JSON.parse(readFileSync(new URL(`../fixtures/${n}.json`, import.meta.url)));
const memStore = () => { const m = new Map(); return { read: (k) => m.get(k) ?? null, write: (k, v) => m.set(k, v) }; };

for (const [name, expStage] of [["stage1", 1], ["stage2", 2], ["stage3", 3]]) {
  test(`pipeline ${name} -> stage ${expStage}, applies + caches`, () => {
    const fx = load(name);
    const sr = solveSystemResponse(fx.enriched, fx.wl_grid, fx.T_sys_R, fx.T_sys_G, fx.T_sys_B, "T", { nCtrl: 8 });
    assert.equal(sr.stage, expStage);
    const img = load("apply").image;
    const out = applyCorrection(img, sr);
    assert.equal(out.length, img.length);
    const cache = new SessionCache(memStore());
    cache.save({ ...sr, session_id: "T", timestamp: "2026-01-01T00:00:00" });
    assert.equal(cache.sessionCount("T"), 1);
  });
}

test("staging boundaries", () => {
  const s3 = load("stage3");
  const argsFor = (enr) => [enr, s3.wl_grid, s3.T_sys_R, s3.T_sys_G, s3.T_sys_B, "B", { nCtrl: 8 }];
  // 4 valid stars -> below STAGE1_MIN -> throw
  assert.throws(() => solveSystemResponse(...argsFor(s3.enriched.slice(0, 4))));
  // exactly 5 -> Stage 1
  assert.equal(solveSystemResponse(...argsFor(s3.enriched.slice(0, 5))).stage, 1);
  // 50 (>=STAGE2_MIN, <STAGE3_MIN) -> Stage 2
  assert.equal(solveSystemResponse(...argsFor(s3.enriched.slice(0, 50))).stage, 2);
  // full 205 -> Stage 3
  assert.equal(solveSystemResponse(...argsFor(s3.enriched)).stage, 3);
});
