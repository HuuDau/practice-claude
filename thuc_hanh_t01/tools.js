// T01 · Tool schemas. Model chỉ ĐỀ XUẤT gọi tool nào, với tham số gì. Host (file này) kiểm tra
// tham số theo input_schema rồi mới chạy. Sai thì trả is_error kèm lý do để model sửa.
//
// Định nghĩa tool theo đúng format `tools` của Messages API (name, description, input_schema),
// nên có thể đưa thẳng vào API khi có API key. Ở repo này model chạy qua `claude -p`,
// nên vòng gọi tool được dựng trong agent.js.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { schemaErrors } from "../m1_prompting/schemas.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ISSUES = JSON.parse(fs.readFileSync(path.join(HERE, "data", "issues.json"), "utf8"));
const STATUSES = ["open", "in_progress", "in_review", "done"];

export const TOOLS = [
  {
    name: "get_issue_status",
    description:
      "Tra trạng thái hiện tại của MỘT issue khi đã biết mã đầy đủ (ví dụ PAY-42): trả về tiêu đề, trạng thái, người phụ trách, độ ưu tiên, ngày cập nhật. " +
      "Dùng khi người dùng hỏi về một issue cụ thể. Không dùng để tìm issue theo từ khoá hay liệt kê nhiều issue: dùng search_issues. " +
      "Mã phải có tiền tố dự án viết hoa, dấu gạch ngang và số (PAY-42, HR-7). Chỉ có số (\"42\") là không hợp lệ: hỏi lại hoặc dùng search_issues để tìm mã đúng.",
    input_schema: {
      type: "object",
      additionalProperties: false,
      required: ["issue_id"],
      properties: {
        issue_id: { type: "string", pattern: "^[A-Z]+-[0-9]+$", description: "Mã issue đầy đủ, ví dụ PAY-42" },
      },
    },
  },
  {
    name: "search_issues",
    description:
      "Tìm issue theo từ khoá trong tiêu đề, có thể lọc theo trạng thái. Trả về tối đa `limit` kết quả (mã, tiêu đề, trạng thái). " +
      "Dùng khi chưa biết mã issue, hoặc cần liệt kê nhiều issue. Khi đã có mã đầy đủ thì dùng get_issue_status.",
    input_schema: {
      type: "object",
      additionalProperties: false,
      required: ["query"],
      properties: {
        query: { type: "string", minLength: 2, maxLength: 80, description: "Từ khoá trong tiêu đề, ví dụ \"lương\"" },
        status: { enum: STATUSES, description: "Lọc theo trạng thái (tuỳ chọn)" },
        limit: { type: "integer", minimum: 1, maximum: 10, description: "Số kết quả tối đa, mặc định 5" },
      },
    },
  },
];

const HANDLERS = {
  get_issue_status({ issue_id }) {
    const it = ISSUES.find((x) => x.id === issue_id);
    if (!it) {
      const prefix = issue_id.split("-")[0];
      const known = [...new Set(ISSUES.map((x) => x.id.split("-")[0]))];
      return error(`Không có issue ${issue_id}.` + (known.includes(prefix) ? ` Dự án ${prefix} có tồn tại: dùng search_issues để tìm mã đúng.` : ` Các dự án đang có: ${known.join(", ")}.`));
    }
    return ok(it);
  },
  search_issues({ query, status, limit = 5 }) {
    const q = query.toLowerCase();
    const hits = ISSUES.filter((x) => x.title.toLowerCase().includes(q) && (!status || x.status === status))
      .slice(0, limit).map(({ id, title, status: s }) => ({ id, title, status: s }));
    return ok({ count: hits.length, issues: hits });
  },
};

const ok = (data) => ({ is_error: false, content: JSON.stringify(data) });
const error = (reason) => ({ is_error: true, content: reason });

/**
 * Host kiểm tra rồi mới chạy. Thứ tự: tool có tồn tại → input là JSON object → input khớp input_schema → chạy.
 * Mọi lỗi trả về { is_error: true, content: lý do + cách sửa }, không throw, để model đọc và gọi lại.
 */
export function executeTool(name, inputJson) {
  const tool = TOOLS.find((t) => t.name === name);
  if (!tool) return { ...error(`Tool "${name}" không tồn tại. Các tool có: ${TOOLS.map((t) => t.name).join(", ")}.`), stage: "tool" };
  let input;
  try { input = typeof inputJson === "string" ? JSON.parse(inputJson) : inputJson; } catch (e) {
    return { ...error(`input_json không phải JSON hợp lệ: ${e.message}. Gửi lại một object JSON theo input_schema của ${name}.`), stage: "json" };
  }
  if (!input || typeof input !== "object" || Array.isArray(input)) return { ...error(`input của ${name} phải là một object JSON.`), stage: "json" };
  const errs = schemaErrors(input, tool.input_schema);
  if (errs.length) return { ...error(`Tham số không hợp lệ với input_schema của ${name}: ${errs.join("; ")}. Sửa tham số rồi gọi lại.`), stage: "schema", input };
  return { ...HANDLERS[name](input), stage: "run", input };
}
