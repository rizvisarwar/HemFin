import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  NETWORK_ERROR,
  OAUTH_CANCELLED_ERROR,
  OAUTH_FAILED_ERROR,
  OAUTH_START_ERROR,
  oauthStartMessage,
  RATE_LIMIT_ERROR,
  signInErrorMessage,
} from "./errors.ts";

describe("signInErrorMessage", () => {
  it("maps the callback flags to copy, and anything else to no message", () => {
    assert.equal(signInErrorMessage("cancelled"), OAUTH_CANCELLED_ERROR);
    assert.equal(signInErrorMessage("failed"), OAUTH_FAILED_ERROR);
    for (const v of [null, undefined, "", "link", "<script>"]) assert.equal(signInErrorMessage(v), "");
  });
});

describe("oauthStartMessage", () => {
  it("reports rate limits and network failures honestly, everything else generically", () => {
    assert.equal(oauthStartMessage({ code: "over_request_rate_limit", status: 429 }), RATE_LIMIT_ERROR);
    assert.equal(oauthStartMessage({ status: 429 }), RATE_LIMIT_ERROR);
    assert.equal(oauthStartMessage({ name: "AuthRetryableFetchError", message: "Failed to fetch", status: 0 }), NETWORK_ERROR);
    assert.equal(oauthStartMessage({ message: "network" }), NETWORK_ERROR);
    assert.equal(oauthStartMessage({ code: "provider_disabled", message: "Unsupported provider" }), OAUTH_START_ERROR);
  });

  it("never echoes provider detail", () => {
    assert.doesNotMatch(oauthStartMessage({ code: "x", message: "secret detail" }), /secret detail/);
  });
});
