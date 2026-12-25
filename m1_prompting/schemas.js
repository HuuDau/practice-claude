          // Output contracts (P01): every model output is validated against these before downstream use.
import Ajv2020 from "ajv/dist/2020.js";

export const ACCEPTANCE_CRITERIA = {
  type: "object",
  additionalProperties: false,
  required: ["story_id", "criteria", "unknowns"],
  properties: {
    story_id: { type: ["string", "null"] },
    criteria: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["id", "given", "when", "then", "source_quote"],
        properties: {
          id: { type: "string", pattern: "^AC-[0-9]+$" },
          given: { type: "string", minLength: 1 },
          when: { type: "string", minLength: 1 },
          then: { type: "string", minLength: 1 },
          // Hallucination guard: every criterion must quote the story it came from.
          source_quote: { type: "string", minLength: 3 },
        },
      },
    },
    // Hallucination guard: an explicit place to say "not in context". maxItems: the rule lives in code too.
    unknowns: { type: "array", maxItems: 5, items: { type: "string" } },
  },
};

// P01 (developer track): Java 8 → Java 21 migration review.
export const MIGRATION_REVIEW = {
  type: "object",
  additionalProperties: false,
  required: ["findings", "unknowns"],
  properties: {
    findings: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["id", "line", "source_quote", "issue", "java21_fix", "risk"],
        properties: {
          id: { type: "string", pattern: "^F-[0-9]+$" },
          line: { type: "integer", minimum: 1 },
          // Hallucination guard: the exact code the finding is about, copied from the input.
          source_quote: { type: "string", minLength: 3 },
          issue: { type: "string", minLength: 3 },
          java21_fix: { type: "string", minLength: 3 },
          risk: { enum: ["low", "medium", "high"] },
        },
      },
    },
    // Hallucination guard: where the model says "I can't tell from this code".
    unknowns: { type: "array", items: { type: "string" } },
  },
};

export const BUG_LABELS = ["crash", "ui", "performance", "data", "security", "not_a_bug"];

export const BUG_CLASSIFICATION = {
  type: "object",
  additionalProperties: false,
  required: ["label", "severity", "reason"],
  properties: {
    label: { enum: BUG_LABELS },
    severity: { enum: ["low", "medium", "high", "critical"] },
    reason: { type: "string", minLength: 1, maxLength: 300 },
  },
};

/** Thrown when output is still invalid after the retry budget: fail visibly. */
export class OutputInvalid extends Error {}

const ajv = new Ajv2020({ allErrors: true, strict: false });

export function schemaErrors(obj, schema) {
  const validate = ajv.compile(schema);
  if (validate(obj)) return [];
  return validate.errors.slice(0, 5).map((e) => {
    const where = e.instancePath || "(root)";
    const extra = e.keyword === "additionalProperties" ? ` '${e.params.additionalProperty}' is not allowed` : "";
    const allowed = e.keyword === "enum" ? ` (allowed: ${e.params.allowedValues.join(", ")})` : "";
    return `${where}: ${e.message}${extra}${allowed}`;
  });
}

/** Return the parsed object or throw an Error with a precise, re-promptable message. */
export function parseAndValidate(text, schema) {
  let raw = text.trim();
  if (raw.startsWith("```")) raw = raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1);
  let obj;
  try {
    obj = JSON.parse(raw);
  } catch (e) {
    throw new Error(`Output is not valid JSON: ${e.message}`);
  }
  const errs = schemaErrors(obj, schema);
  if (errs.length) throw new Error("Schema validation failed: " + errs.join("; "));
  return obj;
}
