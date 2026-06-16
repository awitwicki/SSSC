import { test } from "node:test";
import assert from "node:assert/strict";
import { angularSepArcsec, angularSepDeg, matchByPosition } from "../../src/core/StarMatch.js";

test("angularSepDeg (haversine) for field-scale distances", () => {
  // same point -> 0
  assert.ok(Math.abs(angularSepDeg(56.75, 24.12, 56.75, 24.12)) < 1e-9);
  // 1 degree of dec
  assert.ok(Math.abs(angularSepDeg(10, 20, 10, 21) - 1) < 1e-6);
  // pole-to-equator along a meridian = 90 deg
  assert.ok(Math.abs(angularSepDeg(0, 0, 0, 90) - 90) < 1e-6);
});

test("angularSepArcsec small-angle correctness", () => {
  // 1 arcsec in dec at dec=0
  assert.ok(Math.abs(angularSepArcsec(10, 0, 10, 1 / 3600) - 1) < 1e-3);
  // RA offset scaled by cos(dec): 1 arcsec of RA at dec=60 deg is 0.5 arcsec on sky
  const s = angularSepArcsec(10, 60, 10 + 1 / 3600, 60);
  assert.ok(Math.abs(s - 0.5) < 1e-3, `got ${s}`);
});

test("matchByPosition links nearest within radius, drops far ones", () => {
  const detected = [{ id: "a", ra: 10.0, dec: 20.0 }, { id: "b", ra: 11.0, dec: 21.0 }];
  const catalog = [
    { ra: 10.0 + 0.5 / 3600, dec: 20.0, idx: 0 }, // 0.5" from a
    { ra: 11.0 + 5.0 / 3600, dec: 21.0, idx: 1 }, // 5" from b
  ];
  const m = matchByPosition(detected, catalog, 3.0);
  assert.equal(m.length, 2);
  assert.equal(m[0].catalog.idx, 0);   // a matched
  assert.equal(m[1].catalog, null);    // b had no catalog source within 3"
});
