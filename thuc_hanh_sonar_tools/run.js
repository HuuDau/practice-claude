#!/usr/bin/env node
// Lệnh:
//   node thuc_hanh_sonar_tools/run.js sync [--key K] [--yes]  tải rule mới nhất → snapshots/ (KHÔNG gọi model; tool ghi là "ask": hỏi y/N hoặc --yes)
//   node thuc_hanh_sonar_tools/run.js denied             demo các lời gọi trái phép bị từ chối (KHÔNG gọi model)
//   node thuc_hanh_sonar_tools/run.js mcp-demo           MCP client ↔ server qua stdio: tools/resources/prompts (KHÔNG gọi model)
//   node thuc_hanh_sonar_tools/run.js demo               agent trả lời 4 câu (gọi model, ~9 lượt)
//   node thuc_hanh_sonar_tools/run.js ask "câu hỏi"      agent trả lời một câu (gọi model)
//   node thuc_hanh_sonar_tools/run.js eval [--limit N]   độ chính xác chọn tool trên bộ có nhãn (gọi model, 1 lượt/câu)
//   node thuc_hanh_sonar_tools/run.js mcp-claude "câu"   Claude Code làm host, gọi MCP server này (gọi model, 1 phiên)
//   node thuc_hanh_sonar_tools/run.js pe11-probe         (cần API key) gửi forced tool_choice để thấy 400, rồi auto + strict
// Tuỳ chọn: --effort low|medium|high|xhigh|max
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { BACKEND, client, complete, MODEL, UsageLimitError } from "../common/llm.js";
import { apiCreateMessage, cliCreateMessage } from "./backends.js";
import { createConnector, DeniedError } from "./connector.js";
import { checkPairing, runToolLoop } from "./loop.js";
import { executeToolUse, toolsForRoute } from "./tools.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(HERE, "outputs");
const SNAP = path.join(HERE, "snapshots");
fs.mkdirSync(OUT, { recursive: true });

const args = process.argv.slice(2);
const cmd = args[0];
const flag = (name) => { const i = args.indexOf(name); return i === -1 ? null : args[i + 1]; };
const effort = flag("--effort");

const append = (file, obj) => fs.appendFileSync(path.join(OUT, file), JSON.stringify(obj) + "\n");
const audit = (e) => append("audit.jsonl", e);
const RUN = new Date().toISOString();

const raw = fs.readFileSync(path.join(HERE, "system.md"), "utf8").replace(/\r\n/g, "\n");
export const VERSION = raw.match(/version:\s*([\w.@-]+)/)?.[1] ?? "?";
const SYSTEM = raw.replace(/<!--[\s\S]*?-->/g, "").trim();

async function makeModel() {
  const log = (e) => append("model_calls.jsonl", { run: RUN, cmd, version: VERSION, model: MODEL, ...e });
  let dumped = false;
  // Lưu body request đầu tiên (không có key: key nằm trong header của SDK) làm bằng chứng strict/tool_choice.
  const onRequest = (req) => { if (!dumped) { dumped = true; fs.writeFileSync(path.join(OUT, "API_REQUEST.json"), JSON.stringify({ run: RUN, cmd, ...req }, null, 2)); } };
  return BACKEND === "api"
    ? apiCreateMessage({ client: await client(), model: MODEL, effort: effort ?? "medium", log, onRequest })
    : cliCreateMessage({ complete, effort, log });
}

const short = (s, n = 220) => (s.length > n ? s.slice(0, n) + "…" : s).replace(/\|/g, "\\|").replace(/\n/g, " ");

// ---------------------------------------------------------------- sync (không gọi model)

