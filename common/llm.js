// Shared Claude client. Prompts are code: the model is pinned here, not scattered.
//
// Two backends, chosen automatically:
//   api          ANTHROPIC_API_KEY is set → Claude API (paid separately from a Claude plan)
//   claude-code  no API key → Claude Code CLI in print mode (`claude -p`), signed in with your
//                Pro/Max plan, so calls count against the plan's usage limits instead of API credits.
// Force one with LLM_BACKEND=api | claude-code.
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export const BACKEND = process.env.LLM_BACKEND ?? (process.env.ANTHROPIC_API_KEY ? "api" : "claude-code");
// Pin the model per eval run. Claude Code accepts aliases (sonnet, opus, haiku) or full model ids.
export const MODEL = process.env.CLAUDE_MODEL ?? (BACKEND === "api" ? "claude-sonnet-5-5" : "sonnet");
export const MAX_TOKENS = 1024;

let _client;
export async function client() {
  if (!_client) {
    const { default: Anthropic } = await import("@anthropic-ai/sdk"); // lazy: offline tests need no key
    _client = new Anthropic();
  }
  return _client;
}

// Structured outputs: when a caller passes a JSON Schema, the model is constrained to it
// (API: output_config.format, CLI: --json-schema). Keywords the API cannot enforce
// (minLength, minimum, maxItems...) are stripped from what is sent; Ajv still checks them
// in code afterwards (validatedCall.js). LLM_STRUCTURED=off turns this off for comparisons.
export const STRUCTURED = process.env.LLM_STRUCTURED !== "off";

/** Schema in the form the API accepts, or null when structured outputs are off / not wanted. */
export async function apiSchema(schema) {
  if (!STRUCTURED || !schema) return null;
  const { jsonSchemaOutputFormat } = await import("@anthropic-ai/sdk/helpers/json-schema");
  return jsonSchemaOutputFormat(schema).schema;
}

/** One model call. Returns the text content (JSON text when opts.schema is given). */
export async function complete(system, messages, opts = {}) {
  return BACKEND === "api" ? completeViaApi(system, messages, opts) : completeViaClaudeCode(system, messages, opts);
}

async function completeViaApi(system, messages, { maxTokens = MAX_TOKENS, schema, ...rest } = {}) {
  const c = await client();
  const strict = await apiSchema(schema);
  // temperature 0 for reproducible evals
  const resp = await c.messages.create({
    model: MODEL, max_tokens: maxTokens, temperature: 0, system, messages,
    ...(strict ? { output_config: { format: { type: "json_schema", schema: strict } } } : {}),
    ...rest,
  });
  // A response that did not finish normally may hold cut-off or non-matching JSON: return nothing,
  // so validatedCall reports it and re-prompts once instead of using it.
  if (strict && resp.stop_reason !== "end_turn") return "";
  const texts = resp.content.filter((b) => b.type === "text").map((b) => b.text);
  return strict ? (texts.at(-1) ?? "") : texts.join("");
}

// ---------------------------------------------------------------- Claude Code backend

/**
 * `claude -p` takes one prompt, so a multi-turn conversation (e.g. a retry after a validation
 * error) is replayed as a transcript, then the latest user message.
 */
export function flattenMessages(messages) {
  const text = (m) => (typeof m.content === "string" ? m.content : m.content.map((b) => b.text ?? "").join(""));
  if (messages.length === 1) return text(messages[0]);
  const history = messages.slice(0, -1).map((m) => `<turn role="${m.role}">\n${text(m)}\n</turn>`).join("\n");
  return `<conversation_so_far>\n${history}\n</conversation_so_far>\n\n${text(messages.at(-1))}`;
}

export function claudeArgs(systemFile, schema = null) {
  return [
    "-p",                                  // print mode: one answer, then exit
    "--system-prompt-file", systemFile,    // OUR system prompt replaces Claude Code's default one
    "--tools", "",                         // no tools: a plain model call, like the API
    "--output-format", "json",
    "--model", MODEL,
    "--no-session-persistence",
    "--setting-sources", "",               // ignore user/project settings (hooks, permissions)
    "--strict-mcp-config",                 // no MCP servers
    ...(schema ? ["--json-schema", JSON.stringify(schema)] : []), // structured output
  ];
}

export class UsageLimitError extends Error {}

export function parseClaudeOutput(stdout) {
  let data;
  try {
    data = JSON.parse(stdout.trim().split("\n").filter(Boolean).at(-1));
  } catch {
    throw new Error(`Claude Code returned non-JSON output:\n${stdout.slice(0, 500)}`);
  }
  if (data.is_error) {
    const msg = String(data.result ?? data.subtype ?? "unknown error");
    if (/limit|usage|rate/i.test(msg) && !/auth/i.test(msg)) throw new UsageLimitError(`Claude plan usage limit: ${msg}`);
    if (/auth|log ?in|sign(ed)? in/i.test(msg)) throw new Error(`Claude Code is not signed in. Run \`claude\` once and log in with your Pro account.\n${msg}`);
    throw new Error(`Claude Code error: ${msg}`);
  }
  // With --json-schema the CLI puts the schema-constrained object in structured_output.
  if (data.structured_output !== undefined && data.structured_output !== null) return JSON.stringify(data.structured_output);
  return String(data.result ?? "");
}

function runClaude(args, input) {
  const bin = process.env.CLAUDE_BIN ?? "claude";
  const opts = { cwd: os.tmpdir() }; // cwd outside the repo: no project CLAUDE.md is picked up
  let child;
  if (/\.m?js$/.test(bin)) {
    // A JS stand-in (offline tests): run it with this Node, never via the OS file association.
    child = spawn(process.execPath, [bin, ...args], opts);
  } else if (process.platform === "win32") {
    // On Windows an npm-installed `claude` is a .cmd shim, which needs a shell; quote every arg ("" stays an empty arg).
    // Inner quotes (the --json-schema JSON) are escaped as \" so the CLI receives them literally.
    child = spawn([bin, ...args].map((a) => `"${a.replace(/"/g, '\\"')}"`).join(" "), { ...opts, shell: true });
  } else {
    child = spawn(bin, args, opts);
  }
  return new Promise((resolve, reject) => {
    let out = "", err = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (err += d));
    child.on("error", (e) =>
      reject(e.code === "ENOENT" ? new Error("`claude` not found. Install Claude Code: npm i -g @anthropic-ai/claude-code") : e));
    child.on("close", (code) => (out.trim() ? resolve(out) : reject(new Error(`claude exited with code ${code}: ${err.slice(0, 500)}`))));
    child.stdin.end(input); // prompt goes via stdin: no command-line length limit
  });
}

async function completeViaClaudeCode(system, messages, { schema } = {}) {
  const systemFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "l2c-")), "system.txt");
  fs.writeFileSync(systemFile, system, "utf8");
  try {
    return parseClaudeOutput(await runClaude(claudeArgs(systemFile, await apiSchema(schema)), flattenMessages(messages)));
  } finally {
    fs.rmSync(path.dirname(systemFile), { recursive: true, force: true });
  }
}

// ---------------------------------------------------------------- helpers

export function readJsonl(file) {
  return fs.readFileSync(file, "utf8").split("\n").filter((l) => l.trim()).map((l) => JSON.parse(l));
}

export function stamp() {
  return new Date().toISOString().slice(0, 16).replace(/[-:T]/g, "").replace(/^(\d{8})/, "$1_");
}
