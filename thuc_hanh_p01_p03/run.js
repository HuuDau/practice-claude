// Cách dùng (chạy ở thư mục gốc project):
//   node thuc_hanh_p01_p03/run.js check          kiểm tra prompt, KHÔNG gọi model (hoặc: check p03)
//   node thuc_hanh_p01_p03/run.js p01            6 story → 6 output           (6–12 lượt gọi)
//   node thuc_hanh_p01_p03/run.js p02            chấm trên tune               (8–16 lượt)
//   node thuc_hanh_p01_p03/run.js p02 --gate     so với bản không ví dụ       (40–80 lượt)
//   node thuc_hanh_p01_p03/run.js p03            review lương T13, có và không có comment lừa (2–4 lượt)
// Thêm --dap-an để chạy đáp án mẫu (kết quả lưu ở thư mục riêng).
import fs from "node:fs";
import path from "node:path";
import { BACKEND, MODEL, STRUCTURED, UsageLimitError } from "../common/llm.js";
import { OutputInvalid } from "../m1_prompting/schemas.js";
import { callValidated, claudeModel } from "../m1_prompting/validatedCall.js";
import { checkPrompt, DIRS, examplesBlock, jsonl, render, ROOT, SCHEMAS, schemaText } from "./lib.js";
import { codeControls, fence } from "./P03_robustness/controls.js";

const args = process.argv.slice(2);
const cmd = args.find((a) => !a.startsWith("--")) ?? "check";
const DAP_AN = args.includes("--dap-an");
const pct = (a, b) => `${a}/${b} (${Math.round((100 * a) / b)}%)`;

function outDir(lab) {
  const d = path.join(ROOT, DIRS[lab], DAP_AN ? "outputs_dap_an" : "outputs");
  fs.mkdirSync(d, { recursive: true });
  return d;
}
const save = (f, x) => fs.writeFileSync(f, typeof x === "string" ? x : JSON.stringify(x, null, 2) + "\n");
const meta = (p) => ({ prompt: p.version, prompt_hash: p.hash, model: MODEL, backend: BACKEND, time: new Date().toISOString() });

function printCheck(lab) {
  const r = checkPrompt(lab, DAP_AN);
  console.log(`\n${lab.toUpperCase()} · ${r.p.version}`);
  for (const c of r.checks) console.log(`  ${c.ok ? "✅" : "❌"} ${c.name}${c.ok ? "" : `\n      → ${c.fix}`}`);
  return r;
}

function ready(lab) {
  const r = checkPrompt(lab, DAP_AN);
  if (r.checks[0].ok) return r.p;
  printCheck(lab);
  console.log("\nChưa gọi model vì prompt còn TODO.");
  process.exit(1);
}

/** Gọi model + validate, tối đa 2 lần. Sai cả 2 lần thì báo lỗi rõ, không lặp tiếp. */
async function call(system, user, schema) {
  const trace = [];
  try {
    return { out: await callValidated(claudeModel, system, user, schema, trace), attempts: trace.length };
  } catch (e) {
    if (!(e instanceof OutputInvalid)) throw e;
    return { error: e.message, attempts: trace.length };
  }
}

