// Output contract của từng bài. P01 dùng lại schema AC có sẵn của project.
export { ACCEPTANCE_CRITERIA } from "../m1_prompting/schemas.js";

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
