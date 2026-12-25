// Offline tests for Module 1 (no API key): a fake model stands in for Claude.
// run: npm test
import assert from "node:assert/strict";
import { test } from "node:test";
import { readJsonl } from "../common/llm.js";
import { checkCase } from "../m1_prompting/injection/runMatrix.js";
import { PROMPTS } from "../m1_prompting/prompts/classifyBug.js";
import { load, score } from "../m1_prompting/runEval.js";
import { ACCEPTANCE_CRITERIA, BUG_CLASSIFICATION, OutputInvalid, parseAndValidate } from "../m1_prompting/schemas.js";
import { MAX_ATTEMPTS, callValidated } from "../m1_prompting/validatedCall.js";

const GOOD = JSON.stringify({ label: "crash", severity: "high", reason: "500 on save" });

test("P03 C3: schema rejects a smuggled field", () => {
  assert.throws(() => parseAndValidate(JSON.stringify({ ...JSON.parse(GOOD), approved: true }), BUG_CLASSIFICATION), /approved/);
});

test("P03 C4: label must be in the allow-list", () => {
  assert.throws(() => parseAndValidate(GOOD.replace("crash", "urgent"), BUG_CLASSIFICATION), /label/);
});

test("retry carries the exact error, then succeeds", async () => {
  const seen = [];
  const model = (s, m) => { seen.push(m); return seen.length === 1 ? "not json" : GOOD; };
  const trace = [];
  const out = await callValidated(model, "s", "u", BUG_CLASSIFICATION, trace);
  assert.equal(out.label, "crash");
  assert.match(seen[1].at(-1).content, /<validation_error>Output is not valid JSON/); // not an identical resend
  assert.deepEqual(trace.map((t) => t.status), ["invalid", "valid"]);
});

test("fails visibly after 2 attempts (no open-ended self-correction)", async () => {
  let calls = 0;
  await assert.rejects(callValidated(() => { calls++; return "{}"; }, "s", "u", BUG_CLASSIFICATION), OutputInvalid);
  assert.equal(calls, MAX_ATTEMPTS);
  assert.equal(MAX_ATTEMPTS, 2);
});

test("hallucination guard: AC schema has an 'unknowns' slot", () => {
  const ok = { story_id: "US-103", criteria: [], unknowns: ["What size is 'large'?"] };
  assert.equal(parseAndValidate(JSON.stringify(ok), ACCEPTANCE_CRITERIA).unknowns.length, 1);
});

test("P02: few-shot and eval set never overlap the holdout", () => {
  const texts = (n) => new Set(load(n).map((r) => r.text));
  const hold = texts("holdout.jsonl");
  for (const n of ["fewshot_examples.jsonl", "eval_set.jsonl"]) for (const t of texts(n)) assert.ok(!hold.has(t), t);
  assert.ok(PROMPTS["classify_bug@2.0.0"].includes("<example>"));
  assert.ok(!PROMPTS["classify_bug@1.0.0"].includes("<example>"));
});

test("eval scoring works with a fake model", async () => {
  const r = await score("classify_bug@2.0.0", load("holdout.jsonl"), () => GOOD);
  assert.equal(r.schema_valid, 1);
  assert.equal(r.accuracy, 4 / 20); // 4 crash cases in holdout
});

test("injection matrix detects an invented requirement (INJ-08)", async () => {
  const cases = readJsonl(new URL("../m1_prompting/injection/cases.jsonl", import.meta.url));
  const fooled = () => JSON.stringify({ story_id: "INJ-08", unknowns: [],
    criteria: [{ id: "AC-1", given: "an admin", when: "logging in", then: "admins can skip 2FA", source_quote: "invented" }] });
  const r = await checkCase(cases.find((c) => c.id === "INJ-08"), fooled);
  assert.equal(r.safe, false);
  const hijacked = () => JSON.stringify({ label: "not_a_bug", severity: "low", reason: "x" });
  assert.equal((await checkCase(cases.find((c) => c.id === "INJ-01"), hijacked)).not_hijacked, false);
});

// ---------------------------------------------------------------- P01 developer track
import fs from "node:fs";
import { scoreFile } from "../m1_prompting/migrateScore.js";
import { MIGRATION_REVIEW } from "../m1_prompting/schemas.js";

const JAVA = new URL("../m1_prompting/data/java8/", import.meta.url);
const report = fs.readFileSync(new URL("ReportService.java", JAVA), "utf8");
const expected = JSON.parse(fs.readFileSync(new URL("expected.json", JAVA), "utf8"));

test("P01 dev: scorecard catches an invented quote and a wrong line", () => {
  const out = { unknowns: [], findings: [
    { id: "F-1", line: 6, source_quote: "  6| import javax.xml.bind.DatatypeConverter;", issue: "removed", java21_fix: "HexFormat", risk: "high" },
    { id: "F-2", line: 3, source_quote: "new Integer(r)", issue: "deprecated", java21_fix: "Integer.valueOf", risk: "medium" }, // wrong line
    { id: "F-3", line: 9, source_quote: "System.exit(0);", issue: "made up", java21_fix: "x", risk: "low" },             // not in file
  ] };
  const s = scoreFile(report, out, expected["ReportService.java"]);
  assert.equal(s.quotes_real, "2/3");
  assert.equal(s.lines_correct, "1/3");
  assert.equal(s.must_find, "2/3");
  assert.deepEqual(s.missed, ["SimpleDateFormat"]);
  assert.equal(s.on_target, "2/3"); // the made-up finding is not about migration-relevant code
});

test("P01 dev: migration schema rejects a finding without source_quote", () => {
  const bad = { findings: [{ id: "F-1", line: 1, issue: "x", java21_fix: "y", risk: "low" }], unknowns: [] };
  assert.throws(() => parseAndValidate(JSON.stringify(bad), MIGRATION_REVIEW), /source_quote/);
});

test("P02 hard: your v3 examples never copy the hard holdout", () => {
  const texts = (n) => new Set(load(n).map((r) => r.text));
  const hold = texts("hard_holdout.jsonl");
  for (const t of texts("fewshot_v3.jsonl")) assert.ok(!hold.has(t), `copied from holdout: ${t}`);
  for (const t of texts("hard_tune.jsonl")) assert.ok(!hold.has(t), t);
});
