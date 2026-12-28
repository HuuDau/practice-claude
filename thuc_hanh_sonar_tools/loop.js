// Vòng tool use theo đúng hình dạng Messages API (dùng chung cho backend API thật và adapter claude -p):
//   assistant: [text?, tool_use{id,name,input}, tool_use{...}]   ← có thể nhiều tool_use song song
//   user:      [tool_result{tool_use_id,content,is_error}, ...]    ← NGAY message kế tiếp, đủ mọi id, cùng một message
// Có giới hạn lượt; lượt cuối gửi tool_choice "none" để model buộc phải trả lời bằng chữ.
import { executeToolUse, toolsForRoute } from "./tools.js";

export const MAX_TURNS = 5;

/**
 * Kiểm tra bất biến ghép cặp tool_use ↔ tool_result trên toàn bộ hội thoại.
 * @returns {string[]} danh sách vi phạm (rỗng = đúng)
 */
export function checkPairing(messages) {
  const problems = [];
  messages.forEach((m, i) => {
    if (m.role !== "assistant" || !Array.isArray(m.content)) return;
    const ids = m.content.filter((b) => b.type === "tool_use").map((b) => b.id);
    if (!ids.length) return;
    const next = messages[i + 1];
    if (!next) { problems.push(`message ${i}: tool_use ${ids.join(",")} chưa có tool_result`); return; }
    if (next.role !== "user" || !Array.isArray(next.content)) { problems.push(`message ${i + 1}: phải là user message chứa tool_result`); return; }
    const results = next.content.filter((b) => b.type === "tool_result");
    const got = results.map((b) => b.tool_use_id);
    const missing = ids.filter((id) => !got.includes(id));
    const extra = got.filter((id) => !ids.includes(id));
    const dup = got.filter((id, k) => got.indexOf(id) !== k);
    if (missing.length) problems.push(`message ${i + 1}: thiếu tool_result cho ${missing.join(",")}`);
    if (extra.length) problems.push(`message ${i + 1}: tool_result lạ ${extra.join(",")}`);
    if (dup.length) problems.push(`message ${i + 1}: tool_result trùng ${dup.join(",")}`);
    // tool_result phải đứng trước mọi text trong message đó
    const firstText = next.content.findIndex((b) => b.type !== "tool_result");
    if (firstText !== -1 && next.content.slice(firstText).some((b) => b.type === "tool_result")) problems.push(`message ${i + 1}: tool_result phải đứng trước text`);
  });
  return problems;
}

/**
 * @param createMessage ({ system, messages, tools, tool_choice }) => Promise<{ stop_reason, content }>
 * @param ctx { route, connector, audit, snapshotDir }
 * @param log nhận từng sự kiện để ghi jsonl
 */
export async function runToolLoop({ createMessage, system, question, ctx, maxTurns = MAX_TURNS, log = () => {} }) {
  const route = ctx.route ?? "qa";
  const tools = toolsForRoute(route);
  const messages = [{ role: "user", content: question }];
  const events = [];
  const emit = (e) => { events.push(e); log(e); };

  for (let turn = 1; turn <= maxTurns; turn++) {
    const tool_choice = turn === maxTurns ? { type: "none" } : { type: "auto" };
    const resp = await createMessage({ system, messages, tools, tool_choice });

    if (resp.stop_reason === "schema_enforcement_failed") {
      // Không dùng phản hồi này và không chạy tool nào trong đó; lượt tiếp theo gửi lại cùng hội thoại.
      emit({ turn, kind: "discarded", stop_reason: resp.stop_reason });
      continue;
    }
    if (resp.stop_reason === "refusal") {
      emit({ turn, kind: "refusal" });
      return { ok: false, answer: null, turns: turn, events, messages };
    }
    messages.push({ role: "assistant", content: resp.content });
    const uses = resp.content.filter((b) => b.type === "tool_use");
    if (resp.stop_reason !== "tool_use" || !uses.length) {
      const answer = resp.content.filter((b) => b.type === "text").map((b) => b.text).join("\n").trim();
      emit({ turn, kind: "final_answer", answer });
      return { ok: true, answer, turns: turn, events, messages };
    }
    // Chạy song song mọi tool_use của lượt này; kết quả trả về CÙNG MỘT user message, đúng thứ tự, đúng id.
    const done = await Promise.all(uses.map((u) => executeToolUse(u, { ...ctx, route })));
    done.forEach((d, k) => emit({
      turn, kind: "tool_call", parallel: uses.length, tool_use_id: uses[k].id, tool: uses[k].name, input: uses[k].input,
      stage: d.stage, is_error: d.result.is_error, result: d.result.content.slice(0, 600),
    }));
    messages.push({ role: "user", content: done.map((d) => d.result) });
    const problems = checkPairing(messages);
    if (problems.length) throw new Error("Vi phạm ghép cặp tool_result: " + problems.join("; "));
  }
  emit({ turn: maxTurns, kind: "stopped", error: `Quá ${maxTurns} lượt mà chưa có câu trả lời` });
  return { ok: false, answer: null, turns: maxTurns, events, messages };
}
