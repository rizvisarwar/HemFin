import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { firstName, initials, userName } from "./account.ts";

describe("account helpers", () => {
  it("prefers the display name and falls back to the email's local part", () => {
    assert.equal(userName("Alex Lee", "alex@example.test"), "Alex Lee");
    assert.equal(userName("  ", "alex.lee@example.test"), "alex.lee");
    assert.equal(userName(null, "alex@example.test"), "alex");
  });

  it("takes the first word as the first name", () => {
    assert.equal(firstName("Alex Lee"), "Alex");
    assert.equal(firstName("  Alex  "), "Alex");
  });

  it("builds up to two initials", () => {
    assert.equal(initials("Alex Lee"), "AL");
    assert.equal(initials("alex"), "A");
    assert.equal(initials("Mary Jane Watson"), "MW");
    assert.equal(initials("   "), "?");
  });
});
