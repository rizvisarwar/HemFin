import { test } from "node:test";
import assert from "node:assert/strict";
import { cooldownRemaining } from "./pending.ts";

test("cooldown counts down from 60 seconds and never goes below zero", () => {
  assert.equal(cooldownRemaining(1000, 1000), 60);
  assert.equal(cooldownRemaining(1000, 31_000), 30);
  assert.equal(cooldownRemaining(1000, 61_000), 0);
  assert.equal(cooldownRemaining(null, 5), 0);
});