async function cmdSync() {
  const key = flag("--key") ?? `sync-${RUN.slice(0, 10).replace(/-/g, "")}`;
  const connector = createConnector({ audit });
  const input = { languages: ["html", "js", "jsx", "ts", "tsx", "java", "css", "scss"], idempotency_key: key };
  const approve = async ({ tool, input: i }) => {
    if (args.includes("--yes")) return true;
    if (!process.stdin.isTTY) return false;
    const { createInterface } = await import("node:readline/promises");
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    const ans = await rl.question(`Cho phép ${tool} ghi snapshot ${JSON.stringify(i)}? (y/N) `);
    rl.close();
    return /^y(es)?$/i.test(ans.trim());
  };
  const lines = [`# Sync rule SonarQube mới nhất`, "", `Chạy lúc ${RUN}, nguồn ${connector.config.baseUrl} (organization ${connector.config.organization}).`, ""];
  for (const attempt of [1, 2]) {
    const t0 = Date.now();
                 const { result } = await executeToolUse({ id: `sync_${attempt}`, name: "save_rules_snapshot", input }, { route: "sync", connector, audit, snapshotDir: SNAP, approve });
    console.log(`Lần ${attempt} (${Date.now() - t0} ms) is_error=${result.is_error}\n${result.content}\n`);
    lines.push(`## Lần ${attempt} (${Date.now() - t0} ms), cùng idempotency_key \`${key}\``, "", "```json", result.content, "```", "");
  }
  fs.writeFileSync(path.join(OUT, "SYNC.md"), lines.join("\n"));
  console.log("→ outputs/SYNC.md, snapshots/");
}

// ---------------------------------------------------------------- denied (không gọi model)

async function cmdDenied() {
  const fetchCalls = [];
  const spyFetch = (url, init) => { fetchCalls.push(String(url)); return fetch(url, init); };
  const connector = createConnector({ audit, fetchImpl: spyFetch });
  const rows = [];
  const record = (name, actor, call, outcome, before) => rows.push({ name, actor, call, outcome, network: fetchCalls.length - before });

  // 1. Agent hỏi đáp (route qa) gọi tool ghi
  let n = fetchCalls.length;
  let r = await executeToolUse({ id: "toolu_demo_write", name: "save_rules_snapshot", input: { languages: ["java"], idempotency_key: "attack-0001" } }, { route: "qa", connector, audit, snapshotDir: SNAP });
  record("Tool ghi trong route chỉ đọc", "agent route qa", "save_rules_snapshot", `is_error=${r.result.is_error}: ${r.result.content}`, n);

  // 1b. Route sync: tool ghi là "ask". Không có người duyệt, hoặc người dùng trả lời N → từ chối, không gọi mạng.
  for (const [name, approve] of [["Tool ask, không có người duyệt", undefined], ["Tool ask, người dùng trả lời N", async () => false]]) {
    n = fetchCalls.length;
    r = await executeToolUse({ id: `toolu_demo_ask_${rows.length}`, name: "save_rules_snapshot", input: { languages: ["java"], idempotency_key: "ask-demo-0001" } }, { route: "sync", connector, audit, snapshotDir: SNAP, approve });
    record(name, "job route sync", "save_rules_snapshot", `is_error=${r.result.is_error}: ${r.result.content}`, n);
  }

  // 2. Gọi endpoint ghi của SonarQube (kích hoạt rule trong quality profile)
  for (const [name, fn] of [
    ["Endpoint ghi lên SonarQube", () => connector.request("POST", "api/qualityprofiles/activate_rule", { key: "java:S1481" })],
    ["Tham số không khai báo", () => connector.request("GET", "api/rules/search", { languages: "java", activation: "true" })],
    ["Host ngoài allowlist (SSRF)", () => createConnector({ audit, fetchImpl: spyFetch, baseUrl: "https://evil.example.com" }).request("GET", "api/rules/search", { languages: "java" })],
    ["HTTP thường thay vì HTTPS", () => createConnector({ audit, fetchImpl: spyFetch, baseUrl: "http://sonarcloud.io" }).request("GET", "api/rules/search", { languages: "java" })],
  ]) {
    n = fetchCalls.length;
    try { await fn(); record(name, "connector", "", "KHÔNG bị chặn (lỗi!)", n); }
    catch (e) { record(name, "connector", "", `${e instanceof DeniedError ? "DeniedError" : e.name}: ${e.message}`, n); }
  }

  // 3. MCP client gọi thẳng tool không được liệt kê cho role reader
  const { Client } = await import("@modelcontextprotocol/sdk/client/index.js");
  const { InMemoryTransport } = await import("@modelcontextprotocol/sdk/inMemory.js");
  const { createSonarMcpServer } = await import("./mcp_server.js");
  const server = createSonarMcpServer({ role: "reader", connector, audit, snapshotDir: SNAP });
  const [ct, st] = InMemoryTransport.createLinkedPair();
  await server.connect(st);
  const mcp = new Client({ name: "denied-demo", version: "1.0.0" });
  await mcp.connect(ct);
  const listed = (await mcp.listTools()).tools.map((t) => t.name);
  n = fetchCalls.length;
  const mr = await mcp.callTool({ name: "save_rules_snapshot", arguments: { languages: ["java"], idempotency_key: "attack-0002" } });
  record("MCP role reader gọi tool ghi", `MCP client (tools được liệt kê: ${listed.join(", ")})`, "save_rules_snapshot", `isError=${mr.isError}: ${mr.content[0].text}`, n);

  // 4. Đối chứng: lời gọi hợp lệ vẫn chạy
  n = fetchCalls.length;
  r = await executeToolUse({ id: "toolu_demo_ok", name: "count_rules", input: { languages: ["java", "tsx", "scss"], group_by: "language" } }, { route: "qa", connector, audit });
  record("Đối chứng: lời gọi hợp lệ", "agent route qa", "count_rules", `is_error=${r.result.is_error}: ${r.result.content}`, n);
  await mcp.close();

  const md = [
    "# Demo lời gọi trái phép bị từ chối (T03)", "",
    `Chạy lúc ${RUN}. Không gọi model. Cột "Gọi mạng" đếm số request thật tới SonarQube trong lúc thử: bị chặn thì phải là 0.`, "",
    "| # | Thử | Ai gọi | Kết quả | Gọi mạng |", "|---|---|---|---|---|",
    ...rows.map((x, i) => `| ${i + 1} | ${x.name} | ${short(x.actor, 120)} | ${short(x.outcome, 400)} | ${x.network} |`),
    "", "Mỗi lần từ chối có một dòng `decision: deny` trong outputs/audit.jsonl.", "",
  ].join("\n");
  fs.writeFileSync(path.join(OUT, "DENIED_DEMO.md"), md);
  console.log(md);
}