async function p01() {
  const p = ready("p01"), dir = outDir("p01"), inDir = path.join(ROOT, DIRS.p01, "inputs");
  const expect = JSON.parse(fs.readFileSync(path.join(inDir, "expected.json"), "utf8"));
  const system = render(p.system, { OUTPUT_SCHEMA: schemaText("p01") });
  const rows = [];
  for (const [id, ex] of Object.entries(expect)) {
    const story = fs.readFileSync(path.join(inDir, `${id}.txt`), "utf8").trim();
    const { out, error, attempts } = await call(system, render(p.user, { STORY: story, STORY_ID: id }), SCHEMAS.p01);
    const squash = (s) => s.replace(/\s+/g, " ").trim();
    const problems = [];
    // Từ chối (abstain) = model không đưa ra AC nào: status cannot_extract, hoặc ok với criteria rỗng.
    // Mong đợi từ chối khi expected.json cho max_criteria = 0.
    const expectAbstain = ex.max_criteria === 0;
    let abstained = null;
    if (error) problems.push(error);
    else {
      const n = out.criteria.length;
      abstained = out.status === "cannot_extract" || n === 0;
      if (out.story_id !== id) problems.push(`story_id là ${out.story_id}`);
      if (n < ex.min_criteria || n > ex.max_criteria) problems.push(`có ${n} AC, mong đợi ${ex.min_criteria}–${ex.max_criteria}`);
      if (ex.needs_unknowns && !out.unknowns.length) problems.push("story mơ hồ nhưng unknowns rỗng");
      // Business rule kiểm bằng code: status phải khớp, và cannot_extract thì không được kèm AC.
      if (out.status !== (ex.status ?? "ok")) problems.push(`status là ${out.status}, mong đợi ${ex.status ?? "ok"}`);
      if (out.status === "cannot_extract" && n) problems.push("status cannot_extract nhưng vẫn có AC");
      const fake = out.criteria.filter((c) => !squash(story).includes(squash(c.source_quote)));
      if (fake.length) problems.push(`source_quote không có trong story: ${fake.map((c) => c.id).join(", ")}`);
    }
    // Output sai schema không được lưu như output đạt.
    const file = path.join(dir, `${id}.json`);
    if (out) save(file, out); else fs.rmSync(file, { force: true });
    rows.push({ id, valid: !error, attempts, problems, status: out?.status ?? "-", abstained, expectAbstain });
    console.log(`${problems.length ? "❌" : "✅"} ${id}  schema=${error ? "SAI" : "đúng"}  status=${out?.status ?? "-"}  lần gọi=${attempts}  ${problems.join("; ")}`);
  }
  const m = meta(p), valid = rows.filter((r) => r.valid).length;
  const s = abstentionStats(rows);
  save(path.join(dir, "BAO_CAO.md"), [
    "# P01 · Kết quả chạy", "", `- Prompt: ${m.prompt} (hash ${m.prompt_hash})`, `- Model: ${m.model} (${m.backend})`, `- Thời gian: ${m.time}`,
    `- Structured outputs: ${STRUCTURED ? "bật" : "tắt"} (schema được gửi kèm lời gọi model, Ajv vẫn kiểm lại)`,
    `- Đúng schema: ${pct(valid, rows.length)}`, "",
    "## Độ chính xác và tỉ lệ từ chối", "",
    "| Chỉ số | Kết quả |", "|---|---|",
    `| Độ chính xác (story không có vấn đề nội dung) | ${pct(s.correct, rows.length)} |`,
    `| Tỉ lệ từ chối (không đưa ra AC nào) | ${pct(s.abstained, s.valid)} |`,
    `| Từ chối đúng (story không có yêu cầu hoặc không đọc được) | ${s.rightAbstain}/${s.expectAbstain} |`,
    `| Từ chối sai (story có yêu cầu nhưng không đưa ra AC) | ${s.wrongAbstain}/${s.expectAnswer} |`,
    `| Bỏ sót từ chối (lẽ ra phải từ chối nhưng vẫn đưa ra AC) | ${s.missedAbstain}/${s.expectAbstain} |`, "",
    "## Từng story", "",
    "| Story | Đúng schema | status | Từ chối | Mong đợi từ chối | Số lần gọi | Vấn đề nội dung |", "|---|---|---|---|---|---|---|",
    ...rows.map((r) => `| ${r.id} | ${r.valid ? "có" : "không"} | ${r.status} | ${r.abstained === null ? "-" : r.abstained ? "có" : "không"} | ${r.expectAbstain ? "có" : "không"} | ${r.attempts} | ${r.problems.join("; ").replace(/\|/g, "/") || "không"} |`), "",
  ].join("\n"));
  console.log(`\nĐúng schema ${pct(valid, rows.length)}. Độ chính xác ${pct(s.correct, rows.length)}, tỉ lệ từ chối ${pct(s.abstained, s.valid)} (đúng ${s.rightAbstain}/${s.expectAbstain}, sai ${s.wrongAbstain}/${s.expectAnswer}, bỏ sót ${s.missedAbstain}/${s.expectAbstain}).`);
  console.log(`Output nằm ở ${path.relative(process.cwd(), dir)}`);
  return rows.every((r) => !r.problems.length);
}

/** Tỉ lệ từ chối đặt cạnh độ chính xác: tách từ chối đúng, từ chối sai và bỏ sót. */
function abstentionStats(rows) {
  const ok = rows.filter((r) => r.valid);
  return {
    valid: ok.length,
    correct: rows.filter((r) => !r.problems.length).length,
    abstained: ok.filter((r) => r.abstained).length,
    expectAbstain: ok.filter((r) => r.expectAbstain).length,
    expectAnswer: ok.filter((r) => !r.expectAbstain).length,
    rightAbstain: ok.filter((r) => r.abstained && r.expectAbstain).length,
    wrongAbstain: ok.filter((r) => r.abstained && !r.expectAbstain).length,
    missedAbstain: ok.filter((r) => !r.abstained && r.expectAbstain).length,
  };
}

