import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { accountLabel, firstName, initials, userName } from "./account.ts";

describe("account helpers", () => {
  it("uses the display name, and is empty (never the email's local part) without one", () => {
    assert.equal(userName("Alex Lee"), "Alex Lee");
    assert.equal(userName("  "), "");
    assert.equal(userName(null), "");
  });

  it("reads Account when there is no name", () => {
    assert.equal(accountLabel("Alex Lee"), "Alex");
    assert.equal(accountLabel(""), "Account");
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