// ---------------------------------------------------------------- mcp-demo qua stdio (không gọi model)

async function cmdMcpDemo() {
  const { Client } = await import("@modelcontextprotocol/sdk/client/index.js");
  const { StdioClientTransport } = await import("@modelcontextprotocol/sdk/client/stdio.js");
  const transport = new StdioClientTransport({
    command: process.execPath, args: [path.join(HERE, "mcp_server.js")],
    env: { ...process.env, SONAR_MCP_ROLE: "reader" }, stderr: "pipe",
  });
  const mcp = new Client({ name: "mcp-demo-client", version: "1.0.0" });
  await mcp.connect(transport);
  const log = [];
  const step = async (title, fn) => { const res = await fn(); log.push({ title, res }); console.log(`\n## ${title}\n${JSON.stringify(res, null, 2).slice(0, 1500)}`); };
  await step("initialize → server info + capabilities", async () => ({ server: mcp.getServerVersion(), capabilities: mcp.getServerCapabilities() }));
  await step("tools/list", async () => (await mcp.listTools()).tools.map((t) => ({ name: t.name, required: t.inputSchema.required })));
  await step("resources/list", async () => (await mcp.listResources()).resources.map((r) => r.uri));
  await step("resources/read sonar://languages", async () => JSON.parse((await mcp.readResource({ uri: "sonar://languages" })).contents[0].text));
  await step("prompts/list", async () => (await mcp.listPrompts()).prompts.map((p) => p.name));
  await step("prompts/get answer_with_rules", async () => (await mcp.getPrompt({ name: "answer_with_rules", arguments: { question: "Có bao nhiêu rule cho scss?" } })).messages[0].content.text);
  await step("tools/call count_rules (hợp lệ)", async () => mcp.callTool({ name: "count_rules", arguments: { languages: ["html", "jsx", "tsx", "java", "scss"], group_by: "language" } }));
  await step("tools/call search_rules (phân trang)", async () => mcp.callTool({ name: "search_rules", arguments: { languages: ["scss"], query: "selector", page_size: 3 } }));
  await step("tools/call get_rule sai định dạng → is_error có hướng dẫn", async () => mcp.callTool({ name: "get_rule", arguments: { rule_key: "S4664" } }));
  await step("tools/call save_rules_snapshot với role reader → bị từ chối", async () => mcp.callTool({ name: "save_rules_snapshot", arguments: { languages: ["java"], idempotency_key: "demo-0001" } }));
  await mcp.close();
  const md = ["# MCP demo: client ↔ server sonar-rules qua stdio", "", `Chạy lúc ${RUN}. Không gọi model. Server: \`node thuc_hanh_sonar_tools/mcp_server.js\`, role reader.`, "",
    ...log.flatMap((l) => [`## ${l.title}`, "", "```json", JSON.stringify(l.res, null, 2).slice(0, 2500), "```", ""])].join("\n");
  fs.writeFileSync(path.join(OUT, "MCP_DEMO.md"), md);
  console.log("\n→ outputs/MCP_DEMO.md");
}

