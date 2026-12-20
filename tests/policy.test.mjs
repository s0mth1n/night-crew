import test from "node:test";
import assert from "node:assert/strict";
import { decide, summarise, budgetLeft, insideRepo } from "../src/policy.mjs";

const issue = (over = {}) => ({ key: "k1", rule: "javascript:S1128", file: "src/a.mjs", ...over });

test("an allowed rule inside the repo is allowed, with its reason", () => {
  const d = decide(issue());
  assert.equal(d.allowed, true);
  assert.equal(d.reason, "remove an unused import");
});

test("a rule that is not on the allowlist is refused by name", () => {
  const d = decide(issue({ rule: "javascript:S9999" }));
  assert.equal(d.allowed, false);
  assert.match(d.reason, /not on the crew's allowlist/);
});

test("an issue with no rule is refused rather than guessed at", () => {
  assert.equal(decide({ key: "k1", file: "src/a.mjs" }).allowed, false);
});

test("a path outside the repository is refused", () => {
  assert.equal(decide(issue({ file: "../../etc/passwd" })).allowed, false);
  assert.equal(decide(issue({ file: "/etc/passwd" })).allowed, false);
  assert.equal(insideRepo("src/a.mjs"), true);
  assert.equal(insideRepo(""), false);
});

test("an issue already attempted tonight is not attempted twice", () => {
  const d = decide(issue(), { attempted: new Set(["k1"]) });
  assert.equal(d.allowed, false);
  assert.match(d.reason, /already attempted/);
});

test("the budget is spent after three, and never goes negative", () => {
  assert.equal(budgetLeft(3), 0);
  assert.equal(budgetLeft(9), 0);
  assert.equal(decide(issue(), { taken: 3 }).allowed, false);
  assert.equal(decide(issue(), { taken: 2 }).allowed, true);
});

test("summarise groups refusals by reason", () => {
  const s = summarise([
    { allowed: true },
    { allowed: false, reason: "rule x is not on the crew's allowlist" },
    { allowed: false, reason: "rule x is not on the crew's allowlist" },
    { allowed: false, reason: "already attempted tonight: k2" },
  ]);
  assert.equal(s.allowed, 1);
  assert.equal(s.refused, 3);
  assert.equal(s.byReason["rule x is not on the crew's allowlist"], 2);
});
