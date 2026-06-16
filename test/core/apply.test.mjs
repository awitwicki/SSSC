import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { applyCorrection } from "../../src/core/ApplyCorrection.js";

const fx = JSON.parse(readFileSync(new URL("../fixtures/apply.json", import.meta.url)));

test("applyCorrection matches reference per-pixel", () => {
  const out = applyCorrection(fx.image, fx.sr); // image: H*W*3 nested arrays
  for (let y = 0; y < out.length; ++y)
    for (let x = 0; x < out[0].length; ++x)
      for (let c = 0; c < 3; ++c)
        assert.ok(Math.abs(out[y][x][c] - fx.expected[y][x][c]) <= 1e-6,
          `px ${y},${x},${c}: ${out[y][x][c]} vs ${fx.expected[y][x][c]}`);
});
