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
      NEXT_PUBLIC_FEATURE_NOTIFICATIONS: "true",
      NEXT_PUBLIC_FEATURE_REPORTS: "1",
      NEXT_PUBLIC_FEATURE_SUGGESTIONS: "TRUE",
      NEXT_PUBLIC_FEATURE_ASSISTANT: "",
    });
    assert.equal(f.notifications, true);
    assert.equal(f.reports, false);
    assert.equal(f.suggestions, false);
    assert.equal(f.assistant, false);
  });
});
