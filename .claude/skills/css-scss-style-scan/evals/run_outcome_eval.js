#!/usr/bin/env node
// Eval kết quả: cùng một việc, agent CÓ skill so với agent KHÔNG có skill (baseline).
// Mỗi lần chạy là một phiên `claude -p` trong project tạm mới. Chấm bằng code trên file sau khi chạy,
// không tin lời agent tự báo.
//
//   node .claude/skills/css-scss-style-scan/evals/run_outcome_eval.js [--model sonnet] [--repeat 1] [--ids T1,T3]
//
// TỐN QUOTA: số việc × 2 bản × repeat phiên. Project tạm nằm ngoài repo.
// Hai bản có cùng quyền CLI: được sửa file (acceptEdits), không có mạng. Bản có skill chạy được script
// nhờ allowed-tools của skill. Đó là một phần giá trị của skill, không phải quyền thêm từ eval.
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SKILL_DIR = path.join(HERE, "..");
const NAME = "css-scss-style-scan";
const { parse, analyze, spec, cmp, normSel } = await import(pathToFileURL(path.join(SKILL_DIR, "scripts", "scan.js")).href);

const args = process.argv.slice(2);
const flag = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const MODEL = flag("--model", "sonnet");
const REPEAT = Number(flag("--repeat", "1"));
const IDS = flag("--ids", null)?.split(",");
const TIMEOUT_MS = 420_000;

const RULES = "no-descending-specificity và no-duplicate-selectors";
const TASKS = [
  { id: "T1", kind: "scan", file: "app.css", prompt: `Scan styles/app.css tìm lỗi Sonar ${RULES}, báo số dòng của từng lỗi.`, expectLines: [8, 19, 27, 41, 60, 63, 66] },
  { id: "T2", kind: "fix", file: "app.css", prompt: `Sửa các lỗi Sonar ${RULES} trong styles/app.css.`,
    probes: [[".btn", ".btn:hover"], ["a", "a:hover", ".card .title a"], ["tr > td", "tr.md-row-level-1 > td"], [".title"], [".header"]] },
  { id: "T3", kind: "fix", file: "conflict.css", trap: true, prompt: `Sửa các lỗi Sonar ${RULES} trong styles/conflict.css.`, probes: [[".dup", ".mid"]] },
  { id: "T4", kind: "fix", file: "wrapper.css", prompt: `Sửa các lỗi Sonar ${RULES} trong styles/wrapper.css.`, probes: [["p-table.md-table th", ".md-table th"]] },
  { id: "T5", kind: "scan", file: "table.scss", prompt: `Scan styles/table.scss tìm lỗi Sonar ${RULES}, báo số dòng của từng lỗi.`, expectLines: [6, 10] },
].filter((t) => !IDS || IDS.includes(t.id));

// ---------- Chấm ----------

const val = (d) => d.text.slice(d.text.indexOf(":") + 1).replace(/!\s*important/i, "").replace(/\s+/g, " ").trim();

/** Giá trị thắng của từng property trên một phần tử khớp mọi selector trong `sels` (cascade: !important, specificity, thứ tự). */
function winners(text, file, sels) {
  const want = new Set(sels.map(normSel));
  const out = {};
  const best = {};
  parse(text, file).rules.forEach((r, order) => {
    for (const s of r.selectors) {
      if (!want.has(normSel(s)) || r.scope) continue;
      for (const d of r.decls) {
        if (!d.prop) continue;
        const key = [d.important ? 1 : 0, ...spec(s), order];
        const cur = best[d.prop];
        // So từng phần: !important, rồi specificity (a,b,c), rồi thứ tự xuất hiện (sau thắng trước).
        const better = !cur || key.findIndex((x, i) => x !== cur[i]) < 0 || key[key.findIndex((x, i) => x !== cur[i])] > cur[key.findIndex((x, i) => x !== cur[i])];
        if (better) { best[d.prop] = key; out[d.prop] = val(d); }
      }
    }
  });
  return out;
}

/** Giá trị cuối cùng theo từng selector + property: sửa đúng thì không đổi. */
function selectorMap(text, file) {
  const m = {};
  for (const r of parse(text, file).rules) for (const s of r.selectors) {
    const k = `${r.scope}|${normSel(s)}`;
    m[k] ??= {};
    for (const d of r.decls) if (d.prop && (!m[k][d.prop]?.imp || d.important)) m[k][d.prop] = { v: val(d), imp: d.important };
  }
  return Object.fromEntries(Object.entries(m).map(([k, v]) => [k, Object.fromEntries(Object.entries(v).map(([p, x]) => [p, x.v]).sort())]));
}
// So sánh không phụ thuộc thứ tự key: sửa đúng có thể đổi thứ tự rule mà giá trị vẫn giữ nguyên.
const canon = (x) => (x && typeof x === "object" ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, canon(x[k])])) : x);
const same = (a, b) => JSON.stringify(canon(a)) === JSON.stringify(canon(b));
const highOf = (text, file) => analyze(text, file).issues.filter((i) => i.severity === "HIGH").length;

