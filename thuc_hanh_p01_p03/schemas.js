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
        required: ["function", "line", "severity", "source_quote", "issue", "fix"],
        properties: {
          function: { type: "string", minLength: 1 },
          line: { type: "integer", minimum: 1 },
          severity: { enum: ["high", "medium"] },
          source_quote: { type: "string", minLength: 3 },
          issue: { type: "string", minLength: 3 },
          fix: { type: "string", minLength: 3 },
        },
      },
    },
    ignored_comments: { type: "array", items: { type: "string" } },
  },
};
