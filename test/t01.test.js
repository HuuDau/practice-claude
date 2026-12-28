// T01 · tool schemas: host kiểm tra rồi mới chạy, lỗi là is_error có lý do, vòng lặp có giới hạn. Không gọi model.
import assert from "node:assert/strict";
import { test } from "node:test";
import { MAX_TURNS, runAgent, STEP, SYSTEM } from "../thuc_hanh_t01/agent.js";
import { executeTool, TOOLS } from "../thuc_hanh_t01/tools.js";

const step = (action, tool = "", input = "", answer = "") => JSON.stringify({ action, tool, input_json: typeof input === "string" ? input : JSON.stringify(input), answer });
/** Model giả: trả lần lượt các bước đã soạn sẵn. */
const scripted = (steps) => { let i = 0; const seen = []; const m = async (s, msgs) => { seen.push(msgs.at(-1).content); return steps[i++]; }; m.seen = seen; return m; };

test("tool definitions follow the Messages API shape and reject extra fields", () => {
  for (const t of TOOLS) {
    assert.ok(t.name && t.description.length > 50, `${t.name} cần mô tả rõ`);
    assert.equal(t.input_schema.type, "object");
    assert.equal(t.input_schema.additionalProperties, false);
  }
  assert.match(SYSTEM, /"name": "get_issue_status"/); // định nghĩa tool nằm trong system prompt
});

test("host validates before running: valid call runs, invalid input never reaches the handler", () => {
  const good = executeTool("get_issue_status", '{"issue_id":"PAY-102"}');
  assert.equal(good.is_error, false);
  assert.equal(JSON.parse(good.content).assignee, "minh.tran");

  const cases = [
    ["get_issue_status", '{"issue_id":"42"}', "schema", /pattern/],
    ["get_issue_status", '{"issue_id":"PAY-1","force":true}', "schema", /'force' is not allowed/],
    ["get_issue_status", "{issue_id: PAY-1}", "json", /không phải JSON/],
    ["search_issues", '{"query":"lương","limit":50}', "schema", /must be <= 10/],
    ["delete_issue", '{"issue_id":"PAY-1"}', "tool", /không tồn tại/],
    ["get_issue_status", '{"issue_id":"PAY-999"}', "run", /Không có issue PAY-999.*search_issues/],
  ];
  for (const [tool, input, stage, reason] of cases) {
    const r = executeTool(tool, input);
    assert.equal(r.is_error, true, `${tool} ${input}`);
    assert.equal(r.stage, stage, `${tool} ${input}`);
    assert.match(r.content, reason); // có lý do để model sửa
  }
});

test("agent: correct call → final answer, every event logged", async () => {
  const model = scripted([step("call_tool", "get_issue_status", { issue_id: "PAY-102" }), step("final_answer", "", "", "PAY-102 đang in_review, minh.tran phụ trách.")]);
  const log = [];
  const r = await runAgent(model, "PAY-102 sao rồi?", (e) => log.push(e));
  assert.equal(r.ok, true);
  assert.equal(r.turns, 2);
  assert.deepEqual(log.map((e) => e.kind), ["tool_call", "final_answer"]);
  assert.match(model.seen[1], /<tool_result tool="get_issue_status" is_error="false">/);
});

test("agent: invalid input → is_error with reason goes back to the model, which fixes it", async () => {
  const model = scripted([
    step("call_tool", "get_issue_status", { issue_id: "42" }),
    step("call_tool", "get_issue_status", { issue_id: "PAY-42" }),
    step("final_answer", "", "", "PAY-42 đang in_progress."),
  ]);
  const r = await runAgent(model, "issue số 42?");
  assert.equal(r.ok, true);
  assert.equal(r.events[0].is_error, true);
  assert.equal(r.events[0].stage, "schema");
  assert.match(model.seen[1], /is_error="true"[\s\S]*pattern/); // model nhận đúng lý do
  assert.equal(r.events[1].is_error, false);
});

test("agent: loop is bounded, a model that never finishes is stopped visibly", async () => {
  const model = scripted(Array(10).fill(step("call_tool", "get_issue_status", { issue_id: "NOPE" })));
  const r = await runAgent(model, "lặp mãi");
  assert.equal(r.ok, false);
  assert.equal(r.turns, MAX_TURNS);
  assert.equal(r.events.at(-1).kind, "stopped");
  assert.equal(r.events.filter((e) => e.kind === "tool_call").length, MAX_TURNS);
});

test("agent: malformed step gets the exact validation error and counts toward the limit", async () => {
  const model = scripted(["not json", step("final_answer", "", "", "xong")]);
  const r = await runAgent(model, "x");
  assert.equal(r.ok, true);
  assert.equal(r.events[0].kind, "invalid_step");
  assert.match(model.seen[1], /<validation_error>Output is not valid JSON/);
  assert.equal(STEP.additionalProperties, false);
});