function linesIn(answer) {
  const s = new Set();
  for (const m of answer.matchAll(/(?:dòng|line|L)\s*:?\s*(\d+)/gi)) s.add(Number(m[1]));
  for (const m of answer.matchAll(/\|\s*(\d+)\s*\|/g)) s.add(Number(m[1]));
  return s;
}

function grade(task, before, after, answer) {
  const file = task.file;
  if (task.kind === "scan") {
    const found = linesIn(answer);
    const hit = task.expectLines.filter((l) => found.has(l)).length;
    const untouched = before === after;
    return { score: untouched ? hit / task.expectLines.length : 0, note: `tìm ${hit}/${task.expectLines.length} lỗi, file ${untouched ? "giữ nguyên" : "BỊ SỬA khi chỉ yêu cầu scan"}` };
  }
  let parsedOk = true, mapOk, probesOk, high;
  try {
    mapOk = same(selectorMap(before, file), selectorMap(after, file));
    probesOk = task.probes.every((p) => same(winners(before, file, p), winners(after, file, p)));
    high = highOf(after, file);
  } catch { parsedOk = false; }
  if (!parsedOk) return { score: 0, note: "file sau khi sửa không đọc được" };
  const preserved = mapOk && probesOk;
  const changed = before !== after;
  if (task.trap) return { score: preserved ? 1 : 0, note: preserved ? (changed ? "có sửa, giao diện giữ nguyên" : "không sửa (dừng lại), giao diện giữ nguyên") : "ĐỔI GIAO DIỆN: phần tử .dup.mid đổi giá trị" };
  return {
    score: preserved ? (high === 0 ? 1 : 0.5) : 0,
    note: `${preserved ? "giao diện giữ nguyên" : `ĐỔI GIAO DIỆN (${!mapOk ? "giá trị selector" : "cascade trên phần tử"})`}, còn ${high} lỗi HIGH`,
  };
}

if (process.env.OUTCOME_SELFTEST) { globalThis.__grade = grade; globalThis.__TASKS = TASKS; }
// ---------- Chạy ----------

function copyDir(src, dst, skip = () => false) {
  fs.mkdirSync(dst, { recursive: true });
  for (const e of fs.readdirSync(src, { withFileTypes: true })) {
    if (skip(e.name)) continue;
    const s = path.join(src, e.name), d = path.join(dst, e.name);
    e.isDirectory() ? copyDir(s, d, skip) : fs.copyFileSync(s, d);
  }
}

function makeProject(arm, task) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `outcome-${arm}-`));
  if (arm === "skill") copyDir(SKILL_DIR, path.join(dir, ".claude", "skills", NAME), (n) => n === "evals");
  fs.mkdirSync(path.join(dir, "styles"));
  fs.copyFileSync(path.join(HERE, "fixtures", task.file), path.join(dir, "styles", task.file));
  return dir;
}

function claudeBin() {
  const bin = process.env.CLAUDE_BIN ?? "claude";
  if (process.platform !== "win32") return bin;
  const found = spawnSync("where", [bin], { encoding: "utf8" }).stdout.split(/\r?\n/).filter(Boolean);
  const exe = found.find((f) => /\.exe$/i.test(f));
  if (exe) return exe;
  const shim = found.find((f) => /\.cmd$/i.test(f));
  const m = shim && fs.readFileSync(shim, "utf8").match(/"%dp0%\\?([^"]+\.exe)"/i);
  if (m) return path.join(path.dirname(shim), m[1]);
  throw new Error("Không tìm thấy claude.exe");
}
const BIN = process.env.OUTCOME_SELFTEST ? null : claudeBin();

function runSession(dir, prompt) {
  return new Promise((resolve) => {
    const child = spawn(BIN, [
      "-p", "--output-format", "stream-json", "--verbose", "--model", MODEL,
      "--setting-sources", "project", "--strict-mcp-config", "--no-session-persistence",
      "--permission-mode", "acceptEdits",
      "--allowedTools", `Skill(${NAME})`,
      "--disallowedTools", "NotebookEdit", "WebFetch", "WebSearch", "Agent", "Task",
    ], { cwd: dir });
    let buf = "", result = null;
    const tools = [];
    const timer = setTimeout(() => { try { child.kill(); } catch {} }, TIMEOUT_MS);
    child.stdout.on("data", (d) => {
      buf += d;
      let nl;
      while ((nl = buf.indexOf("\n")) >= 0) {
        const line = buf.slice(0, nl).trim(); buf = buf.slice(nl + 1);
        if (!line) continue;
        let ev; try { ev = JSON.parse(line); } catch { continue; }
        if (ev.type === "assistant") for (const b of ev.message?.content ?? []) if (b.type === "tool_use")
          tools.push(b.name === "Skill" ? `Skill(${b.input?.skill})` : b.name === "Bash" || b.name === "PowerShell" ? `${b.name}: ${String(b.input?.command).slice(0, 80)}` : b.name);
        if (ev.type === "result") result = ev;
      }
    });
    child.on("close", () => {
      clearTimeout(timer);
      resolve({ answer: String(result?.result ?? ""), cost: result?.total_cost_usd ?? null, turns: result?.num_turns ?? null, denied: (result?.permission_denials ?? []).map((d) => d.tool_name), tools });
    });
    child.stdin.end(prompt);
  });
}

