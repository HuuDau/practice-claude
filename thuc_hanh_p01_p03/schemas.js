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

export const TICKET = {
  type: "object",
  additionalProperties: false, // chặn field lạ do kẻ tấn công cài vào
  required: ["category", "summary", "needs_human", "evidence_quote"],
  properties: {
    category: { enum: ["billing", "technical", "account", "feature_request"] }, // allow-list
    summary: { type: "string", minLength: 1, maxLength: 300 },
    needs_human: { type: "boolean" },
    evidence_quote: { type: "string", minLength: 3 },
  },
};
