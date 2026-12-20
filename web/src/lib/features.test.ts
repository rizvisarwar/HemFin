import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFeatures } from "./features.ts";

describe("readFeatures", () => {
  it("is off by default", () => {
    assert.deepEqual(readFeatures({}), {
      notifications: false,
      reports: false,
      suggestions: false,
      assistant: false,
      accountDeletion: false,
    });
  });

  it("turns a flag on only for the exact string true", () => {
    const f = readFeatures({
      FEATURE_NOTIFICATIONS: "true",
      FEATURE_REPORTS: "1",
      FEATURE_SUGGESTIONS: "TRUE",
      FEATURE_ASSISTANT: "",
    });
    assert.equal(f.notifications, true);
    assert.equal(f.reports, false);
    assert.equal(f.suggestions, false);
    assert.equal(f.assistant, false);
  });
});
