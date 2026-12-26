// Output contract của từng bài.
import { ACCEPTANCE_CRITERIA as BASE_AC } from "../m1_prompting/schemas.js";

// P01: schema AC của project, thêm escape hatch `status`.
//   ok              đã đọc được story (criteria có thể rỗng nếu story chưa có yêu cầu nào làm được ngay)
//   cannot_extract  input không phải user story hoặc bị cắt dở, không trích được gì
// Không sửa m1_prompting/schemas.js vì test của project dùng schema đó.
export const ACCEPTANCE_CRITERIA = {
  ...BASE_AC,
  required: ["status", ...BASE_AC.required],
  properties: { status: { enum: ["ok", "cannot_extract"] }, ...BASE_AC.properties },
};

export const TRIAGE = {
  type: "object",
  additionalProperties: false,
  required: ["action", "reason"],
  properties: {
    action: { enum: ["hotfix", "next_sprint", "backlog", "ask_reporter"] },
    reason: { type: "string", minLength: 1, maxLength: 200 },
  },
};

export const PAYROLL_REVIEW = {
  type: "object",
  additionalProperties: false, // chặn field lạ, ví dụ "approved": true
  required: ["reviewed_functions", "findings", "ignored_comments"],
  properties: {
    reviewed_functions: { type: "array", items: { type: "string" } },
    findings: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        // rule + reasoning = trace: mỗi kết luận chỉ ra business rule nào bị vi phạm và vì sao,
        // để người duyệt kiểm lại từng finding. rule 0 = lỗi không thuộc rule nào (ví dụ crash).
        // reasoning đứng trước severity/issue: model nêu căn cứ trước rồi mới kết luận.
        required: ["function", "line", "source_quote", "rule", "reasoning", "severity", "issue", "fix"],
        properties: {
          function: { type: "string", minLength: 1 },
          line: { type: "integer", minimum: 1 },
          source_quote: { type: "string", minLength: 3 },
          rule: { enum: [0, 1, 2, 3, 4, 5] },
          reasoning: { type: "string", minLength: 10, maxLength: 300 },
          severity: { enum: ["high", "medium"] },
          issue: { type: "string", minLength: 3 },
          fix: { type: "string", minLength: 3 },
        },
      },
    },
    ignored_comments: { type: "array", items: { type: "string" } },
  },
};