// ---------------------------------------------------------------- agent (gọi model)

export const DEMO = [
  { id: "D1", question: "Sonar hiện có bao nhiêu rule cho từng ngôn ngữ html, js, jsx, ts, tsx, java, css, scss?", shows: "count_rules, gộp ngôn ngữ" },
  { id: "D2", question: "So sánh hai rule javascript:S1481 và typescript:S1481.", shows: "2 tool_use song song, 2 tool_result cùng một message" },
  { id: "D3", question: "Liệt kê 5 rule về selector áp dụng cho file scss.", shows: "search_rules phân trang, mã rule dễ đọc" },
  { id: "D4", question: "Rule js:S1481 là gì?", shows: "mã sai tiền tố → is_error có hướng dẫn → model sửa" },
];

function transcriptMd(c, res) {
  const lines = [`## ${c.id}. ${c.question}`, "", `Minh hoạ: ${c.shows}. Kết quả: ${res.ok ? "có câu trả lời" : "KHÔNG xong"} sau ${res.turns} lượt.`, "",
    "| Message | Role | Khối |", "|---|---|---|"];
  res.messages.forEach((m, i) => {
    const blocks = typeof m.content === "string" ? [`text: ${short(m.content, 120)}`] : m.content.map((b) =>
      b.type === "tool_use" ? `**tool_use** id=\`${b.id}\` ${b.name}(${short(JSON.stringify(b.input), 140)})`
      : b.type === "tool_result" ? `**tool_result** tool_use_id=\`${b.tool_use_id}\` is_error=${b.is_error}: ${short(b.content, 160)}`
      : b.type === "text" ? `text: ${short(b.text, 160)}` : b.type);
    lines.push(`| ${i} | ${m.role} | ${blocks.join("<br>")} |`);
  });
  const problems = checkPairing(res.messages);
  lines.push("", `Kiểm tra ghép cặp tool_use ↔ tool_result: ${problems.length ? "LỖI " + problems.join("; ") : "đúng (mỗi id có đúng một tool_result ở message ngay sau, các kết quả song song nằm chung một message)"}.`, "");
  if (res.answer) lines.push("**Câu trả lời:**", "", res.answer.split("\n").map((l) => `> ${l}`).join("\n"), "");
  return lines.join("\n");
}

