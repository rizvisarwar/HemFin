import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

// Checks the contrast pairs listed in docs/design/minimal-ui.md section 5.3 against the real token
// values in globals.css, so a change to a colour cannot slip below WCAG AA unnoticed.

const css = readFileSync(new URL("../../app/globals.css", import.meta.url), "utf8");

function block(selector: string): Record<string, string> {
  const start = css.indexOf(`${selector} {`);
  assert.ok(start >= 0, `${selector} block not found`);
  const body = css.slice(start, css.indexOf("}", start));
  const tokens: Record<string, string> = {};
  for (const m of body.matchAll(/--([a-z0-9-]+):\s*(#[0-9A-Fa-f]{6});/g)) tokens[m[1]] = m[2];
  return tokens;
}

function luminance(hex: string): number {
  const channel = (i: number) => {
    const c = parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(0) + 0.7152 * channel(1) + 0.0722 * channel(2);
}

function ratio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

// [text token, background token, minimum ratio]. 4.5 for text, 3 for non-text UI. These are the pairs
// of section 5.3, with the ratio the spec gives rounded down a little for float noise.
const TEXT_PAIRS: [string, string, number][] = [
  ["foreground", "background", 4.5],
  ["foreground", "card", 4.5],
  ["muted-foreground", "background", 4.5],
  ["muted-foreground", "card", 4.5],
  ["muted-foreground", "muted", 4.5],
  ["muted-foreground", "accent", 4.5],
  ["primary-foreground", "primary", 4.5],
  ["warm", "background", 4.5],
  ["warm", "card", 4.5],
  ["warm", "warm-subtle", 4.5],
  ["warm", "accent", 4.5], // link text on a hovered row (switcher footer links)
  ["destructive", "background", 4.5],
  ["destructive", "destructive-subtle", 4.5],
  ["destructive-foreground", "destructive", 4.5],
  ["success", "background", 4.5],
  ["success", "success-subtle", 4.5],
  ["warning", "background", 4.5],
  ["warning", "card", 4.5],
  ["warning", "warning-subtle", 4.5],
  ["personal", "personal-subtle", 4.5],
  ["household", "household-subtle", 4.5],
  ["input", "card", 3],
  ["input", "background", 3],
  ["ring", "background", 3],
  ["ring", "card", 3],
  ["ring", "muted", 3], // the focus outline on a row that is also hovered (bg-muted/50 is lighter still)
  ["ring", "accent", 3],
];

// The spec's measured values, to one decimal, for the pairs it lists (light, then dark).
const MEASURED: Record<string, [string, string, number][]> = {
  light: [
    ["foreground", "background", 15.14],
    ["muted-foreground", "background", 6.32],
    ["warm", "background", 5.68],
    ["destructive", "background", 5.77],
    ["input", "card", 3.6],
  ],
  dark: [
    ["foreground", "background", 14.48],
    ["muted-foreground", "background", 6.78],
    ["warm", "background", 7.55],
    ["destructive", "background", 7.16],
    ["input", "card", 3.63],
  ],
};

describe("design tokens meet WCAG AA (minimal-ui.md 5.3)", () => {
  const themes = { light: block(":root"), dark: block(".dark") };

  for (const [name, tokens] of Object.entries(themes)) {
    it(`${name}: every listed pair is above its minimum`, () => {
      for (const [fg, bg, min] of TEXT_PAIRS) {
        assert.ok(tokens[fg] && tokens[bg], `${name}: missing token ${fg} or ${bg}`);
        const r = ratio(tokens[fg], tokens[bg]);
        assert.ok(r >= min, `${name}: ${fg} on ${bg} is ${r.toFixed(2)}, needs ${min}`);
      }
    });

    it(`${name}: spot checks match the ratios in the spec`, () => {
      for (const [fg, bg, expected] of MEASURED[name]) {
        const r = ratio(tokens[fg], tokens[bg]);
        assert.ok(Math.abs(r - expected) < 0.02, `${name}: ${fg} on ${bg} is ${r.toFixed(2)}, spec says ${expected}`);
      }
    });
  }

  it("both themes define the same tokens", () => {
    assert.deepEqual(Object.keys(themes.light).sort(), Object.keys(themes.dark).sort());
  });
});
