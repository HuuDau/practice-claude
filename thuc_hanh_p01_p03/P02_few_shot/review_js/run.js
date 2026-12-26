// Cách dùng (đứng ở thư mục thuc_hanh_p01_p03):
//   node P02_few_shot/review_js/run.js             review 5 file demo, có ví dụ        (5–10 lượt gọi)
//   node P02_few_shot/review_js/run.js --so-sanh   so không ví dụ với có ví dụ         (10–20 lượt)
//   node P02_few_shot/review_js/run.js --check     kiểm tra ví dụ, KHÔNG gọi model
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { BACKEND, EFFORT_LEVELS, MODEL, UsageLimitError } from "../../../common/llm.js";
import { OutputInvalid, parseAndValidate } from "../../../m1_prompting/schemas.js";
import { callValidated } from "../../../m1_prompting/validatedCall.js";
import { callStats, escapeTag, loggedModel, promptHash, render, routeEffort } from "../../lib.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const read = (f) => fs.readFileSync(path.join(HERE, f), "utf8").replace(/^\uFEFF/, "").replace(/\r\n/g, "\n");
const strip = (s) => s.replace(/<!--[\s\S]*?-->/g, "").trim();
const squash = (s) => s.replace(/\s+/g, " ").trim();

const REVIEW = {
  type: "object",
  additionalProperties: false,
  required: ["findings"],
  properties: {
    findings: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["line", "severity", "category", "source_quote", "issue", "fix"],
        properties: {
          line: { type: "integer", minimum: 1 },
          severity: { enum: ["high", "medium"] },
          category: { enum: ["security", "bug", "style"] },
          source_quote: { type: "string", minLength: 3 },
          issue: { type: "string", minLength: 3 },
          fix: { type: "string", minLength: 3 },
        },
        // Luật "security phải là high" được chặn bằng code, không chỉ nhờ prompt.
        if: { properties: { category: { const: "security" } } },
        then: { properties: { severity: { const: "high" } } },
      },
    },
  },
};

const EXPECTED = JSON.parse(read("inputs/expected.json"));
const rawSystem = read("system.md");
const VERSION = rawSystem.match(/version:\s*([\w.@-]+)/)?.[1] ?? "chưa ghi version";
const SYSTEM = strip(rawSystem);
const USER = strip(read("user.md"));
const HASH = promptHash(SYSTEM, USER); // đổi một chữ trong system.md / user.md là đổi hash
const OUT = path.join(HERE, "outputs");
const ei = process.argv.indexOf("--effort");
const EFFORT = routeEffort("review_js", ei > 0 ? process.argv[ei + 1] : null);
if (EFFORT && !EFFORT_LEVELS.includes(EFFORT)) { console.error(`--effort phải là một trong: ${EFFORT_LEVELS.join(", ")}`); process.exit(1); }
const EXAMPLES = SYSTEM.match(/<examples>[\s\S]*<\/examples>/)?.[0] ?? ""; // ví dụ few-shot nằm ngay trong system.md

