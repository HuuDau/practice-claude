// Cách dùng (ở thư mục gốc project):
//   node thuc_hanh_t01/run.js                 chạy 3 câu hỏi mẫu (khoảng 6–9 lượt gọi model)
//   node thuc_hanh_t01/run.js --case C3       chỉ chạy một câu
// Mọi lượt (model đề xuất + host kiểm tra + kết quả) ghi vào thuc_hanh_t01/outputs/tool_calls.jsonl,
// bản đọc được ở outputs/BAO_CAO.md.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { BACKEND, complete, MODEL, STRUCTURED, UsageLimitError } from "../common/llm.js";
import { RUN_ID } from "../thuc_hanh_p01_p03/lib.js";
import { MAX_TURNS, runAgent, VERSION } from "./agent.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(HERE, "outputs");
const CASES = [
  { id: "C1", note: "gọi đúng ngay lần đầu", question: "Issue PAY-102 đang ở trạng thái nào, ai phụ trách?" },
  { id: "C2", note: "thiếu tiền tố: model có thể gọi sai rồi sửa", question: "Kiểm tra giúp issue số 42 bên payroll đang thế nào." },
  { id: "C3", note: "issue không tồn tại: host trả is_error", question: "Cho tôi trạng thái của PAY-999." },
];

const args = process.argv.slice(2);
const only = args.includes("--case") ? args[args.indexOf("--case") + 1] : null;
fs.mkdirSync(OUT, { recursive: true });
const logFile = path.join(OUT, "tool_calls.jsonl");

const cell = (s) => String(s ?? "").replace(/\|/g, "/").replace(/\n/g, " ");
try {
  console.log(`backend=${BACKEND} model=${MODEL} prompt=${VERSION}`);
  const results = [];
  for (const c of CASES.filter((x) => !only || x.id === only)) {
    let calls = 0;
    const model = async (system, messages, schema) => {
      const meta = {};
      const text = await complete(system, messages, { schema, meta });
      calls++;
      fs.appendFileSync(logFile, JSON.stringify({ time: new Date().toISOString(), run_id: RUN_ID, case: c.id, kind: "model", turn: Math.ceil(messages.length / 2), output: text, ms: meta.ms, cost_usd: meta.cost_usd ?? null }) + "\n");
      return text;
    };
    const log = (e) => fs.appendFileSync(logFile, JSON.stringify({ time: new Date().toISOString(), run_id: RUN_ID, case: c.id, ...e }) + "\n");
    console.log(`\n=== ${c.id}: ${c.question}`);
    const r = await runAgent(model, c.question, log);
    for (const e of r.events) {
      if (e.kind === "tool_call") console.log(`  lượt ${e.turn}: ${e.tool}(${e.input_json}) → ${e.is_error ? `is_error [${e.stage}] ${e.result}` : `ok ${e.result.slice(0, 100)}`}`);
      else if (e.kind === "final_answer") console.log(`  lượt ${e.turn}: final_answer: ${e.answer}`);
      else console.log(`  lượt ${e.turn}: ${e.kind}: ${e.error}`);
    }
    results.push({ ...c, ...r, calls });
  }

  const md = ["# T01 · Kết quả gọi tool", "",
    `- Prompt: ${VERSION}, model ${MODEL} (${BACKEND}), structured outputs ${STRUCTURED ? "bật" : "tắt"}, tối đa ${MAX_TURNS} lượt, ${new Date().toISOString()}`,
    "- Model đề xuất tool + input_json. Host kiểm tra theo input_schema của tool (Ajv) rồi mới chạy. Lỗi trả về `is_error: true` kèm lý do để model sửa",
    "- Log đầy đủ: `tool_calls.jsonl` (cả output thô của model ở mỗi lượt)", ""];
  for (const r of results) {
    md.push(`## ${r.id}: "${r.question}"`, "", `Mục đích: ${r.note}. Kết quả: ${r.ok ? "có final_answer" : "DỪNG vì quá số lượt"} sau ${r.turns} lượt.`, "",
      "| Lượt | Model đề xuất | Host kiểm tra | is_error | Kết quả trả model |", "|---|---|---|---|---|",
      ...r.events.map((e) => e.kind === "tool_call"
        ? `| ${e.turn} | \`${e.tool}(${cell(e.input_json)})\` | ${{ tool: "tool không tồn tại", json: "input không phải JSON", schema: "sai input_schema", run: "hợp lệ, đã chạy" }[e.stage]} | ${e.is_error} | ${cell(e.result).slice(0, 220)} |`
        : `| ${e.turn} | ${e.kind} | - | - | ${cell(e.answer ?? e.error)} |`), "");
  }
  fs.writeFileSync(path.join(OUT, "BAO_CAO.md"), md.join("\n"));
  console.log(`\nBáo cáo: ${path.relative(process.cwd(), path.join(OUT, "BAO_CAO.md"))}`);
  process.exitCode = results.every((r) => r.ok) ? 0 : 1;
} catch (e) {
  console.error(e instanceof UsageLimitError ? `\n${e.message}\nChờ hạn mức reset rồi chạy lại.` : `\nLỗi: ${e.message}`);
  process.exitCode = 2;
}