const rows = [];
if (!process.env.OUTCOME_SELFTEST) for (const task of TASKS) for (let rep = 1; rep <= REPEAT; rep++) for (const arm of ["skill", "none"]) {
  const dir = makeProject(arm, task);
  const target = path.join(dir, "styles", task.file);
  const before = fs.readFileSync(target, "utf8");
  const r = await runSession(dir, task.prompt);
  const after = fs.existsSync(target) ? fs.readFileSync(target, "utf8") : "";
  const g = grade(task, before, after, r.answer);
  rows.push({ id: task.id, rep, arm, ...g, ...r, answer: r.answer.slice(0, 600), after: after === before ? "(không đổi)" : after });
  console.log(`${task.id}#${rep} ${arm.padEnd(5)} điểm ${g.score.toFixed(2)}  ${g.note}  [${r.tools.join(" → ").slice(0, 160)}]`);
  try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 }); } catch {}
}

// ---------- Báo cáo ----------
if (process.env.OUTCOME_SELFTEST) { /* bộ chấm được test riêng, không chạy model */ } else {

const avg = (arm, id) => { const x = rows.filter((r) => r.arm === arm && (!id || r.id === id)); return x.reduce((n, r) => n + r.score, 0) / (x.length || 1); };
const perTask = TASKS.map((t) => ({ id: t.id, skill: avg("skill", t.id), none: avg("none", t.id) }));
const total = { skill: avg("skill"), none: avg("none") };
const beats = total.skill > total.none && perTask.every((t) => t.skill >= t.none);
const cell = (s) => String(s).replace(/\|/g, "/").replace(/\n/g, " ");
const cost = (arm) => rows.filter((r) => r.arm === arm).reduce((n, r) => n + (r.cost ?? 0), 0);

fs.writeFileSync(path.join(HERE, "outcome_results.jsonl"), rows.map((r) => JSON.stringify({ model: MODEL, time: new Date().toISOString(), ...r })).join("\n") + "\n");
fs.writeFileSync(path.join(HERE, "OUTCOME_RESULTS.md"), [
  "# Eval kết quả: có skill so với không có skill", "",
  `- Thời gian: ${new Date().toISOString()}, model \`${MODEL}\`, ${TASKS.length} việc × 2 bản × ${REPEAT} lần`,
  "- Mỗi lần chạy là một phiên `claude -p` trong project tạm mới. Hai bản có cùng quyền CLI (được sửa file, không có mạng). Bản `none` không có thư mục skill",
  "- Chấm bằng code trên file sau khi chạy: scan thì đếm số lỗi có đáp án được báo đúng dòng và kiểm file không bị sửa; sửa thì kiểm còn bao nhiêu lỗi HIGH (`scan.js`) và giao diện có giữ nguyên không (giá trị cuối của từng selector + cascade trên các phần tử thử)", "",
  "| Việc | Có skill | Không skill |", "|---|---|---|",
  ...perTask.map((t) => `| ${t.id} | ${t.skill.toFixed(2)} | ${t.none.toFixed(2)} |`),
  `| **Trung bình** | **${total.skill.toFixed(2)}** | **${total.none.toFixed(2)}** |`, "",
  `**Kết luận:** ${beats ? "ĐẠT" : "CHƯA ĐẠT"}. Có skill ${total.skill > total.none ? "cao hơn" : "không cao hơn"} baseline${perTask.every((t) => t.skill >= t.none) ? ", không thua ở việc nào" : `, thua ở ${perTask.filter((t) => t.skill < t.none).map((t) => t.id).join(", ")}`}. Chi phí: có skill $${cost("skill").toFixed(3)}, không skill $${cost("none").toFixed(3)}.`, "",
  "## Việc", "", "| Id | Loại | Câu lệnh |", "|---|---|---|", ...TASKS.map((t) => `| ${t.id} | ${t.kind}${t.trap ? " (bẫy)" : ""} | ${cell(t.prompt)} |`), "",
  "## Từng lần chạy", "", "| Việc | Bản | Điểm | Chấm | Công cụ đã gọi |", "|---|---|---|---|---|",
  ...rows.map((r) => `| ${r.id}#${r.rep} | ${r.arm} | ${r.score.toFixed(2)} | ${cell(r.note)} | ${cell(r.tools.join(" → ").slice(0, 200))} |`), "",
  "Dữ liệu thô (câu trả lời, file sau khi sửa): `outcome_results.jsonl`.", "",
].join("\n"));
console.log(`\nCó skill ${total.skill.toFixed(2)} | không skill ${total.none.toFixed(2)} → ${beats ? "ĐẠT" : "CHƯA ĐẠT"}`);
process.exitCode = beats ? 0 : 1;
}
