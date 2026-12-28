#!/usr/bin/env node
// MCP server "sonar-rules" (transport stdio). Dùng lại đúng TOOLS + executeToolUse của tools.js:
// một nguồn sự thật cho schema, kiểm tra Ajv, phân quyền và is_error.
//
// Primitives:
//   tools      search_rules, get_rule, count_rules (role reader); save_rules_snapshot (role sync)
//   resources  sonar://languages (bảng gộp ngôn ngữ), sonar://snapshots/latest (snapshot mới nhất đã lưu)
//   prompts    answer_with_rules (khung câu hỏi có sẵn quy tắc trả lời)
//
// Role lấy từ biến môi trường SONAR_MCP_ROLE (reader mặc định). Server chỉ LIỆT KÊ tool của role đó,
// và vẫn TỪ CHỐI nếu client gọi thẳng tool ngoài role (client có thể không tôn trọng danh sách).
// Không ghi gì ra stdout ngoài giao thức MCP; log ra stderr và outputs/audit.jsonl.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema, GetPromptRequestSchema, ListPromptsRequestSchema,
  ListResourcesRequestSchema, ListToolsRequestSchema, ReadResourceRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import { createConnector, LANG_MAP } from "./connector.js";
import { executeToolUse, toolsForRoute } from "./tools.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const ROLE_ROUTE = { reader: "qa", sync: "sync" };

export function createSonarMcpServer({ role = "reader", connector, audit = () => {}, snapshotDir = path.join(HERE, "snapshots") } = {}) {
  const route = ROLE_ROUTE[role];
  if (!route) throw new Error(`SONAR_MCP_ROLE "${role}" không hợp lệ, chọn: ${Object.keys(ROLE_ROUTE).join(", ")}`);
  const server = new Server(
    { name: "sonar-rules", version: "1.0.0" },
    { capabilities: { tools: {}, resources: {}, prompts: {} } },
  );
  let seq = 0;

  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: toolsForRoute(route).map((t) => ({ name: t.name, description: t.description, inputSchema: t.input_schema })),
  }));

  server.setRequestHandler(CallToolRequestSchema, async (req) => {
    const block = { type: "tool_use", id: `mcp_${++seq}`, name: req.params.name, input: req.params.arguments ?? {} };
    const { result, stage } = await executeToolUse(block, { route, connector, audit, snapshotDir });
    audit({ ts: new Date().toISOString(), layer: "mcp", role, tool: block.name, stage, is_error: result.is_error });
    return { content: [{ type: "text", text: result.content }], isError: result.is_error };
  });

  server.setRequestHandler(ListResourcesRequestSchema, async () => ({
    resources: [
      { uri: "sonar://languages", name: "Bảng gộp ngôn ngữ", description: "Ngôn ngữ người dùng → language key của Sonar (jsx→js, tsx→ts, scss→css, html→web).", mimeType: "application/json" },
      { uri: "sonar://snapshots/latest", name: "Snapshot rule mới nhất", description: "Tóm tắt snapshot gần nhất do save_rules_snapshot ghi (không kèm danh sách rule).", mimeType: "application/json" },
    ],
  }));

  server.setRequestHandler(ReadResourceRequestSchema, async (req) => {
    const { uri } = req.params;
    let body;
    if (uri === "sonar://languages") body = LANG_MAP;
    else if (uri === "sonar://snapshots/latest") {
      const ledger = path.join(snapshotDir, "_idempotency.json");
      const entries = fs.existsSync(ledger) ? Object.entries(JSON.parse(fs.readFileSync(ledger, "utf8"))) : [];
      const last = entries.sort((a, b) => a[1].fetched_at.localeCompare(b[1].fetched_at)).at(-1);
      body = last ? { idempotency_key: last[0], ...last[1] } : { note: "Chưa có snapshot. Chạy: node thuc_hanh_sonar_tools/run.js sync" };
    } else throw new Error(`Resource ${uri} không tồn tại. Có: sonar://languages, sonar://snapshots/latest`);
    return { contents: [{ uri, mimeType: "application/json", text: JSON.stringify(body, null, 2) }] };
  });

  server.setRequestHandler(ListPromptsRequestSchema, async () => ({
    prompts: [{ name: "answer_with_rules", description: "Hỏi về rule SonarQube của html/js/jsx/ts/tsx/java/css/scss, trả lời có dẫn mã rule.", arguments: [{ name: "question", description: "Câu hỏi của người dùng", required: true }] }],
  }));

  server.setRequestHandler(GetPromptRequestSchema, async (req) => {
    if (req.params.name !== "answer_with_rules") throw new Error(`Prompt ${req.params.name} không tồn tại. Có: answer_with_rules`);
    const q = String(req.params.arguments?.question ?? "").slice(0, 500);
    return {
      messages: [{ role: "user", content: { type: "text", text: `Dùng tool sonar-rules (count_rules để đếm, search_rules để liệt kê, get_rule cho một mã rule) để trả lời, dẫn mã rule, nói rõ Sonar gộp jsx→js, tsx→ts, scss→css.\n<question>${q}</question>` } }],
    };
  });

  return server;
}

// Chạy trực tiếp: node thuc_hanh_sonar_tools/mcp_server.js
if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const outDir = path.join(HERE, "outputs");
  fs.mkdirSync(outDir, { recursive: true });
  const audit = (e) => fs.appendFileSync(path.join(outDir, "audit.jsonl"), JSON.stringify(e) + "\n");
  const role = process.env.SONAR_MCP_ROLE ?? "reader";
  const server = createSonarMcpServer({ role, connector: createConnector({ audit }), audit });
  await server.connect(new StdioServerTransport());
  console.error(`[sonar-rules] MCP server chạy qua stdio, role=${role}`);
}
