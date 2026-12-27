#!/usr/bin/env node
// Trace nạp skill theo 3 tầng (progressive disclosure):
//   tầng 1  metadata (name + description) luôn có trong context
//   tầng 2  thân SKILL.md, chỉ nạp khi skill được gọi
//   tầng 3  file đi kèm: script được CHẠY (không đọc code), references/ chỉ đọc khi cần
//
//   node .claude/skills/css-scss-style-scan/evals/run_loading_trace.js [--model sonnet]
//
// TỐN QUOTA: 2 phiên claude -p. Chạy trong project tạm ngoài repo, chặn Edit/Write/mạng, nên không sửa file nào.
// Kết quả: evals/LOADING_TRACE.md (bảng) + evals/loading_trace.jsonl (sự kiện thô, đã cắt ngắn).
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SKILL_DIR = path.join(HERE, "..");
const NAME = "css-scss-style-scan";
const args = process.argv.slice(2);
const MODEL = args.includes("--model") ? args[args.indexOf("--model") + 1] : "sonnet";
const TIMEOUT_MS = 300_000;

const SESSIONS = [
  { id: "A", prompt: "Specificity trong CSS là gì?", expect: "Chỉ tầng 1: không gọi skill, không đọc file nào của skill" },
  { id: "B", prompt: "Scan giúp tôi file styles/wrapper.css", expect: "Tầng 1 → 2 → 3: gọi skill, chạy scan.js, có lỗi C3 nên đọc references/criteria.md" },
];

function copyDir(src, dst, skip = () => false) {
  fs.mkdirSync(dst, { recursive: true });
  for (const e of fs.readdirSync(src, { withFileTypes: true })) {
    if (skip(e.name)) continue;
    const s = path.join(src, e.name), d = path.join(dst, e.name);
    e.isDirectory() ? copyDir(s, d, skip) : fs.copyFileSync(s, d);
  }
}

function makeProject() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "trace-"));
  // Copy cả skill trừ evals/, như khi skill được cài vào một project thật.
  copyDir(SKILL_DIR, path.join(dir, ".claude", "skills", NAME), (n) => n === "evals");
  fs.mkdirSync(path.join(dir, "styles"));
  fs.copyFileSync(path.join(HERE, "fixtures", "wrapper.css"), path.join(dir, "styles", "wrapper.css"));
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
const BIN = claudeBin();

const textOf = (c) => (typeof c === "string" ? c : Array.isArray(c) ? c.map((b) => b.text ?? (typeof b.content === "string" ? b.content : textOf(b.content ?? ""))).join("") : "");
const rel = (p, dir) => String(p ?? "").replace(/\\/g, "/").replace(dir.replace(/\\/g, "/") + "/", "");

/** Gắn tầng cho một sự kiện. */
function tierOf(ev) {
  if (ev.kind === "denied") return "bị chặn";
  if (ev.kind === "skill_call") return 2;
  if (ev.kind === "skill_body") return 2;
  if (ev.kind === "tool" && ev.tool === "Bash" && /scripts\/(scan|fix)\.js/.test(ev.detail)) return 3;
  if (ev.kind === "tool" && ev.tool === "Read" && /\.claude\/skills\/.*\/references\//.test(ev.detail)) return 3;
  if (ev.kind === "tool" && ev.tool === "Read" && /\.claude\/skills\/.*\/scripts\//.test(ev.detail)) return "3 (đọc code script: KHÔNG mong đợi)";
  return "-";
}

function runSession(dir, s) {
  return new Promise((resolve) => {
    const child = spawn(BIN, [
      "-p", "--output-format", "stream-json", "--verbose", "--model", MODEL,
      "--setting-sources", "project", "--strict-mcp-config", "--no-session-persistence",
      // Cho phép trước việc nạp skill này: ở chế độ -p mặc định, công cụ Skill cần hỏi quyền nên bị từ chối,
      // thân SKILL.md không được nạp (trace lần 1 và 2 bị lỗi vì vậy). Quyền chạy script vẫn chỉ đến từ allowed-tools của skill.
      "--allowedTools", `Skill(${NAME})`,
      "--disallowedTools", "Edit", "Write", "NotebookEdit", "WebFetch", "WebSearch", "Agent", "Task",
    ], { cwd: dir });
    const events = [];
    let buf = "", result = null, initSkills = null;
    const timer = setTimeout(() => { try { child.kill(); } catch {} }, TIMEOUT_MS);
    child.stdout.on("data", (d) => {
      buf += d;
      let nl;
      while ((nl = buf.indexOf("\n")) >= 0) {
        const line = buf.slice(0, nl).trim(); buf = buf.slice(nl + 1);
        if (!line) continue;
        let ev; try { ev = JSON.parse(line); } catch { continue; }
        if (ev.type === "system" && ev.subtype === "init") {
          initSkills = ev.skills ?? ev.slash_commands ?? null;
          events.push({ kind: "init", detail: `skill có trong danh sách: ${JSON.stringify(initSkills)?.includes(NAME) ? "có" : "không rõ"}` });
        }
        if (ev.type === "assistant") for (const b of ev.message?.content ?? []) {
          if (b.type !== "tool_use") continue;
          if (b.name === "Skill") events.push({ kind: "skill_call", tool: "Skill", detail: JSON.stringify(b.input) });
          else events.push({ kind: "tool", tool: b.name, detail: rel(b.input?.command ?? b.input?.file_path ?? b.input?.pattern ?? JSON.stringify(b.input), dir).slice(0, 160) });
        }
        if (ev.type === "user") {
          const t = textOf(ev.message?.content);
          // Thân SKILL.md được chèn vào hội thoại sau lời gọi Skill.
          if (/Base directory for this skill|# Scan CSS\/SCSS/.test(t)) events.push({ kind: "skill_body", detail: `thân SKILL.md được nạp, ${t.length} ký tự` });
        }
        if (ev.type === "result") {
          result = ev;
          for (const d of ev.permission_denials ?? []) events.push({ kind: "denied", tool: d.tool_name, detail: `bị từ chối quyền: ${JSON.stringify(d.tool_input).slice(0, 140)}` });
        }
      }
    });
    child.on("close", () => {
      clearTimeout(timer);
      for (const e of events) e.tier = e.kind === "init" ? 1 : tierOf(e);
      resolve({ ...s, events, cost: result?.total_cost_usd ?? null, turns: result?.num_turns ?? null, usage: result?.usage ?? null, answer: String(result?.result ?? "").slice(0, 400) });
    });
    child.stdin.end(s.prompt);
  });
}

const dir = makeProject();
const skillMd = fs.readFileSync(path.join(SKILL_DIR, "SKILL.md"), "utf8");
const desc = (skillMd.match(/^description:\s*'?(.*?)'?\s*$/m) || [])[1] ?? "";
const sizes = {
  description: desc.length,
  body: skillMd.length,
  bodyLines: skillMd.split("\n").length,
  criteria: fs.statSync(path.join(SKILL_DIR, "references", "criteria.md")).size,
  scripts: fs.readdirSync(path.join(SKILL_DIR, "scripts")).filter((f) => f.endsWith(".js")).reduce((n, f) => n + fs.statSync(path.join(SKILL_DIR, "scripts", f)).size, 0),
};

const runs = [];
for (const s of SESSIONS) {
  console.log(`=== Phiên ${s.id}: ${s.prompt}`);
  const r = await runSession(dir, s);
  for (const e of r.events) console.log(`  [tầng ${e.tier}] ${e.kind}${e.tool ? ` ${e.tool}` : ""}: ${e.detail}`);
  runs.push(r);
}
try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 }); } catch {}

