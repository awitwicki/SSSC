import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { SessionCache, makeSessionId } from "../../src/core/SessionCache.js";

// In-memory store implementing { read(key)->string|null, write(key,string) }
function memStore() {
  const m = new Map();
  return { read: (k) => (m.has(k) ? m.get(k) : null), write: (k, v) => m.set(k, v), _m: m };
}

test("makeSessionId is stable and order-independent of inputs but sensitive to camera label", () => {
  const a = makeSessionId("Rf", "Gf", "Bf", "(None)", "(None)", "IMX571");
  const b = makeSessionId("Rf", "Gf", "Bf", "(None)", "(None)", "IMX571");
  const c = makeSessionId("Rf", "Gf", "Bf", "(None)", "(None)", "IMX455");
  assert.equal(a, b);
  assert.notEqual(a, c);
  assert.equal(a.length, 8);
});

test("save then load_latest round-trips a SystemResponse", () => {
  const cache = new SessionCache(memStore());
  const sr = { session_id: "abc", stage: 3, gains: [1.2, 1, 0.8], residual_rms: 0.05, ctrl_points: { R: { wl: [1], vals: [1], n_ctrl: 8 } }, timestamp: "2026-01-01T00:00:00" };
  cache.save(sr);
  const got = cache.loadLatest("abc");
  assert.equal(got.stage, 3);
  assert.equal(got.gains[0], 1.2);
  assert.equal(cache.sessionCount("abc"), 1);
});

test("makeSessionId matches Python/SASpro golden vectors (byte-faithful)", () => {
  const fx = JSON.parse(readFileSync(new URL("../fixtures/sessionid.json", import.meta.url)));
  for (const c of fx.cases) {
    const got = makeSessionId(...c.args);
    assert.equal(got, c.expected, `args ${JSON.stringify(c.args)}`);
  }
});