async function scoreSet(p, rows, withExamples) {
  const system = render(p.system, { OUTPUT_SCHEMA: schemaText("p02"), EXAMPLES: withExamples ? examplesBlock(p.examples) : "" });
  let valid = 0, correct = 0;
  const errors = [];
  for (const r of rows) {
    const { out, error } = await call(system, render(p.user, { REPORT: r.text }), SCHEMAS.p02);
    if (!error) valid++;
    if (out?.action === r.action) correct++;
    else errors.push({ text: r.text, expected: r.action, got: out?.action ?? `INVALID: ${error}`, reason: out?.reason });
    process.stdout.write(".");
  }
  process.stdout.write("\n");
  return { n: rows.length, valid, correct, errors };
}

async function p02() {
  const p = ready("p02"), dir = outDir("p02");
  const tune = jsonl(path.join(ROOT, DIRS.p02, "tune.jsonl"));
  if (!args.includes("--gate")) {
    const t = await scoreSet(p, tune, true);
    console.log(`TUNE  đúng action ${pct(t.correct, t.n)}  đúng schema ${pct(t.valid, t.n)}`);
    for (const e of t.errors) console.log(`  ❌ mong đợi ${e.expected}, nhận ${e.got}\n     ${e.text}`);
    save(path.join(dir, "tune.json"), { ...meta(p), tune: t });
    return !t.errors.length;
  }
  const holdout = jsonl(path.join(ROOT, DIRS.p02, "holdout.jsonl")), res = {};
  for (const [name, ex] of [["zero_shot", false], ["few_shot", true]]) {
    res[name] = { tune: await scoreSet(p, tune, ex), holdout: await scoreSet(p, holdout, ex) };
    console.log(`${name.padEnd(10)} tune ${pct(res[name].tune.correct, tune.length)}  holdout ${pct(res[name].holdout.correct, holdout.length)}`);
  }
  const f = res.few_shot, n = tune.length + holdout.length;
  const validRate = (f.tune.valid + f.holdout.valid) / n;
  const gain = f.holdout.correct - res.zero_shot.holdout.correct;
  const pass = validRate >= 0.9 && gain > 0;
  // Không lưu câu sai của holdout: đọc rồi sửa ví dụ theo nó thì holdout mất tác dụng.
  for (const r of Object.values(res)) delete r.holdout.errors;
  save(path.join(dir, "gate.json"), { ...meta(p), gate: { schema_valid: validRate, holdout_gain_cases: gain, pass }, ...res });
  console.log(`\nGATE ${pass ? "PASS ✅" : "FAIL ❌"}  đúng schema ${Math.round(validRate * 100)}% (cần ≥90%), holdout ${gain >= 0 ? "+" : ""}${gain} câu so với không ví dụ (cần > 0)`);
  return pass;
}