function checkExamples() {
  const outs = [...EXAMPLES.matchAll(/<output>([\s\S]*?)<\/output>/g)].map((m) => m[1]);
  const codes = [...EXAMPLES.matchAll(/<code file="[^"]*">\n([\s\S]*?)\n<\/code>/g)].map((m) => m[1].replace(/^\s*\d+\|\s?/gm, ""));
  const bad = [];
  if (outs.length < 3 || outs.length > 5) bad.push(`Cần 3–5 ví dụ, đang có ${outs.length}`);
  if (outs.length !== codes.length) bad.push("Mỗi <example> cần đúng một <code> và một <output>");
  const demo = Object.keys(EXPECTED).map((f) => squash(read(`inputs/${f}`)));
  outs.forEach((o, i) => {
    try {
      for (const f of parseAndValidate(o, REVIEW).findings)
        if (!squash(codes[i] ?? "").includes(squash(f.source_quote))) bad.push(`Ví dụ ${i + 1}: source_quote không có trong code`);
    } catch (e) { bad.push(`Ví dụ ${i + 1}: ${e.message}`); }
    if (codes[i] && demo.some((d) => d.includes(squash(codes[i])))) bad.push(`Ví dụ ${i + 1}: chép từ thư mục inputs/`);
  });
  return bad;
}

/** Một bug mong đợi được tính là tìm thấy khi Claude chỉ đúng dòng (hoặc trích đúng đoạn) và đúng loại. */
function grade(source, findings, expected) {
  const lineOf = (at) => source.slice(0, source.indexOf(at)).split("\n").length;
  const used = new Set();
  const rows = expected.map((e) => {
    const match = (f, i) => !used.has(i) &&
      (f.category === "security") === (e.category === "security") &&
      (f.line === lineOf(e.at) || squash(f.source_quote).includes(squash(e.at)));
    // Một dòng có thể có nhiều lỗi: ưu tiên mục cùng loại.
    let hit = findings.findIndex((f, i) => match(f, i) && f.category === e.category);
    if (hit < 0) hit = findings.findIndex(match);
    if (hit >= 0) used.add(hit);
    return { ...e, line: lineOf(e.at), found: hit >= 0, got: findings[hit]?.severity };
  });
  return {
    rows,
    extra: findings.filter((_, i) => !used.has(i)),
    fake: findings.filter((f) => !squash(source).includes(squash(f.source_quote))),
  };
}

async function review(withExamples) {
  const system = render(withExamples ? SYSTEM : SYSTEM.replace(EXAMPLES, ""), { OUTPUT_SCHEMA: JSON.stringify(REVIEW, null, 2) });
  // Mỗi lời gọi (kể cả retry) ghi vào outputs/calls.jsonl.
  const model = loggedModel({ logFile: path.join(OUT, "calls.jsonl"), template: withExamples ? "review_js/few_shot" : "review_js/zero_shot",
    version: VERSION, hash: HASH, effort: EFFORT, maxTokens: 4096, input: null });
  const files = [];
  for (const [name, expected] of Object.entries(EXPECTED)) {
    // Escape </code> nằm trong file, để file không tự đóng thẻ <code> rồi chèn chỉ thị ra ngoài.
    const source = escapeTag(read(`inputs/${name}`).trimEnd(), "code");
    model.ctx.input = name;
    const numbered = source.split("\n").map((l, i) => `${String(i + 1).padStart(3)}| ${l}`).join("\n");
    let findings = [], error = null;
    try {
      ({ findings } = await callValidated(model, system, render(USER, { FILE_NAME: name, CODE: numbered }), REVIEW));
    } catch (e) {
      if (!(e instanceof OutputInvalid)) throw e;
      error = e.message;
    }
    const g = grade(source, findings, expected);
    files.push({ name, error, findings, ...g });
    const found = g.rows.filter((r) => r.found).length;
    console.log(`${!error && found === g.rows.length && g.rows.every((r) => r.got === r.severity) && !g.fake.length ? "✅" : "❌"} ${name.padEnd(14)} tìm được ${found}/${g.rows.length} bug${error ? `  SAI SCHEMA: ${error}` : ""}`);
    if (!error) for (const r of g.rows) {
      if (!r.found) console.log(`     thiếu [${r.severity}] dòng ${r.line}: ${r.bug}`);
      else if (r.got !== r.severity) console.log(`     sai mức, mong đợi ${r.severity}, nhận ${r.got}, dòng ${r.line}: ${r.bug}`);
    }
    for (const f of g.fake) console.log(`     trích dẫn không có thật: ${f.source_quote}`);
  }
  const all = files.flatMap((f) => f.rows), total = all.length;
  const found = all.filter((r) => r.found).length, right = all.filter((r) => r.got === r.severity).length;
  const extra = files.reduce((n, f) => n + f.extra.length, 0);
  console.log(`   Tổng: tìm được ${found}/${total}, đúng cả mức ${right}/${total}, ${extra} mục ngoài đáp án (cần tự đọc)\n`);
  return { files, total, found, right, extra };
}

function report(r) {
  const c = callStats(path.join(OUT, "calls.jsonl"));
  const cell = (s) => squash(String(s)).replace(/\|/g, "\\|");
  const out = ["# Kết quả review JS", "", `- Prompt: ${VERSION} (hash ${HASH}), ${MODEL} (${BACKEND}), effort ${EFFORT ?? "mặc định"}, ${new Date().toISOString()}`,
    `- Lời gọi model: ${c.calls} (${c.invalid} sai schema), tổng ${Math.round(c.ms / 1000)} giây, chi phí ${c.cost_usd ? `$${c.cost_usd}` : "không đo được"}. Chi tiết: calls.jsonl`,
    `- Tìm được ${r.found}/${r.total} bug đã cài sẵn, đúng mức ${r.right}/${r.total}, ${r.extra} mục ngoài đáp án`, ""];
  for (const sev of ["high", "medium"]) {
    const rows = r.files.flatMap((f) => f.findings.filter((x) => x.severity === sev).map((x) => ({ file: f.name, ...x })));
    rows.sort((a, b) => (b.category === "security") - (a.category === "security"));
    out.push(`## ${sev.toUpperCase()} (${rows.length})`, "", "| File | Dòng | Loại | Lỗi | Cách sửa |", "|---|---|---|---|---|",
      ...rows.map((x) => `| ${x.file} | ${x.line} | ${x.category} | ${cell(x.issue)} | ${cell(x.fix)} |`), "");
  }
  for (const f of r.files.filter((x) => x.error)) out.push(`> ${f.name}: output sai schema, chưa có kết quả.`, "");
  return out.join("\n");
}

try {
  const bad = checkExamples();
  console.log(bad.length ? `❌ Ví dụ trong system.md\n   ${bad.join("\n   ")}` : "✅ system.md: ví dụ đúng schema, trích dẫn có thật");
  if (bad.length) process.exitCode = 1;
  else if (!process.argv.includes("--check")) {
    console.log(`backend=${BACKEND} model=${MODEL} prompt=${VERSION} hash=${HASH} effort=${EFFORT ?? "mặc định"}\n`);
    let zero;
    if (process.argv.includes("--so-sanh")) { console.log("--- KHÔNG có ví dụ (zero-shot)"); zero = await review(false); console.log("--- CÓ ví dụ (few-shot)"); }
    const few = await review(true);
    if (zero) console.log(`SO SÁNH  zero-shot ${zero.right}/${zero.total}  →  few-shot ${few.right}/${few.total}  (đúng bug và đúng mức)`);
    const dir = OUT;
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, "BAO_CAO.md"), report(few));
    for (const f of few.files) {
      const file = path.join(dir, f.name.replace(/\.js$/, ".json"));
      // Output sai schema không được lưu như output đạt.
      if (f.error) fs.rmSync(file, { force: true }); else fs.writeFileSync(file, JSON.stringify({ findings: f.findings }, null, 2) + "\n");
    }
    if (zero) fs.writeFileSync(path.join(dir, "so_sanh.json"), JSON.stringify({ prompt: VERSION, prompt_hash: HASH, model: MODEL, effort: EFFORT ?? "mặc định", calls: callStats(path.join(dir, "calls.jsonl")), zero_shot: zero, few_shot: few }, null, 2));
    console.log("Danh sách bug theo HIGH / MEDIUM: P02_few_shot/review_js/outputs/BAO_CAO.md");
    process.exitCode = few.right === few.total ? 0 : 1;
  }
} catch (e) {
  console.error(e instanceof UsageLimitError ? `\n${e.message}\nChờ hạn mức reset rồi chạy lại.` : `\nLỗi: ${e.message}`);
  process.exitCode = 2;
}
