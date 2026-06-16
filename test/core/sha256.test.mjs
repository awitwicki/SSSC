import { test } from "node:test";
import assert from "node:assert/strict";
import { sha256hex } from "../../src/core/Sha256.js";

test("sha256 known vectors", () => {
  assert.equal(sha256hex("abc"), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  assert.equal(sha256hex(""), "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
});
