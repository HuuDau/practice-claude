// Offline tests for the Claude Code backend, using a fake `claude` binary.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const FAKE = fileURLToPath(new URL("../tools/fake-claude.js", import.meta.url));
const env = (extra = {}) => ({ ...process.env, ANTHROPIC_API_KEY: "", LLM_BACKEND: "claude-code", CLAUDE_BIN: FAKE, ...extra });
const root = fileURLToPath(new URL("../", import.meta.url));
// Returns stdout+stderr; the eval exits 1 on GATE FAIL, which is fine for these tests.
const run = (script, args = [], extra = {}) => {
  const r = spawnSync(process.execPath, [script, ...args], { cwd: root, env: env(extra), encoding: "utf8" });
  return r.stdout + r.stderr;
};

test("flattenMessages replays a retry as a transcript", async () => {
  const { flattenMessages } = await import("../common/llm.js");
  assert.equal(flattenMessages([{ role: "user", content: "hi" }]), "hi");
  const t = flattenMessages([
    { role: "user", content: "classify" },
    { role: "assistant", content: "oops" },
    { role: "user", content: "<validation_error>x</validation_error>" },
  ]);
  assert.match(t, /<turn role="assistant">\noops/);
  assert.ok(t.endsWith("<validation_error>x</validation_error>"));
});

test("args disable tools and use our own system prompt", async () => {
  const { claudeArgs } = await import("../common/llm.js");
  const a = claudeArgs("/tmp/s.txt");
  assert.equal(a[a.indexOf("--tools") + 1], "");
  assert.equal(a[a.indexOf("--system-prompt-file") + 1], "/tmp/s.txt");
  assert.ok(a.includes("-p"));
});

test("structured outputs: schema goes to the CLI as --json-schema, unsupported keywords stripped", async () => {
  const { claudeArgs, apiSchema } = await import("../common/llm.js");
  const { ACCEPTANCE_CRITERIA } = await import("../thuc_hanh_p01_p03/schemas.js");
  const strict = await apiSchema(ACCEPTANCE_CRITERIA);
  const text = JSON.stringify(strict);
  assert.doesNotMatch(text, /"minLength"|"maxItems"/); // the API cannot enforce these; Ajv still checks them
  assert.deepEqual(strict.properties.status.enum, ["ok", "cannot_extract"]);
  const a = claudeArgs("/tmp/s.txt", strict);
  assert.deepEqual(JSON.parse(a[a.indexOf("--json-schema") + 1]), strict);
  assert.ok(!claudeArgs("/tmp/s.txt").includes("--json-schema"));
});

test("structured outputs: the CLI's structured_output field wins over result text", async () => {
  const { parseClaudeOutput } = await import("../common/llm.js");
  assert.equal(parseClaudeOutput('{"is_error":false,"result":"{\\"n\\":7}","structured_output":{"n":7}}'), '{"n":7}');
});

test("escape hatch: cannot_extract is a valid P01 output, unknown status is rejected", async () => {
  const { ACCEPTANCE_CRITERIA } = await import("../thuc_hanh_p01_p03/schemas.js");
  const { parseAndValidate } = await import("../m1_prompting/schemas.js");
  const out = { status: "cannot_extract", story_id: "US-206", criteria: [], unknowns: ["Input là log lỗi, không phải user story."] };
  assert.equal(parseAndValidate(JSON.stringify(out), ACCEPTANCE_CRITERIA).status, "cannot_extract");
  assert.throws(() => parseAndValidate(JSON.stringify({ ...out, status: "maybe" }), ACCEPTANCE_CRITERIA));
});

test("usage-limit and auth errors are reported clearly", async () => {
  const { parseClaudeOutput, UsageLimitError } = await import("../common/llm.js");
  assert.throws(() => parseClaudeOutput('{"is_error":true,"result":"Claude usage limit reached"}'), UsageLimitError);
  assert.throws(() => parseClaudeOutput('{"is_error":true,"result":"Authentication error"}'), /not signed in/);
  assert.equal(parseClaudeOutput('{"is_error":false,"result":"ok"}'), "ok");
});

test("end-to-end: quick eval runs through the claude CLI", () => {
  const out = run("m1_prompting/runEval.js", ["--quick"]);
  assert.match(out, /backend=claude-code model=sonnet \(quick/);
  assert.match(out, /GATE (PASS|FAIL)/);
});

test("end-to-end: retry after validation error goes through the CLI", () => {
  const out = run("m1_prompting/extractDemo.js");
  assert.match(out, /US-103/);
  const ev = run("m1_prompting/runEval.js", ["--quick"], { FAKE_MODE: "retry" });
  assert.match(ev, /valid=100%/); // second attempt (with the error in the transcript) is valid
});

test("end-to-end: usage limit stops with a clear message", () => {
  assert.match(run("m1_prompting/extractDemo.js", [], { FAKE_MODE: "limit" }), /UsageLimitError: Claude plan usage limit/);
});

test("end-to-end: P01 dev track runs with the practice prompt and the reference prompt", () => {
  // Do not check the version: migrateJava.js is the learner's practice file and changes all the time.
  const v1 = run("m1_prompting/migrateDemo.js");
  assert.match(v1, /prompt=migrate_java@\S+/);
  assert.match(v1, /== TokenUtil\.java/);
  assert.match(v1, /Saved -> /);          // the run finished
  assert.doesNotMatch(v1, /Error:/);      // and did not crash on the way
  const ref = run("m1_prompting/migrateDemo.js", [], { PROMPT_FILE: "_reference/migrateJava.v2.js" });
  assert.match(ref, /prompt=migrate_java@2\.0\.0-reference/);
  // numbered input lets even the fake reviewer get line numbers right
  assert.match(ref, /"lines_correct":"3\/3"/);
});

test("end-to-end: exam runs on the unseen holdout files", () => {
  const out = run("m1_prompting/migrateDemo.js", ["--exam"]);
  assert.match(out, /EXAM \(unseen files\)/);
  assert.match(out, /== PaymentScheduler\.java/);
  assert.match(out, /== CustomerRepositoryImpl\.java/);
  assert.match(out, /Saved -> .*exam_/);
  assert.doesNotMatch(out, /Error:/);
});

test("end-to-end: hard eval compares the newest version with v1", () => {
  const out = run("m1_prompting/runEval.js", ["--hard"]);
  assert.match(out, /HARD: team conventions/);
  assert.match(out, /classify_bug@3\.0\.0/);
  assert.match(out, /"compared":"classify_bug@3\.0\.0 vs classify_bug@1\.0\.0"/);
});