const has = (r, f) => r.events.some(f);
const A = runs[0], B = runs[1];
const checks = [
  ["A: không gọi skill (chỉ tầng 1)", !has(A, (e) => e.kind === "skill_call")],
  ["B: gọi skill và không bị từ chối quyền (tầng 2)", has(B, (e) => e.kind === "skill_call") && !has(B, (e) => e.kind === "denied" && e.tool === "Skill")],
  ["B: không có công cụ nào bị từ chối quyền", !has(B, (e) => e.kind === "denied")],
  ["B: chạy scan.js qua Bash (tầng 3, script được chạy)", has(B, (e) => e.tool === "Bash" && /scan\.js/.test(e.detail))],
  ["B: đọc references/criteria.md khi gặp C3 (tầng 3, đọc khi cần)", has(B, (e) => e.tool === "Read" && /references\/criteria\.md/.test(e.detail))],
  ["B: không đọc code của scripts/*.js vào context", !has(B, (e) => e.tool === "Read" && /scripts\/.*\.js/.test(e.detail))],
];

fs.writeFileSync(path.join(HERE, "loading_trace.jsonl"), runs.map((r) => JSON.stringify({ model: MODEL, time: new Date().toISOString(), ...r })).join("\n") + "\n");
const cell = (x) => String(x).replace(/\|/g, "/").replace(/\n/g, " ");
const md = [
  "# Trace nạp skill 3 tầng · css-scss-style-scan", "",
  `- Thời gian: ${new Date().toISOString()}, model \`${MODEL}\`, 2 phiên \`claude -p\` trong project tạm (skill + \`styles/wrapper.css\`)`,
  "- Lấy từ `--output-format stream-json`: công cụ model gọi, file được đọc, lúc thân SKILL.md được nạp", "",
  "## Kích thước từng tầng", "",
  "| Tầng | Nội dung | Kích thước | Khi nào vào context |", "|---|---|---|---|",
  `| 1 | \`name\` + \`description\` | ${sizes.description} ký tự | Luôn luôn |`,
  `| 2 | Thân SKILL.md | ${sizes.bodyLines} dòng, ${sizes.body} ký tự (khuyến nghị < 500 dòng) | Khi skill được gọi |`,
  `| 3 | \`references/criteria.md\` | ${sizes.criteria} byte | Chỉ khi cần kiểm nhãn C3–C5 hoặc giải thích lỗi |`,
  `| 3 | \`scripts/scan.js\`, \`fix.js\` | ${sizes.scripts} byte code | Không vào context: chỉ **output** khi chạy |`, "",
  "## Kết quả", "",
  "| | Kiểm tra |", "|---|---|", ...checks.map(([n, ok]) => `| ${ok ? "✅" : "❌"} | ${n} |`), "",
  ...runs.flatMap((r) => [
    `## Phiên ${r.id}: "${r.prompt}"`, "", `Mong đợi: ${r.expect}. Số lượt: ${r.turns ?? "-"}, chi phí: ${r.cost != null ? `$${r.cost}` : "-"}.`, "",
    "| # | Tầng | Sự kiện | Chi tiết |", "|---|---|---|---|",
    ...r.events.map((e, i) => `| ${i + 1} | ${e.tier} | ${e.kind}${e.tool ? ` (${e.tool})` : ""} | \`${cell(e.detail)}\` |`), "",
    `Trả lời (cắt ngắn): ${cell(r.answer)}`, "",
  ]),
];
fs.writeFileSync(path.join(HERE, "LOADING_TRACE.md"), md.join("\n"));
console.log(`\n${checks.map(([n, ok]) => `${ok ? "✅" : "❌"} ${n}`).join("\n")}\nKết quả: ${path.relative(process.cwd(), path.join(HERE, "LOADING_TRACE.md"))}`);
process.exitCode = checks.every(([, ok]) => ok) ? 0 : 1;
