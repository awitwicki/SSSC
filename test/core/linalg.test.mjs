import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { trapz, interp, polyfit2, lstsqAffine, median, mad, clip, linspace, arange } from "../../src/core/LinAlg.js";

const fx = JSON.parse(readFileSync(new URL("../fixtures/linalg.json", import.meta.url)));

function close(a, b, rel = 1e-9, abs = 1e-12) {
  return Math.abs(a - b) <= abs + rel * Math.abs(b);
}

test("trapz matches numpy", () => {
  const got = trapz(fx.trapz.y, fx.trapz.x);
  assert.ok(close(got, fx.trapz.expected), `${got} vs ${fx.trapz.expected}`);
});

test("interp matches numpy (incl. left/right clamp)", () => {
  for (let i = 0; i < fx.interp.x.length; ++i) {
    const got = interp(fx.interp.x[i], fx.interp.xp, fx.interp.fp);
    assert.ok(close(got, fx.interp.expected[i]), `idx ${i}: ${got} vs ${fx.interp.expected[i]}`);
  }
});

test("polyfit2 matches numpy.polyfit(x,y,2) [a,b,c]", () => {
  const [a, b, c] = polyfit2(fx.polyfit2.x, fx.polyfit2.y);
  assert.ok(close(a, fx.polyfit2.expected[0], 1e-6), `a ${a}`);
  assert.ok(close(b, fx.polyfit2.expected[1], 1e-6), `b ${b}`);
  assert.ok(close(c, fx.polyfit2.expected[2], 1e-6), `c ${c}`);
});

test("lstsqAffine matches numpy lstsq([[x,1]], y) -> [m,b]", () => {
  const [m, b] = lstsqAffine(fx.lstsq.x, fx.lstsq.y);
  assert.ok(close(m, fx.lstsq.expected[0], 1e-6), `m ${m}`);
  assert.ok(close(b, fx.lstsq.expected[1], 1e-6), `b ${b}`);
});

test("median matches numpy", () => {
  assert.ok(close(median(fx.median.x), fx.median.expected));
});

test("mad*1.4826 matches numpy", () => {
  const med = median(fx.median.x);
  assert.ok(close(1.4826 * mad(fx.median.x, med), fx.mad.expected));
});

test("clip/linspace/arange", () => {
  assert.equal(clip(5, 0, 1), 1);
  assert.equal(clip(-1, 0, 1), 0);
  assert.equal(clip(0.5, 0, 1), 0.5);
  assert.deepEqual(Array.from(linspace(0, 1, 3)), [0, 0.5, 1]);
  assert.equal(arange(3000, 11000 + 1).length, 8001);
});
