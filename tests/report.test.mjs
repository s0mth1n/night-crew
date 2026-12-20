import test from "node:test";
import assert from "node:assert/strict";
import { renderReport } from "../src/report.mjs";

const night = (over = {}) => ({
  date: "2026-12-20",
  cycles: 3,
  window: { start: "2026-12-20T12:56:06Z", end: "2026-12-20T18:35:00Z" },
  fixed: [],
  held: [],
  refused: {},
  ...over,
});

test("an empty night says so instead of inventing work", () => {
  const md = renderReport(night());
  assert.match(md, /# Night shift, 2026-12-20/);
  assert.match(md, /Ran 3 cycles/);
  assert.match(md, /## Fixed\n- nothing this night/);
  assert.match(md, /## Held\n- nothing held/);
  assert.match(md, /## Needs you\n- nothing waiting on you/);
});

test("a fix with a passing gate names the pull request and asks for approval", () => {
  const md = renderReport(
    night({
      fixed: [{ key: "k1", rule: "javascript:S1128", reason: "remove an unused import", file: "src/a.mjs", pr: "#24", gate: { status: "OK" } }],
    }),
  );
  assert.match(md, /src\/a\.mjs: remove an unused import \(javascript:S1128\) - pull request #24, gate passed/);
  assert.match(md, /approve #24 in src\/a\.mjs/);
});

test("a fix whose gate did not pass is not counted as fixed waiting on you", () => {
  const md = renderReport(
    night({ fixed: [{ key: "k1", rule: "javascript:S1128", reason: "remove an unused import", file: "src/a.mjs", pr: "#25", gate: { status: "ERROR" } }] }),
  );
  assert.match(md, /gate ERROR/);
  assert.match(md, /## Needs you\n- nothing waiting on you/);
});

test("a fix with no gate result is printed as gate unknown, never as passed", () => {
  const md = renderReport(night({ fixed: [{ key: "k1", rule: "javascript:S1128", reason: "x", file: "src/a.mjs", pr: "#26" }] }));
  assert.match(md, /gate unknown/);
  assert.doesNotMatch(md, /gate passed/);
});

test("held issues keep their reason", () => {
  const md = renderReport(night({ held: [{ key: "k9", reason: "checks red in a fresh worktree" }] }));
  assert.match(md, /- k9: checks red in a fresh worktree/);
});

test("refusals are grouped, biggest group first", () => {
  const md = renderReport(night({ refused: { "rule a is not on the crew's allowlist": 2, "already attempted tonight: k2": 5 } }));
  assert.match(md, /- 5 x already attempted tonight: k2\n- 2 x rule a is not on the crew's allowlist/);
});

test("a single cycle reads as one cycle", () => {
  assert.match(renderReport(night({ cycles: 1 })), /Ran 1 cycle between/);
});
