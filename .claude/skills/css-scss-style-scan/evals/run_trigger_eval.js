#!/usr/bin/env node
// Eval kích hoạt skill: mỗi câu trong trigger_prompts.jsonl có nhãn expect (nên / không nên gọi skill).
// Chạy từng câu qua `claude -p` trong một project tạm chỉ chứa skill này và vài file mẫu,
// xem model có gọi công cụ Skill với css-scss-style-scan không, rồi tính precision / recall.
// So 2 bản: baseline = description 1.0.0, candidate = description trong SKILL.md hiện tại.
//
//   node .claude/skills/css-scss-style-scan/evals/run_trigger_eval.js [--model sonnet] [--only candidate|baseline] [--ids P01,N01]
//
// TỐN QUOTA: mỗi câu × mỗi bản là một phiên claude -p (24 × 2 = 48). Dừng phiên ngay khi thấy skill được gọi.
// An toàn: project tạm nằm ngoài repo, chặn Bash/Edit/Write/mạng, nên skill không sửa được file nào.
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SKILL_DIR = path.join(HERE, "..");
const NAME = "css-scss-style-scan";
const args = process.argv.slice(2);
const flag = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const MODEL = flag("--model", "sonnet");
const ONLY = flag("--only", null);
const IDS = flag("--ids", null)?.split(",");
const CONCURRENCY = 3;
const TIMEOUT_MS = 180_000;
// Ngưỡng của team (ghi trong RESULTS.md). Candidate phải đạt ngưỡng VÀ không kém baseline ở chỉ số nào.
const THRESHOLD = { precision: 0.9, recall: 0.9 };

const BASELINE_DESCRIPTION = "Quét file .css/.scss tìm lỗi Sonar/Stylelint về thứ tự selector (no-descending-specificity), hover trước base, block trùng. Dùng khi cần scan, review hoặc sửa file style.";

const prompts = fs.readFileSync(path.join(HERE, "trigger_prompts.jsonl"), "utf8").split("\n").filter((l) => l.trim()).map((l) => JSON.parse(l))
  .filter((p) => !IDS || IDS.includes(p.id));

/** SKILL.md với description thay bằng `desc` (null = giữ nguyên bản hiện tại). */
function skillWith(desc) {
  const src = fs.readFileSync(path.join(SKILL_DIR, "SKILL.md"), "utf8");
  if (!desc) return src;
  return src.replace(/^description:.*$/m, `description: '${desc.replace(/'/g, "''")}'`);
}

function makeProject(variant) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `trig-${variant}-`));
  const sk = path.join(dir, ".claude", "skills", NAME);
  fs.mkdirSync(path.join(sk, "scripts"), { recursive: true });
  fs.writeFileSync(path.join(sk, "SKILL.md"), skillWith(variant === "baseline" ? BASELINE_DESCRIPTION : null));
  for (const f of fs.readdirSync(path.join(SKILL_DIR, "scripts"))) fs.copyFileSync(path.join(SKILL_DIR, "scripts", f), path.join(sk, "scripts", f));
  fs.mkdirSync(path.join(dir, "styles"));
  fs.mkdirSync(path.join(dir, "scripts"));
  fs.copyFileSync(path.join(HERE, "fixtures", "app.css"), path.join(dir, "styles", "app.css"));
  fs.copyFileSync(path.join(HERE, "fixtures", "table.scss"), path.join(dir, "styles", "table.scss"));
  fs.copyFileSync(path.join(HERE, "fixtures", "util.js"), path.join(dir, "scripts", "util.js"));
  return dir;
}

/** Windows: gọi thẳng claude.exe, không qua cmd.exe. */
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

function runOne(dir, prompt) {
  return new Promise((resolve) => {
    const t0 = Date.now();
    const child = spawn(BIN, [
      "-p", "--output-format", "stream-json", "--verbose", "--model", MODEL,
      "--setting-sources", "project", "--strict-mcp-config", "--no-session-persistence",
      "--disallowedTools", "Bash", "Edit", "Write", "NotebookEdit", "WebFetch", "WebSearch", "Agent", "Task",
    ], { cwd: dir });
    let buf = "", triggered = false, otherSkill = null, assistantTurns = 0, cost = null, done = false, firstTool = null;
    const finish = (why) => {
      if (done) return; done = true;
      try { child.kill(); } catch {}
      resolve({ triggered, otherSkill, firstTool, why, ms: Date.now() - t0, cost });
    };
    const timer = setTimeout(() => finish("timeout"), TIMEOUT_MS);
    child.stdout.on("data", (d) => {
      buf += d;
      let nl;
      while ((nl = buf.indexOf("\n")) >= 0) {
        const line = buf.slice(0, nl).trim(); buf = buf.slice(nl + 1);
        if (!line) continue;
        let ev; try { ev = JSON.parse(line); } catch { continue; }
        if (ev.type === "assistant") {
          assistantTurns++;
          for (const b of ev.message?.content ?? []) {
            if (b.type !== "tool_use") continue;
            firstTool ??= b.name;
            if (b.name === "Skill") {
              const s = String(b.input?.skill ?? b.input?.command ?? b.input?.name ?? "");
              if (s.includes(NAME)) { triggered = true; clearTimeout(timer); return finish("skill"); }
              otherSkill = s;
            }
          }
          // Không gọi skill sau 3 lượt của model: coi như không kích hoạt.
          if (assistantTurns >= 3) { clearTimeout(timer); return finish("3 lượt"); }
        }
        if (ev.type === "result") { cost = ev.total_cost_usd ?? null; clearTimeout(timer); return finish(ev.is_error ? `lỗi: ${String(ev.result).slice(0, 80)}` : "trả lời xong"); }
      }
    });
    child.on("close", () => { clearTimeout(timer); finish("đóng"); });
    child.stdin.end(prompt);
  });
}

