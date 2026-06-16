import { test } from "node:test";
import assert from "node:assert/strict";
import { bvFromBpRp, resampleSpectrumToGrid } from "../../src/core/GaiaTransform.js";
import { arange } from "../../src/core/LinAlg.js";

test("bvFromBpRp: anchored on standard stellar colors, monotonic, red end compresses", () => {
  // Anchor points (Pecaut & Mamajek MS sequence): exact at table knots.
  assert.ok(Math.abs(bvFromBpRp(0.0, 0.0) - 0.00) < 1e-9);   // A0V: BP-RP 0 -> B-V 0
  assert.ok(Math.abs(bvFromBpRp(0.82, 0.0) - 0.63) < 1e-9);  // Sun G2V: ~0.63
  // Monotonic increasing
  const blue = bvFromBpRp(0.0, 0.0), mid = bvFromBpRp(1.3, 0.0), red = bvFromBpRp(3.0, 0.0);
  assert.ok(blue < mid && mid < red, `expected ${blue} < ${mid} < ${red}`);
  // Red end compresses (vs the old 0.75x which gave 0.75*5=3.75); clamps at the table max
  assert.ok(bvFromBpRp(5.0, 0.0) <= 1.75 + 1e-9);
  assert.ok(bvFromBpRp(8.0, 0.0) === bvFromBpRp(5.0, 0.0)); // clamped beyond the table
  // Linear interp between knots: BP-RP 1.15 is halfway between 1.0(0.78) and 1.3(1.00) -> 0.89
  assert.ok(Math.abs(bvFromBpRp(1.15, 0.0) - 0.89) < 1e-9, bvFromBpRp(1.15, 0.0));
});

test("resampleSpectrumToGrid: 343 samples (336..1020nm step2) -> 8001-pt Angstrom grid", () => {
  const grid = arange(3000, 11000 + 1);          // core _WL_GRID, length 8001
  const flux = new Array(343).fill(0).map((_, i) => i); // ramp 0..342
  const out = resampleSpectrumToGrid(flux, 336, 2, grid);
  assert.equal(out.length, 8001);
  // Below 3360 Angstrom (336 nm) and above 10200 (1020 nm) -> 0
  assert.equal(out[0], 0);                 // 3000 Angstrom
  assert.equal(out[out.length - 1], 0);    // 11000 Angstrom
  // 3360 Angstrom == 336 nm == sample 0 == flux[0] == 0
  const i3360 = 3360 - 3000;
  assert.ok(Math.abs(out[i3360] - 0) < 1e-9);
  // 3380 Angstrom == 338 nm == sample 1 == flux[1] == 1
  const i3380 = 3380 - 3000;
  assert.ok(Math.abs(out[i3380] - 1) < 1e-9, `got ${out[i3380]}`);
  // midpoint 3370 Angstrom == 337 nm -> interp between flux[0]=0 and flux[1]=1 => 0.5
  assert.ok(Math.abs(out[3370 - 3000] - 0.5) < 1e-9, `got ${out[3370 - 3000]}`);
});