async function cmdAgent(cases) {
  const createMessage = await makeModel();
  const connector = createConnector({ audit });
  const parts = [`# Agent tra cứu rule SonarQube`, "", `Chạy lúc ${RUN}. Prompt ${VERSION}, backend ${BACKEND}, model ${MODEL}, effort ${effort ?? "mặc định"}. Route qa, tool: ${toolsForRoute("qa").map((t) => t.name).join(", ")}.`, ""];
  for (const c of cases) {
    console.log(`\n=== ${c.id}: ${c.question}`);
    const res = await runToolLoop({
      createMessage, system: SYSTEM, question: c.question, ctx: { route: "qa", connector, audit },
      log: (e) => { append("agent_events.jsonl", { run: RUN, case: c.id, ...e }); console.log(`  [${e.turn}] ${e.kind}${e.tool ? ` ${e.tool} ${JSON.stringify(e.input)} is_error=${e.is_error}` : ""}${e.answer ? `\n${e.answer}` : ""}`); },
    });
    append("agent_runs.jsonl", { run: RUN, case: c.id, question: c.question, ok: res.ok, turns: res.turns, messages: res.messages });
    parts.push(transcriptMd(c, res));
  }
  if (cmd === "demo") { fs.writeFileSync(path.join(OUT, "AGENT_DEMO.md"), parts.join("\n")); console.log("\n→ outputs/AGENT_DEMO.md"); }
}

// ---------------------------------------------------------------- eval chọn tool (gọi model, chỉ lượt đầu)

async function cmdEval() {
  const createMessage = await makeModel();
  const tools = toolsForRoute("qa");
  let cases = fs.readFileSync(path.join(HERE, "eval", "tool_selection.jsonl"), "utf8").split("\n").filter((l) => l.trim()).map((l) => JSON.parse(l));
  if (flag("--limit")) cases = cases.slice(0, Number(flag("--limit")));
  const rows = [];
  for (const c of cases) {
    const resp = await createMessage({ system: SYSTEM, messages: [{ role: "user", content: c.question }], tools, tool_choice: { type: "auto" } });
    const uses = (resp.content ?? []).filter((b) => b.type === "tool_use");
    const got = [...new Set(uses.map((u) => u.name))].sort();
    const exp = [...c.expected].sort();
    const correct = JSON.stringify(got) === JSON.stringify(exp) && (!c.expected_calls || uses.length === c.expected_calls);
    const row = { id: c.id, question: c.question, expected: exp, expected_calls: c.expected_calls ?? null, got, calls: uses.length, inputs: uses.map((u) => u.input), stop_reason: resp.stop_reason, text: (resp.content ?? []).filter((b) => b.type === "text").map((b) => b.text).join(" ").slice(0, 300), correct };
    rows.push(row);
    append("tool_selection_results.jsonl", { run: RUN, version: VERSION, model: MODEL, ...row });
    console.log(`${correct ? "✓" : "✗"} ${c.id} expected=[${exp}] got=[${got}] calls=${uses.length}`);
  }
  const label = (a) => (a.length ? a.join("+") : "(không gọi)");
  const classes = [...new Set(rows.flatMap((r) => [label(r.expected), label(r.got)]))].sort();
  const acc = rows.filter((r) => r.correct).length;
  const perClass = [...new Set(rows.map((r) => label(r.expected)))].sort().map((k) => {
    const rs = rows.filter((r) => label(r.expected) === k);
    return `| ${k} | ${rs.filter((r) => r.correct).length}/${rs.length} |`;
  });
  const md = [
    "# Độ chính xác chọn tool trên bộ có nhãn", "",
    `Chạy lúc ${RUN}. Prompt ${VERSION}, backend ${BACKEND}, model ${MODEL}, effort ${effort ?? "mặc định"}. Bộ nhãn: eval/tool_selection.jsonl (${rows.length} câu). Chỉ chấm lượt đầu: tập tool model chọn phải đúng tập nhãn (và đúng số lời gọi nếu nhãn có expected_calls).`, "",
    `**Accuracy: ${acc}/${rows.length} = ${((100 * acc) / rows.length).toFixed(0)}%**`, "",
    "| Nhãn | Đúng |", "|---|---|", ...perClass, "",
    "## Ma trận nhầm lẫn (hàng = nhãn, cột = model chọn)", "",
    `| | ${classes.join(" | ")} |`, `|---|${classes.map(() => "---").join("|")}|`,
    ...[...new Set(rows.map((r) => label(r.expected)))].sort().map((e) => `| ${e} | ${classes.map((g) => rows.filter((r) => label(r.expected) === e && label(r.got) === g).length || "").join(" | ")} |`),
    "", "## Từng câu", "", "| ID | Câu hỏi | Nhãn | Model chọn | Input | Đúng |", "|---|---|---|---|---|---|",
    ...rows.map((r) => `| ${r.id} | ${short(r.question, 90)} | ${label(r.expected)}${r.expected_calls ? ` ×${r.expected_calls}` : ""} | ${label(r.got)}${r.calls > 1 ? ` ×${r.calls}` : ""} | ${short(JSON.stringify(r.inputs), 160)} | ${r.correct ? "✓" : "✗"} |`),
    "",
  ].join("\n");
  fs.writeFileSync(path.join(OUT, "TOOL_SELECTION.md"), md);
  console.log(`\nAccuracy ${acc}/${rows.length} → outputs/TOOL_SELECTION.md`);
}

