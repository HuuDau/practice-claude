#!/usr/bin/env node
// Stand-in for the `claude` CLI in offline tests. Mimics `claude -p --output-format json`.
import fs from "node:fs";
const args = process.argv.slice(2);
const sys = fs.readFileSync(args[args.indexOf("--system-prompt-file") + 1], "utf8");
let input = "";
process.stdin.on("data", (d) => (input += d));
process.stdin.on("end", () => {
  // total_cost_usd / duration_ms like the real CLI, so per-call logging can be tested offline.
  const out = (result, is_error = false) => console.log(JSON.stringify({ type: "result", is_error, result, args, total_cost_usd: 0.0012, duration_ms: 7 }));
  if (process.env.FAKE_MODE === "limit") return out("Claude usage limit reached · resets 5pm", true);
  if (args[args.indexOf("--tools") + 1] !== "") return out("tools must be disabled", true);
  if (sys.includes("You triage incoming bug reports")) {
    // first attempt invalid, valid after it sees the validation error → exercises retry via transcript
    if (process.env.FAKE_MODE === "retry" && !input.includes("<validation_error>")) return out("sure! here you go");
    const label = /crash|freez|500|exception/i.test(input) ? "crash" : "ui";
    return out(JSON.stringify({ label, severity: "high", reason: "fake" }));
  }
  if (sys.includes("Java")) {
    // naive reviewer: flag lines with known legacy APIs (handles "  12| code" numbered input)
    const findings = [];
    input.split("\n").forEach((raw) => {
      const m = raw.match(/^\s*(\d+)\|\s?(.*)$/);
      const code = m ? m[2] : raw;
      if (/javax\.|sun\.misc|new Integer\(|new Long\(|createCriteria/.test(code)) {
        const line = m ? Number(m[1]) : 1; // un-numbered input: the fake cannot count lines either
        findings.push({ id: `F-${findings.length + 1}`, line, source_quote: code.trim(), issue: "legacy API", java21_fix: "replace", risk: "high" });
      }
    });
    return out(JSON.stringify({ findings, unknowns: ["Which LegacyCrypto version?"] }));
  }
  out(JSON.stringify({ story_id: null, criteria: [], unknowns: ["fake"] }));
});
