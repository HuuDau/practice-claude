// Vòng gọi tool: model đề xuất → host kiểm tra → host chạy → gửi tool_result lại → ... → final_answer.
// Có giới hạn số lượt (MAX_TURNS): quá giới hạn thì dừng và báo rõ, không lặp mãi.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseAndValidate } from "../m1_prompting/schemas.js";
import { render } from "../thuc_hanh_p01_p03/lib.js";
import { executeTool, TOOLS } from "./tools.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const MAX_TURNS = 4;

/**
 * Bước của model. input_json là CHUỖI: structured output chỉ ép đúng hình dạng bước này,
 * còn tham số thật do host kiểm tra theo input_schema của từng tool (đó là việc của host, không phải của model).
 */
export const STEP = {
  type: "object",
  additionalProperties: false,
  required: ["action", "tool", "input_json", "answer"],
  properties: {
    action: { enum: ["call_tool", "final_answer"] },
    tool: { enum: [...TOOLS.map((t) => t.name), ""] },
    input_json: { type: "string" },
    answer: { type: "string" },
  },
};

const raw = fs.readFileSync(path.join(HERE, "system.md"), "utf8").replace(/\r\n/g, "\n");
export const VERSION = raw.match(/version:\s*([\w.@-]+)/)?.[1] ?? "chưa ghi version";
export const SYSTEM = render(raw.replace(/<!--[\s\S]*?-->/g, "").trim(), {
  TOOLS: JSON.stringify(TOOLS, null, 2),
  OUTPUT_SCHEMA: JSON.stringify(STEP, null, 2),
});

const toolResult = (tool, r) => `<tool_result tool="${tool}" is_error="${r.is_error}">\n${r.content}\n</tool_result>`;

/**
 * @param model  (system, messages, schema) => Promise<string>, inject được để test offline
 * @param log    hàm nhận từng sự kiện (ghi calls.jsonl)
 * @returns { ok, answer, turns, events }
 */
export async function runAgent(model, question, log = () => {}) {
  const messages = [{ role: "user", content: question }];
  const events = [];
  const emit = (e) => { events.push(e); log(e); };
  for (let turn = 1; turn <= MAX_TURNS; turn++) {
    const text = await model(SYSTEM, messages, STEP);
    messages.push({ role: "assistant", content: text });
    let step;
    try { step = parseAndValidate(text, STEP); } catch (e) {
      // Bước sai hình dạng: báo lỗi đúng nguyên văn, tính là một lượt (vẫn bị giới hạn bởi MAX_TURNS).
      emit({ turn, kind: "invalid_step", error: e.message });
      messages.push({ role: "user", content: `<validation_error>${e.message}</validation_error>\nTrả lại đúng một object JSON theo output_schema.` });
      continue;
    }
    if (step.action === "final_answer") {
      emit({ turn, kind: "final_answer", answer: step.answer });
      return { ok: true, answer: step.answer, turns: turn, events };
    }
    const r = executeTool(step.tool, step.input_json);
    emit({ turn, kind: "tool_call", tool: step.tool, input_json: step.input_json, stage: r.stage, is_error: r.is_error, result: r.content });
    messages.push({ role: "user", content: toolResult(step.tool, r) });
  }
  emit({ turn: MAX_TURNS, kind: "stopped", error: `Quá ${MAX_TURNS} lượt mà chưa có final_answer` });
  return { ok: false, answer: null, turns: MAX_TURNS, events };
}
