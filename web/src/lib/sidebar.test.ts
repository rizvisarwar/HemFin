import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseSidebarPref, sidebarCookie, SIDEBAR_COOKIE } from "./sidebar.ts";

describe("sidebar cookie", () => {
  it("is named hemfin-sidebar", () => {
    assert.equal(SIDEBAR_COOKIE, "hemfin-sidebar");
  });

  it("reads open and closed, and treats anything else as the default", () => {
    assert.equal(parseSidebarPref("open"), "open");
    assert.equal(parseSidebarPref("closed"), "closed");
    assert.equal(parseSidebarPref(undefined), "auto");
    assert.equal(parseSidebarPref("collapsed"), "auto");
    assert.equal(parseSidebarPref(""), "auto");
  });

  it("writes a whole-site Lax cookie that lasts a year", () => {
    const c = sidebarCookie("closed");
    assert.match(c, /^hemfin-sidebar=closed;/);
    assert.match(c, /path=\//);
    assert.match(c, /samesite=lax/);
    assert.match(c, /max-age=31536000/);
  });
});
