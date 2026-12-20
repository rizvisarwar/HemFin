import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFeatures } from "./features.ts";
import { isAppPath, isHiddenPath } from "./routes.ts";

const off = readFeatures({});

describe("hidden routes (minimal-ui.md M3)", () => {
  it("hides the four placeholder routes and their sub-paths while their flags are off", () => {
    for (const p of ["/notifications", "/reports", "/suggestions", "/assistant", "/reports/2026"]) {
      assert.equal(isHiddenPath(p, off), true, p);
    }
  });

  it("shows a route once its own flag is on, and no other", () => {
    const on = readFeatures({ NEXT_PUBLIC_FEATURE_NOTIFICATIONS: "true" });
    assert.equal(isHiddenPath("/notifications", on), false);
    assert.equal(isHiddenPath("/reports", on), true);
  });

  it("never hides the four destinations or look-alike paths", () => {
    for (const p of ["/dashboard", "/transactions", "/contracts", "/household", "/reports-archive", "/settings"]) {
      assert.equal(isHiddenPath(p, off), false, p);
    }
  });
});

describe("app paths", () => {
  it("guards the new routes and no longer the removed ones", () => {
    assert.equal(isAppPath("/transactions"), true);
    assert.equal(isAppPath("/settings/earnings-sources"), true);
    assert.equal(isAppPath("/documents"), false);
    assert.equal(isAppPath("/expenses"), false); // a redirect in next.config.ts
  });
});