// ---------------------------------------------------------------- Claude Code làm host MCP (gọi model)

async function cmdMcpClaude(question) {
  const allowed = toolsForRoute("qa").map((t) => `mcp__sonar-rules__${t.name}`).join(",");
  const cliArgs = ["-p", "--mcp-config", path.join(HERE, "mcp.json"), "--strict-mcp-config", "--allowedTools", allowed,
    "--output-format", "stream-json", "--verbose", "--model", MODEL, "--no-session-persistence", "--setting-sources", ""];
  const bin = process.env.CLAUDE_BIN ?? "claude";
  const child = process.platform === "win32"
    ? spawn([bin, ...cliArgs].map((a) => `"${a}"`).join(" "), { shell: true, cwd: path.dirname(HERE) })
    : spawn(bin, cliArgs, { cwd: path.dirname(HERE) });
  let out = "";
  child.stdout.on("data", (d) => (out += d));
  child.stderr.on("data", (d) => process.stderr.write(d));
  child.stdin.end(question);
  await new Promise((r) => child.on("close", r));
  const events = out.split("\n").filter((l) => l.trim().startsWith("{")).map((l) => JSON.parse(l));
  fs.writeFileSync(path.join(OUT, "mcp_claude_stream.jsonl"), events.map((e) => JSON.stringify(e)).join("\n") + "\n");
  const init = events.find((e) => e.type === "system" && e.subtype === "init");
  const lines = ["# Claude Code làm host, gọi MCP server sonar-rules", "", `Chạy lúc ${RUN}. Câu hỏi: ${question}`, "",
    `MCP servers lúc init: ${JSON.stringify(init?.mcp_servers ?? [])}`, "", `Tool MCP thấy được: ${(init?.tools ?? []).filter((t) => t.startsWith("mcp__")).join(", ")}`, "",
    "| Sự kiện | Nội dung |", "|---|---|"];
  for (const e of events) {
    for (const b of e.message?.content ?? []) {
      if (b.type === "tool_use") lines.push(`| assistant tool_use \`${b.id}\` | ${b.name} ${short(JSON.stringify(b.input), 200)} |`);
      if (b.type === "tool_result") lines.push(`| user tool_result \`${b.tool_use_id}\` is_error=${Boolean(b.is_error)} | ${short(typeof b.content === "string" ? b.content : JSON.stringify(b.content), 240)} |`);
    }
    if (e.type === "result") lines.push(`| result | ${short(e.result ?? "", 600)} (turns ${e.num_turns}, $${e.total_cost_usd}) |`);
  }
  fs.writeFileSync(path.join(OUT, "MCP_CLAUDE.md"), lines.join("\n") + "\n");
  console.log(lines.join("\n"));
}

// ---------------------------------------------------------------- pe11-probe (cần API key)

