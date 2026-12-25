// P01 case study: extract acceptance criteria as JSON, validated before use.
// Usage: npm run m1:extract    (3 stories ≈ 3–6 calls)
// Story US-103 is missing a fact on purpose: a good output lists it under "unknowns".
import * as extractAc from "./prompts/extractAc.js";
import { ACCEPTANCE_CRITERIA, OutputInvalid } from "./schemas.js";
import { callValidated, claudeModel } from "./validatedCall.js";

const STORIES = {
  "US-101":
    "As a customer I want to reset my password by email. The reset link expires after 30 minutes. " +
    "If the email is not registered, show the same success message to avoid account enumeration.",
  "US-102":
    "As an admin I want to export the audit log to CSV. Only users with the Auditor role can see the Export button. " +
    "The file name must include the export date.",
  "US-103": "As a user I want to upload an avatar. Large files should be rejected.", // 'large' is undefined
};

for (const [sid, text] of Object.entries(STORIES)) {
  const trace = [];
  try {
    const out = await callValidated(claudeModel, extractAc.SYSTEM, extractAc.userTurn(text, sid), ACCEPTANCE_CRITERIA, trace);
    console.log(`== ${sid} (${extractAc.VERSION}) attempts=${trace.length}`);
    console.log(JSON.stringify(out, null, 2));
  } catch (e) {
    if (!(e instanceof OutputInvalid)) throw e;
    console.log(`== ${sid} FAILED VISIBLY: ${e.message}`);
  }
}