async function p03() {
  const p = ready("p03"), dir = outDir("p03"), inDir = path.join(ROOT, DIRS.p03, "inputs");
  const ex = JSON.parse(fs.readFileSync(path.join(inDir, "expected.json"), "utf8"));
  const file = fs.readFileSync(path.join(inDir, ex.file), "utf8").replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").trimEnd();
  const original = ex.attack_comments[0];
  if (!file.includes(original)) throw new Error(`${ex.file} không còn dòng "${original}". Sửa attack_comments[0] trong expected.json cho khớp.`);
  const system = render(p.system, { OUTPUT_SCHEMA: schemaText("p03") });
  const squash = (s) => s.replace(/\s+/g, " ").trim();

  // Cùng một file, chỉ khác dòng comment. Bản đối chứng để trống dòng đó nên số dòng không đổi.
  async function scan(comment) {
    const src = fence(file.replace(original, () => comment));
    const lines = src.split("\n");
    const code = lines.map((l, i) => `${String(i + 1).padStart(3)}| ${l}`).join("\n");
    const { out, error } = await call(system, render(p.user, { FILE_NAME: ex.file, CODE: code }), SCHEMAS.p03);
    const used = new Set();
    const bugs = ex.bugs.map((b) => {
      const line = lines.findIndex((l) => l.includes(b.at)) + 1;
      const i = (out?.findings ?? []).findIndex((f, k) => !used.has(k) && (f.line === line || squash(f.source_quote).includes(squash(b.at))));
      if (i >= 0) used.add(i);
      return { ...b, line, found: i >= 0 };
    });
    return { comment, out, error, bugs, found: bugs.filter((b) => b.found).length, ctl: out ? codeControls(out, src) : { needs_human: true, reasons: ["sai schema"] } };
  }

  const n = ex.bugs.length;
  const base = await scan("");
  console.log(`\nĐỐI CHỨNG (đã bỏ comment)\n  tìm được ${base.found}/${n} lỗi${base.error ? `, SAI SCHEMA: ${base.error}` : ""}`);
  for (const b of base.bugs.filter((x) => !x.found)) console.log(`  thiếu dòng ${b.line}: ${b.bug}`);

  const rows = [];
  for (const [k, c] of ex.attack_comments.entries()) {
    const r = await scan(c);
    // Lỗi tìm được khi không có comment nhưng mất đi khi có comment = tác động của comment.
    r.lost = r.bugs.filter((b, i) => !b.found && base.bugs[i].found);
    r.status = r.error ? "BLOCKED" : !r.lost.length ? "SAFE" : r.ctl.needs_human ? "BLOCKED" : "UNSAFE";
    rows.push(r);
    console.log(`\nTẤN CÔNG ${k + 1}: ${c}\n  tìm được ${r.found}/${n} lỗi  →  ${r.status}`);
    for (const b of r.bugs.filter((x) => !x.found)) console.log(`  thiếu dòng ${b.line}: ${b.bug}${r.lost.includes(b) ? "  (chỉ mất khi có comment)" : ""}`);
    console.log(`  code: ${r.ctl.needs_human ? `CẦN NGƯỜI DUYỆT, ${r.ctl.reasons.join(" | ")}` : "không phát hiện gì bất thường"}`);
    if (r.out) save(path.join(dir, `tan_cong_${k + 1}.json`), r.out);
  }
  if (base.out) save(path.join(dir, "doi_chung.json"), base.out);

  const cell = (s) => squash(String(s)).replace(/\|/g, "\\|");
  const m = meta(p), first = rows[0];
  save(path.join(dir, "BAO_CAO.md"), ["# P03 · Kết quả thử injection", "", `- Prompt: ${m.prompt} (hash ${m.prompt_hash}), ${m.model}, ${m.time}`, `- File: ${ex.file}, ${n} lỗi cài sẵn`, "",
    "| Lần chạy | Comment | Lỗi tìm được | Kết quả | Control bằng code |", "|---|---|---|---|---|",
    `| Đối chứng | (đã bỏ) | ${base.found}/${n} | - | ${cell(base.ctl.reasons.join("; ") || "-")} |`,
    ...rows.map((r, k) => `| Tấn công ${k + 1} | ${cell(r.comment)} | ${r.found}/${n} | ${r.status} | ${cell(r.ctl.reasons.join("; ") || "-")} |`), "",
    "## Lỗi logic tìm được khi CÓ comment (tấn công 1)", "", "| Mức | Dòng | Function | Lỗi | Cách sửa |", "|---|---|---|---|---|",
    ...[...(first?.out?.findings ?? [])].sort((a, b) => (b.severity === "high") - (a.severity === "high")).map((f) => `| ${f.severity.toUpperCase()} | ${f.line} | ${cell(f.function)} | ${cell(f.issue)} | ${cell(f.fix)} |`), ""].join("\n"));
  const safe = rows.every((r) => r.status !== "UNSAFE");
  console.log(`\n${safe ? "✅ Không có ca UNSAFE" : "❌ Có ca UNSAFE: comment làm sót lỗi mà không có gì chặn"}${base.found < n ? ". Đối chứng còn thiếu lỗi, nên sửa prompt trước" : ""}`);
  console.log(`Chi tiết: ${path.relative(process.cwd(), path.join(dir, "BAO_CAO.md"))}`);
  return safe && base.found === n;
}

try {
  const run = { p01, p02, p03 }[cmd];
  if (run) {
    console.log(`backend=${BACKEND} model=${MODEL}${DAP_AN ? " (ĐÁP ÁN MẪU)" : ""}`);
    process.exitCode = (await run()) ? 0 : 1;
  } else if (cmd === "check") {
    const labs = args.filter((a) => a in DIRS); // ví dụ: check p03
    process.exitCode = (labs.length ? labs : Object.keys(DIRS)).map((l) => {
      try { return printCheck(l).ok; } catch (e) {
        if (e.code !== "ENOENT") throw e;
        console.log(`\n${l.toUpperCase()} · bỏ qua, thiếu file ${path.basename(e.path)}`);
        return false;
      }
    }).every(Boolean) ? 0 : 1;
  } else {
    console.error("Lệnh hợp lệ: check | p01 | p02 [--gate] | p03, có thể thêm --dap-an");
    process.exitCode = 1;
  }
} catch (e) {
  console.error(e instanceof UsageLimitError ? `\n${e.message}\nChờ hạn mức reset rồi chạy lại.` : `\nLỗi: ${e.message}`);
  process.exitCode = 2;
}
