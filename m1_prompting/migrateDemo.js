// P01 practice (developer track): Java 8 → Java 21 migration review.
// Usage:  npm run m1:migrate            (3 files ≈ 3–6 calls)
// Uses the prompt in prompts/migrateJava.js, or another one:  $env:PROMPT_FILE="_reference/migrateJava.v2.js"
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { BACKEND, MODEL, stamp } from "../common/llm.js";
import { scoreFile } from "./migrateScore.js";
import { MIGRATION_REVIEW, OutputInvalid } from "./schemas.js";
import { callValidated, claudeModel } from "./validatedCall.js";

const HERE = new URL("./", import.meta.url);
// --exam: run on files you have never tuned the prompt on (holdout), to check it generalises.
const EXAM = process.argv.includes("--exam");
const DIR = new URL(EXAM ? "data/java8_exam/" : "data/java8/", HERE);
const prompt = await import(new URL(`prompts/${process.env.PROMPT_FILE ?? "migrateJava.js"}`, HERE));
const expected = JSON.parse(fs.readFileSync(new URL("expected.json", DIR), "utf8"));

console.log(`prompt=${prompt.VERSION} backend=${BACKEND} model=${MODEL}${EXAM ? " · EXAM (unseen files)" : ""}\n`);
const report = { prompt: prompt.VERSION, backend: BACKEND, model: MODEL, time: new Date().toISOString(), files: {} };

for (const file of Object.keys(expected).filter((k) => k.endsWith(".java"))) {
  const code = fs.readFileSync(new URL(file, DIR), "utf8");
  const trace = [];
  try {
    const out = await callValidated(claudeModel, prompt.SYSTEM, prompt.userTurn(code, file), MIGRATION_REVIEW, trace);
    const score = scoreFile(code, out, expected[file]);
    report.files[file] = { attempts: trace.length, score, output: out };
    console.log(`== ${file}  attempts=${trace.length}`);
    for (const f of out.findings) console.log(`  ${f.id} L${f.line} [${f.risk}] ${f.issue}`);
    for (const u of out.unknowns) console.log(`  ? ${u}`);
    console.log("  SCORE", JSON.stringify(score), "\n");
  } catch (e) {
    if (!(e instanceof OutputInvalid)) throw e;
    report.files[file] = { attempts: trace.length, failed: e.message };
    console.log(`== ${file} FAILED VISIBLY: ${e.message}\n`);
  }
}

const dir = new URL("results/", HERE);
fs.mkdirSync(dir, { recursive: true });
const out = new URL(`${EXAM ? "exam" : "migrate"}_${prompt.VERSION.replace(/[^\w.-]/g, "_")}_${stamp()}.json`, dir);
fs.writeFileSync(out, JSON.stringify(report, null, 2));
console.log(`Saved -> ${fileURLToPath(out)}`);
