import { test } from "node:test";
import assert from "node:assert/strict";
import { makeGenericOscSeed } from "../../src/core/SeedCurves.js";
import { arange } from "../../src/core/LinAlg.js";

test("makeGenericOscSeed: peaks at the right wavelengths, normalized to 1", () => {
  const grid = arange(3000, 11000 + 1); // index i => wavelength 3000+i Å
  const { T_sys_R, T_sys_G, T_sys_B } = makeGenericOscSeed(grid);
  assert.equal(T_sys_R.length, 8001);
  // peak value ~1.0 at each center
  assert.ok(Math.abs(T_sys_R[6200 - 3000] - 1.0) < 1e-12);
  assert.ok(Math.abs(T_sys_G[5300 - 3000] - 1.0) < 1e-12);
  assert.ok(Math.abs(T_sys_B[4600 - 3000] - 1.0) < 1e-12);
  // ordering: at 6200 Å, R is the strongest channel; at 4600 Å, B is strongest
  assert.ok(T_sys_R[6200 - 3000] > T_sys_G[6200 - 3000] && T_sys_R[6200 - 3000] > T_sys_B[6200 - 3000]);
  assert.ok(T_sys_B[4600 - 3000] > T_sys_G[4600 - 3000] && T_sys_B[4600 - 3000] > T_sys_R[4600 - 3000]);
});
