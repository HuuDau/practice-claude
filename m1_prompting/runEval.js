// P02 + gateway: compare prompt versions on a fixed eval set and an unchanged holdout set.
// Usage: npm run m1:eval              full run (every version x 40 reports)
//        npm run m1:eval -- --hard    the team-convention set (data/TRIAGE_POLICY.md), 8 + 8 reports
//        npm run m1:eval -- --quick   first 8 reports of each set (≈ 32 calls), for fast practice loops
// Gate:  schema-valid >= 90% on eval set AND v2 accuracy > v1 accuracy on holdout.
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { BACKEND, MODEL, readJsonl, stamp, UsageLimitError } from "../common/llm.js";
import { PROMPTS, userTurn } from "./prompts/classifyBug.js";
import { BUG_CLASSIFICATION, OutputInvalid } from "./schemas.js";
import { callValidated, claudeModel } from "./validatedCall.js";

const HERE = new URL("./", import.meta.url);
const SCHEMA_VALID_THRESHOLD = 0.9; // team-defined

export const load = (name) => readJsonl(new URL(`data/${name}`, HERE));

export async function score(version, rows, model = claudeModel) {
  let valid = 0, correct = 0, firstTryValid = 0;
  const errors = [];
  for (const r of rows) {
    const trace = [];
    try {
      const out = await callValidated(model, PROMPTS[version], userTurn(r.text), BUG_CLASSIFICATION, trace);
      valid++;
      if (trace[0].status === "valid") firstTryValid++;
      if (out.label === r.label) correct++;
      else errors.push({ text: r.text, expected: r.label, got: out.label });
    } catch (e) {
      if (!(e instanceof OutputInvalid)) throw e;
      errors.push({ text: r.text, expected: r.label, got: `INVALID: ${e.message}` }); // fail visibly
    }
    process.stdout.write(".");
  }
  process.stdout.write("\n");
  const n = rows.length;
  return { version, n, schema_valid: valid / n, first_try_schema_valid: firstTryValid / n, accuracy: correct / n, errors };
}

async function main() {
  const quick = process.argv.includes("--quick");
  const hard = process.argv.includes("--hard");
  const take = (rows) => (quick ? rows.slice(0, 8) : rows);
  const evalSet = hard ? load("hard_tune.jsonl") : take(load("eval_set.jsonl"));
  const holdout = hard ? load("hard_holdout.jsonl") : take(load("holdout.jsonl"));
  console.log(`backend=${BACKEND} model=${MODEL}${hard ? " (HARD: team conventions)" : quick ? " (quick: 8+8 reports)" : ""}`);
  const report = { backend: BACKEND, model: MODEL, quick, hard, time: new Date().toISOString(), eval: {}, holdout: {} };
  const pct = (x) => `${Math.round(x * 100)}%`;
  for (const v of Object.keys(PROMPTS)) {
    report.eval[v] = await score(v, evalSet);
    report.holdout[v] = await score(v, holdout);
    console.log(`${v.padEnd(22)} eval acc=${pct(report.eval[v].accuracy)} valid=${pct(report.eval[v].schema_valid)} | holdout acc=${pct(report.holdout[v].accuracy)}`);
  }
  // Gate: the newest version must beat the baseline (v1) on the holdout.
  const versions = Object.keys(PROMPTS);
  const base = versions[0], next = versions.at(-1);
  const gate = {
    schema_valid_ok: report.eval[next].schema_valid >= SCHEMA_VALID_THRESHOLD,
    holdout_gain: report.holdout[next].accuracy - report.holdout[base].accuracy,
  };
  gate.compared = `${next} vs ${base}`;
  gate.pass = gate.schema_valid_ok && gate.holdout_gain > 0;
  report.gate = gate;
  const dir = new URL("results/", HERE);
  fs.mkdirSync(dir, { recursive: true });
  const out = new URL(`eval_${hard ? "hard_" : ""}${stamp()}.json`, dir);
  fs.writeFileSync(out, JSON.stringify(report, null, 2));
  console.log(`\nGATE ${gate.pass ? "PASS" : "FAIL"}: ${JSON.stringify(gate)} → ${fileURLToPath(out)}`);
  process.exitCode = gate.pass ? 0 : 1;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    await main();
  } catch (e) {
    if (!(e instanceof UsageLimitError)) throw e;
    console.error(`\n${e.message}\nStopped. Try again after the limit resets, or use --quick for a smaller run.`);
    process.exitCode = 2;
  }
}
