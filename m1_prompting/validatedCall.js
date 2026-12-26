// Validate the output before any downstream use; bounded re-prompt; fail visibly.
//
// Gateway rules implemented here (Evaluation gateway · Prompting):
// - Max retries: re-prompt with the *exact* validation error, at most 2 attempts in total.
// - Never resend an identical prompt expecting a different result.
// - Infinite-loop guard: no open-ended self-correction; after the budget we throw OutputInvalid.
import { OutputInvalid, parseAndValidate } from "./schemas.js";

export const MAX_ATTEMPTS = 2;

/**
 * @param {(system: string, messages: object[]) => Promise<string>|string} model  injectable for offline tests
 */
export async function callValidated(model, system, user, schema, trace = null) {
  let messages = [{ role: "user", content: user }];
  let lastError;
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    const text = await model(system, messages, schema);
    try {
      const obj = parseAndValidate(text, schema);
      trace?.push({ attempt, status: "valid" });
      return obj;
    } catch (e) {
      lastError = e.message;
      trace?.push({ attempt, status: "invalid", error: lastError });
      // The retry is a *different* prompt: it carries the exact error.
      messages = [
        ...messages,
        { role: "assistant", content: text },
        { role: "user", content: `<validation_error>${lastError}</validation_error>\nReturn the corrected JSON object only.` },
      ];
    }
  }
  throw new OutputInvalid(`Still invalid after ${MAX_ATTEMPTS} attempts: ${lastError}`);
}

/** Real model. The schema is also sent as a structured-output constraint; parseAndValidate still checks it. */
export async function claudeModel(system, messages, schema) {
  const { complete } = await import("../common/llm.js");
  return complete(system, messages, { schema });
}
