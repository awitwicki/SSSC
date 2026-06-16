import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildStage3Channels } from "../../src/core/SolveSystemResponse.js";

const fx = JSON.parse(readFileSync(new URL("../fixtures/stage3.json", import.meta.url)));
const relClose = (a, b, rel) => Math.abs(a - b) <= rel * Math.abs(b) + 1e-6;

test("Stage 3 W-matrix: ctrl_wl + W checksums match reference", () => {
  const ch = buildStage3Channels(fx, 8);
  for (const c of ["R", "G", "B"]) {
    const exp = fx.expected.stage3_matrix[c];
    for (let j = 0; j < exp.ctrl_wl.length; ++j)
      assert.ok(relClose(ch[c].ctrl_wl[j], exp.ctrl_wl[j], 1e-9), `${c} ctrl_wl[${j}]`);
    assert.ok(relClose(ch[c].Wsum, exp.Wsum, 1e-6), `${c} Wsum ${ch[c].Wsum} vs ${exp.Wsum}`);
  }
});