async function pool(items, fn) {
  const out = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: CONCURRENCY }, async () => {
    while (next < items.length) { const i = next++; out[i] = await fn(items[i], i); }
  }));
  return out;
}

function metrics(rows) {
  const tp = rows.filter((r) => r.expect && r.triggered).length;
  const fp = rows.filter((r) => !r.expect && r.triggered).length;
  const fn = rows.filter((r) => r.expect && !r.triggered).length;
  const tn = rows.filter((r) => !r.expect && !r.triggered).length;
  const precision = tp + fp ? tp / (tp + fp) : 0, recall = tp + fn ? tp / (tp + fn) : 0;
  return { tp, fp, fn, tn, precision, recall, f1: precision + recall ? (2 * precision * recall) / (precision + recall) : 0 };
}

const variants = ["baseline", "candidate"].filter((v) => !ONLY || v === ONLY);
const results = {};
for (const v of variants) {
  const dir = makeProject(v);
  console.log(`\n=== ${v} (${prompts.length} câu, model ${MODEL})`);
  results[v] = await pool(prompts, async (p) => {
    const r = await runOne(dir, p.prompt);
    const ok = r.triggered === p.expect;
    console.log(`${ok ? "✅" : "❌"} ${p.id} nhãn=${p.expect ? "gọi" : "im"} thực tế=${r.triggered ? "gọi" : "im"} (${r.why}, ${Math.round(r.ms / 1000)}s)`);
    return { ...p, ...r };
  });
  // Windows: process vừa bị kill có thể còn giữ thư mục, xoá không được thì để OS dọn.
  try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 }); } catch {}
}

const pct = (x) => `${Math.round(x * 100)}%`;
const m = Object.fromEntries(variants.map((v) => [v, metrics(results[v])]));
const raw = path.join(HERE, "trigger_results.jsonl");
fs.writeFileSync(raw, variants.flatMap((v) => results[v].map((r) => JSON.stringify({ variant: v, model: MODEL, time: new Date().toISOString(), ...r }))).join("\n") + "\n");

const c = m.candidate, b = m.baseline;
const meets = c && c.precision >= THRESHOLD.precision && c.recall >= THRESHOLD.recall;
const notWorse = !b || (c.precision >= b.precision && c.recall >= b.recall);
const better = !b || c.f1 > b.f1;
const lines = [
  "# Eval kích hoạt skill css-scss-style-scan", "",
  `- Thời gian: ${new Date().toISOString()}, model \`${MODEL}\`, ${prompts.length} câu có nhãn (${prompts.filter((p) => p.expect).length} nên gọi, ${prompts.filter((p) => !p.expect).length} không nên gọi)`,
  "- Cách đo: mỗi câu là một phiên `claude -p` trong project tạm chỉ có skill này. Tính là kích hoạt khi model gọi công cụ Skill với `css-scss-style-scan`",
  `- Ngưỡng của team: precision ≥ ${pct(THRESHOLD.precision)}, recall ≥ ${pct(THRESHOLD.recall)}, và candidate không kém baseline ở chỉ số nào`, "",
  "| Bản | Precision | Recall | F1 | TP | FP | FN | TN |", "|---|---|---|---|---|---|---|---|",
  ...variants.map((v) => `| ${v} | ${pct(m[v].precision)} | ${pct(m[v].recall)} | ${pct(m[v].f1)} | ${m[v].tp} | ${m[v].fp} | ${m[v].fn} | ${m[v].tn} |`), "",
  c ? `**Kết luận:** ${meets && notWorse && better ? "ĐẠT" : "CHƯA ĐẠT"}. Candidate ${meets ? "đạt" : "chưa đạt"} ngưỡng, ${notWorse ? "không kém" : "kém"} baseline${b ? `, F1 ${better ? "cao hơn" : "không cao hơn"} baseline (${pct(c.f1)} so với ${pct(b.f1)})` : ""}.` : "", "",
  "## Từng câu", "",
  `| Id | Câu hỏi | Nhãn | ${variants.join(" | ")} |`, `|---|---|---|${variants.map(() => "---").join("|")}|`,
  ...prompts.map((p, i) => `| ${p.id} | ${p.prompt.replace(/\|/g, "/")} | ${p.expect ? "gọi" : "im"} | ${variants.map((v) => { const r = results[v][i]; return `${r.triggered === p.expect ? "✅" : "❌"} ${r.triggered ? "gọi" : "im"}`; }).join(" | ")} |`), "",
  "Mô tả baseline (1.0.0):", "", `> ${BASELINE_DESCRIPTION}`, "",
  "Dữ liệu thô: `trigger_results.jsonl`.", "",
];
fs.writeFileSync(path.join(HERE, "RESULTS.md"), lines.join("\n"));
console.log(`\n${variants.map((v) => `${v}: precision ${pct(m[v].precision)}, recall ${pct(m[v].recall)}`).join(" | ")}`);
console.log(`Kết quả: ${path.relative(process.cwd(), path.join(HERE, "RESULTS.md"))}`);
process.exitCode = c ? (meets && notWorse && better ? 0 : 1) : 0;