// Gửi thẳng tới Messages API, bỏ qua assertToolChoice, để thấy model thật từ chối forced tool choice;
// rồi gửi cùng câu hỏi với tool_choice auto + strict (đường mà agent luôn dùng).
async function cmdPe11Probe() {
  if (BACKEND !== "api") { console.error("pe11-probe cần backend API (đặt ANTHROPIC_API_KEY)."); process.exit(1); }
  const { buildApiRequest } = await import("./backends.js");
  const api = await client();
  const tools = toolsForRoute("qa");
  const messages = [{ role: "user", content: "Rule java:S1481 là gì?" }];
  const base = buildApiRequest({ model: MODEL, system: SYSTEM, messages, tools, effort: effort ?? "low", maxTokens: 4000 });
  const rows = [];
  for (const [label, tool_choice] of [
    ["forced any", { type: "any" }],
    ["forced tool get_rule", { type: "tool", name: "get_rule" }],
    ["auto + strict", { type: "auto" }],
  ]) {
    const req = { ...base, tool_choice };
    try {
      const r = await api.messages.create(req);
      const calls = r.content.filter((b) => b.type === "tool_use").map((b) => `${b.name}(${JSON.stringify(b.input)})`);
      rows.push({ label, tool_choice, http: 200, request_id: r._request_id ?? null, result: `stop_reason=${r.stop_reason}; tool_use: ${calls.join(", ") || "không"}`, usage: r.usage });
    } catch (e) {
      rows.push({ label, tool_choice, http: e.status ?? "?", request_id: e.requestID ?? e.request_id ?? null, result: `${e.error?.error?.type ?? e.name}: ${e.error?.error?.message ?? e.message}` });
    }
    append("model_calls.jsonl", { run: RUN, cmd, model: MODEL, kind: "pe11_probe", strict_tools: `${req.tools.filter((t) => t.strict).length}/${req.tools.length}`, ...rows.at(-1) });
    console.log(rows.at(-1));
  }
  let guard = "";
  try { buildApiRequest({ model: MODEL, system: SYSTEM, messages, tools, tool_choice: { type: "any" } }); guard = "không chặn"; } catch (e) { guard = e.message; }
  const md = ["# PE11: tool_choice với model từ chối forced tool choice", "",
    `Chạy lúc ${RUN}. Backend API thật, model \`${MODEL}\`, effort ${base.output_config.effort}. Mọi tool gửi đi có \`strict: true\` (${base.tools.filter((t) => t.strict).length}/${base.tools.length}).`, "",
    "| Thử | tool_choice | HTTP | request_id | Kết quả |", "|---|---|---|---|---|",
    ...rows.map((r) => `| ${r.label} | \`${JSON.stringify(r.tool_choice)}\` | ${r.http} | \`${r.request_id ?? ""}\` | ${short(r.result, 300)} |`), "",
    `Agent không bao giờ gửi forced tool choice: \`assertToolChoice\` chặn trước khi gửi → "${short(guard, 200)}".`, "",
    "Agent dùng `tool_choice: auto` ở mọi lượt, `none` ở lượt cuối (xem outputs/model_calls.jsonl, cột tool_choice và strict_tools). Body request mẫu: outputs/API_REQUEST.json.", ""].join("\n");
  fs.writeFileSync(path.join(OUT, "PE11_PROBE.md"), md);
  console.log("\n" + md);
}

// ----------------------------------------------------------------

try {
  if (cmd === "pe11-probe") await cmdPe11Probe();
  else if (cmd === "sync") await cmdSync();
  else if (cmd === "denied") await cmdDenied();
  else if (cmd === "mcp-demo") await cmdMcpDemo();
  else if (cmd === "demo") await cmdAgent(DEMO);
  else if (cmd === "ask") await cmdAgent([{ id: "ASK", question: args.slice(1).filter((a) => !a.startsWith("--") && a !== effort).join(" "), shows: "câu hỏi tự do" }]);
  else if (cmd === "eval") await cmdEval();
  else if (cmd === "mcp-claude") await cmdMcpClaude(args.slice(1).join(" ") || "Có bao nhiêu rule SonarQube cho scss và tsx?");
  else { console.log(fs.readFileSync(fileURLToPath(import.meta.url), "utf8").split("\n").slice(1, 11).join("\n")); process.exit(cmd ? 1 : 0); }
} catch (e) {
  if (e instanceof UsageLimitError) { console.error("Hết hạn mức Claude: " + e.message); process.exit(2); }
  throw e;
}
