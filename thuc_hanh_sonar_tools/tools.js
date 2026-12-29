// Tool cho agent hỏi đáp về rule SonarQube (html, js, jsx, ts, tsx, java, css, scss).
// Thiết kế (xem README.md mục 1 và 6):
//   - mỗi ý định người dùng một tool: tìm danh sách / xem một rule / đếm / lưu snapshot
//   - input có kiểu chặt (enum, pattern, min/max, additionalProperties: false); host kiểm tra bằng Ajv trước khi chạy
//   - output phân trang hoặc cắt ngắn, định danh dễ đọc (mã rule như java:S1481)
//   - thao tác ghi duy nhất (save_rules_snapshot) bắt buộc idempotency_key
//   - quyền theo route trong permissions.json: allow chạy ngay, ask cần người duyệt, deny/default từ chối
//   - mọi lỗi trả về is_error kèm cách sửa
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { schemaErrors } from "../m1_prompting/schemas.js";
import { DeniedError, LANG_INPUTS, LANG_MAP, SonarHttpError, toSonarLangs } from "./connector.js";

export const MAX_RESULT_CHARS = 4000;

const LANGUAGES = {
  type: "array",
  items: { type: "string", enum: LANG_INPUTS },
  minItems: 1,
  maxItems: 8,
  description: "Ngôn ngữ người dùng nhắc tới. Sonar gộp jsx vào js, tsx vào ts, scss vào css; html là ngôn ngữ 'web' của Sonar.",
};
const RULE_TYPE = { type: "string", enum: ["BUG", "VULNERABILITY", "CODE_SMELL", "SECURITY_HOTSPOT"], description: "Loại rule. Bỏ trống nếu người dùng không nói." };
const SEVERITY = { type: "string", enum: ["BLOCKER", "CRITICAL", "MAJOR", "MINOR", "INFO"], description: "Mức độ (severity kiểu cũ của Sonar). Bỏ trống nếu người dùng không nói." };

export const TOOLS = [
  {
    name: "search_rules",
    access: "read",
    description:
      "Tìm và liệt kê rule SonarQube mới nhất theo ngôn ngữ, từ khoá, loại và mức độ. " +
      "Dùng khi người dùng muốn DANH SÁCH rule, ví dụ 'rule nào về selector cho scss', 'liệt kê rule BUG mức BLOCKER của java'. " +
      "Không dùng để đếm tổng (dùng count_rules) và không dùng khi đã biết mã rule cụ thể (dùng get_rule). " +
      "Kết quả phân trang: mỗi trang tối đa 25 rule; khi has_more là true thì gọi lại với page = next_page.",
    input_schema: {
      type: "object",
      additionalProperties: false,
      required: ["languages"],
      properties: {
        languages: LANGUAGES,
        query: { type: "string", minLength: 2, maxLength: 80, description: "Từ khoá TIẾNG ANH có trong tên rule, ví dụ 'selector', 'unused', 'alt'. Sonar chỉ tìm theo tên rule tiếng Anh." },
        type: RULE_TYPE,
        severity: SEVERITY,
        page: { type: "integer", minimum: 1, maximum: 100, description: "Trang, bắt đầu từ 1. Mặc định 1." },
        page_size: { type: "integer", minimum: 1, maximum: 25, description: "Số rule mỗi trang, 1–25. Mặc định 10." },
      },
    },
    example: { languages: ["scss"], query: "selector", page_size: 5 },
  },
  {
    name: "get_rule",
    access: "read",
    description:
      "Xem chi tiết MỘT rule SonarQube. Dùng khi người dùng đã nêu mã rule, ví dụ java:S1481, javascript:S1481, typescript:S6481, css:S4664, Web:ImgWithoutAltCheck. " +
      "Trả về tên, ngôn ngữ, loại, mức độ, impact, tag, tham số và link. " +
      "Không dùng để tìm theo từ khoá (dùng search_rules). Cần xem nhiều rule thì gọi nhiều get_rule song song trong cùng một lượt.",
    input_schema: {
      type: "object",
      additionalProperties: false,
      required: ["rule_key"],
      properties: {
        rule_key: {
          type: "string",
          pattern: "^[A-Za-z]+:[A-Za-z0-9_]+$",
          description: "Mã rule dạng <repo>:<id>. Tiền tố repo: java, javascript (cả jsx), typescript (cả tsx), css (cả scss), Web (html).",
        },
      },
    },
    example: { rule_key: "javascript:S1481" },
  },
  {
    name: "count_rules",
    access: "read",
    description:
      "Đếm số rule SonarQube hiện có, nhóm theo ngôn ngữ, loại hoặc mức độ. " +
      "Dùng khi người dùng hỏi 'bao nhiêu', 'tỉ lệ', 'so sánh số lượng'. Không dùng khi cần danh sách rule (dùng search_rules): tool này chỉ trả về con số.",
    input_schema: {
      type: "object",
      additionalProperties: false,
      required: ["languages", "group_by"],
      properties: {
        languages: LANGUAGES,
        group_by: { type: "string", enum: ["language", "type", "severity"], description: "Nhóm kết quả theo ngôn ngữ, loại hay mức độ." },
        type: RULE_TYPE,
        severity: SEVERITY,
      },
    },
    example: { languages: ["java", "tsx"], group_by: "type" },
  },
  {
    name: "save_rules_snapshot",
    access: "write",
    description:
      "Tải TOÀN BỘ rule mới nhất của các ngôn ngữ đã chọn và ghi thành một file snapshot JSON trong thư mục snapshots/. " +
      "Đây là thao tác GHI: bắt buộc idempotency_key; gọi lại với cùng key thì trả lại snapshot cũ, không tải và không ghi lại. " +
      "Dùng khi đồng bộ định kỳ (route sync). Không dùng để trả lời câu hỏi.",
    input_schema: {
      type: "object",
      additionalProperties: false,
      required: ["languages", "idempotency_key"],
      properties: {
        languages: LANGUAGES,
        idempotency_key: { type: "string", pattern: "^[A-Za-z0-9_-]{8,64}$", description: "Khoá chống ghi trùng, 8–64 ký tự chữ, số, _ hoặc -. Cùng một yêu cầu thì dùng lại cùng key." },
      },
    },
    example: { languages: ["java", "js", "ts", "html", "css"], idempotency_key: "sync-20261228" },
  },
];

// Quyền tool theo route: permissions.json (allow / ask / deny, default deny). Agent hỏi đáp không có quyền ghi;
// job đồng bộ được ghi nhưng phải có người duyệt (ask).
export const PERMISSIONS = JSON.parse(fs.readFileSync(new URL("./permissions.json", import.meta.url), "utf8"));

/** Quyết định cho một tool trong một route: "allow" | "ask" | "deny". deny thắng ask, ask thắng allow. */
export function decide(route, toolName, perms = PERMISSIONS) {
  const r = perms.routes[route];
  if (!r) return "deny";
  if (r.deny?.includes(toolName)) return "deny";
  if (r.ask?.includes(toolName)) return "ask";
  if (r.allow?.includes(toolName)) return "allow";
  return perms.default ?? "deny";
}

// Route → tool model được thấy (allow + ask). Tool bị deny không được liệt kê.
export const ROUTES = Object.fromEntries(Object.keys(PERMISSIONS.routes).map((route) =>
  [route, TOOLS.map((t) => t.name).filter((n) => decide(route, n) !== "deny")]));
export const toolsForRoute = (route) => TOOLS.filter((t) => (ROUTES[route] ?? []).includes(t.name));

// ---------------------------------------------------------------- output: gọn, đọc được, có giới hạn

const clip = (s, n = 160) => (s == null ? null : String(s).length > n ? String(s).slice(0, n) + "…" : String(s));
const impacts = (r) => (r.impacts ?? []).map((i) => `${i.softwareQuality}:${i.severity}`);
const ruleItem = (r) => ({ key: r.key, name: clip(r.name), language: r.langName ?? r.lang, type: r.type, severity: r.severity, impacts: impacts(r) });

/** JSON không vượt MAX_RESULT_CHARS: bớt phần tử cuối của items và ghi rõ là đã cắt. */
export function fit(obj, max = MAX_RESULT_CHARS) {
  const s = JSON.stringify(obj);
  if (s.length <= max) return s;
  if (Array.isArray(obj.items)) {
    const o = { ...obj, items: [...obj.items], truncated: true, hint: "" };
    while (o.items.length && JSON.stringify(o).length > max - 120) o.items.pop();
    o.hint = `Đã cắt còn ${o.items.length} mục để vừa giới hạn ${max} ký tự. Giảm page_size hoặc thêm bộ lọc.`;
    return JSON.stringify(o);
  }
  return JSON.stringify({ truncated: true, preview: s.slice(0, max - 80) });
}

const mergedNote = (langs) => {
  const merged = langs.filter((l) => LANG_MAP[l] !== l);
  return merged.length ? `Sonar gộp: ${merged.map((l) => `${l}→${LANG_MAP[l]}`).join(", ")}.` : undefined;
};

// ---------------------------------------------------------------- handlers

const FACET = { language: "languages", type: "types", severity: "severities" };

const HANDLERS = {
  async search_rules(input, { connector }) {
    const page = input.page ?? 1;
    const page_size = input.page_size ?? 10;
    const r = await connector.request("GET", "api/rules/search", {
      languages: toSonarLangs(input.languages).join(","),
      q: input.query, types: input.type, severities: input.severity,
      p: page, ps: page_size, f: "name,lang,langName,severity,impacts", s: "key", asc: "true",
    });
    const has_more = page * page_size < r.total;
    return {
      total: r.total, page, page_size, has_more, next_page: has_more ? page + 1 : null,
      note: mergedNote(input.languages),
      items: (r.rules ?? []).map(ruleItem),
    };
  },

  async get_rule(input, { connector }) {
    let r;
    try { r = (await connector.request("GET", "api/rules/show", { key: input.rule_key })).rule; }
    catch (e) {
      if (e instanceof SonarHttpError && (e.status === 404 || e.status === 400)) {
        throw new ToolError(`Không có rule "${input.rule_key}" trên ${connector.host()}. Kiểm tra tiền tố repo (JS là "javascript:", TS là "typescript:", HTML là "Web:", SCSS dùng "css:"), hoặc gọi search_rules với từ khoá để tìm mã đúng.`);
      }
      throw e;
    }
    const { baseUrl, organization } = connector.config;
    return {
      key: r.key, name: clip(r.name, 200), language: r.langName ?? r.lang, type: r.type, severity: r.severity,
      impacts: impacts(r), clean_code_attribute: r.cleanCodeAttribute ?? null,
      tags: [...new Set([...(r.sysTags ?? []), ...(r.tags ?? [])])].slice(0, 10),
      params: (r.params ?? []).slice(0, 5).map((p) => ({ key: p.key, default: clip(p.defaultValue, 60) })),
      status: r.status, created_at: r.createdAt,
      url: organization ? `${baseUrl}/organizations/${organization}/rules?open=${encodeURIComponent(r.key)}&rule_key=${encodeURIComponent(r.key)}` : `${baseUrl}/coding_rules?open=${encodeURIComponent(r.key)}`,
      note: "Mô tả đầy đủ của rule không có trong API public; xem link.",
    };
  },

  async count_rules(input, { connector }) {
    const sonar = toSonarLangs(input.languages);
    const r = await connector.request("GET", "api/rules/search", {
      languages: sonar.join(","), types: input.type, severities: input.severity, ps: 1, facets: FACET[input.group_by],
    });
    let values = r.facets?.find((f) => f.property === FACET[input.group_by])?.values ?? [];
    // Facet ngôn ngữ của Sonar không lọc theo languages: chỉ giữ ngôn ngữ đã hỏi và ghi rõ input nào gộp vào đâu.
    if (input.group_by === "language") {
      values = values.filter((v) => sonar.includes(v.val)).map((v) => ({
        val: v.val, inputs: input.languages.filter((l) => LANG_MAP[l] === v.val), count: v.count,
      }));
    }
    return {
      total: r.total, group_by: input.group_by,
      filters: { type: input.type ?? null, severity: input.severity ?? null },
      note: mergedNote(input.languages),
      counts: values.filter((v) => v.count > 0).map((v) => ({ value: v.val, ...(v.inputs ? { inputs: v.inputs } : {}), count: v.count })),
    };
  },

  async save_rules_snapshot(input, { connector, snapshotDir }) {
    if (!snapshotDir) throw new ToolError("Host chưa cấu hình thư mục snapshot (snapshotDir).");
    fs.mkdirSync(snapshotDir, { recursive: true });
    const sonar = toSonarLangs(input.languages).sort();
    const requestHash = crypto.createHash("sha256").update(sonar.join(",")).digest("hex").slice(0, 12);
    const ledgerFile = path.join(snapshotDir, "_idempotency.json");
    const ledger = fs.existsSync(ledgerFile) ? JSON.parse(fs.readFileSync(ledgerFile, "utf8")) : {};
    const prev = ledger[input.idempotency_key];
    if (prev) {
      if (prev.request_hash !== requestHash) {
        throw new ToolError(`idempotency_key "${input.idempotency_key}" đã dùng cho yêu cầu khác (languages ${prev.languages.join(",")}). Dùng key mới cho yêu cầu mới.`);
      }
      return { replayed: true, ...prev, note: "Cùng idempotency_key: trả lại snapshot đã có, không tải và không ghi lại." };
    }
    const rules = [];
    let total = 0;
    for (let p = 1; p <= 20; p++) {
      const r = await connector.request("GET", "api/rules/search", {
        languages: sonar.join(","), p, ps: 500, f: "name,lang,langName,severity,impacts,sysTags,cleanCodeAttribute", s: "key", asc: "true",
      });
      total = r.total;
      rules.push(...(r.rules ?? []).map((x) => ({ ...ruleItem(x), name: x.name, tags: x.sysTags ?? [] })));
      if (rules.length >= total || !(r.rules ?? []).length) break;
    }
    const by_language = {};
    for (const r of rules) by_language[r.language] = (by_language[r.language] ?? 0) + 1;
    const fetched_at = new Date().toISOString();
    const file = `rules_${fetched_at.slice(0, 10)}_${input.idempotency_key}.json`;
    const body = { fetched_at, source: connector.config.baseUrl, organization: connector.config.organization, languages: sonar, requested: input.languages, total, rules };
    const tmp = path.join(snapshotDir, file + ".tmp");
    fs.writeFileSync(tmp, JSON.stringify(body, null, 1));
    fs.renameSync(tmp, path.join(snapshotDir, file)); // ghi nguyên tử: không để lại file dở dang
    const entry = { file, languages: sonar, total, saved: rules.length, by_language, fetched_at, request_hash: requestHash };
    ledger[input.idempotency_key] = entry;
    fs.writeFileSync(ledgerFile, JSON.stringify(ledger, null, 2));
    return { replayed: false, ...entry };
  },
};

export class ToolError extends Error {}

// ---------------------------------------------------------------- host: kiểm tra rồi mới chạy

/**
 * Chạy một khối tool_use và trả về khối tool_result cùng tool_use_id.
 * Thứ tự kiểm tra: tool tồn tại → tool được cấp cho route → input là object → input khớp schema → chạy.
 * Không bao giờ ném lỗi ra ngoài: mọi thất bại thành { is_error: true, content: <lý do + cách sửa> }.
 * @returns {{ result: {type:"tool_result", tool_use_id, content, is_error}, stage: string }}
 */
export async function executeToolUse(block, ctx) {
  const { route = "qa", audit = () => {} } = ctx;
  const out = (stage, content, is_error) => ({ result: { type: "tool_result", tool_use_id: block.id, content, is_error }, stage });
  const tool = TOOLS.find((t) => t.name === block.name);
  const allowed = ROUTES[route] ?? [];
  if (!tool) {
    return out("tool", `Tool "${block.name}" không tồn tại. Tool có trong route ${route}: ${allowed.join(", ")}.`, true);
  }
  const decision = decide(route, tool.name);
  if (decision === "deny") {
    audit({ ts: new Date().toISOString(), layer: "host", decision: "deny", route, tool: tool.name, tool_use_id: block.id, reason: "tool_not_granted" });
    return out("policy", `Từ chối: tool "${tool.name}" (quyền ${tool.access}) không được cấp cho route "${route}". Route này chỉ có: ${allowed.join(", ")}. Hãy trả lời bằng các tool đó, hoặc báo người dùng rằng thao tác này cần chạy ở route có quyền.`, true);
  }
  let input = block.input;
  if (typeof input === "string") {
    try { input = JSON.parse(input); } catch (e) { return out("json", `input không phải JSON hợp lệ (${e.message}). Gửi lại input là một object. Ví dụ: ${JSON.stringify(tool.example)}`, true); }
  }
  const errs = schemaErrors(input, tool.input_schema);
  if (errs.length) {
    return out("schema", `Tham số không hợp lệ cho ${tool.name}: ${errs.join("; ")}. Sửa đúng các trường này rồi gọi lại. Ví dụ hợp lệ: ${JSON.stringify(tool.example)}`, true);
  }
  if (decision === "ask") {
    // Người duyệt thấy input đã qua schema. Không có người duyệt (chạy tự động, MCP không hỏi được) = từ chối.
    const approved = ctx.approve ? await ctx.approve({ route, tool: tool.name, access: tool.access, input }) : false;
    audit({ ts: new Date().toISOString(), layer: "host", decision: approved ? "ask_approved" : "ask_denied", route, tool: tool.name, tool_use_id: block.id, approver: ctx.approve ? "callback" : "none" });
    if (!approved) {
      return out("policy", `Từ chối: tool "${tool.name}" (quyền ${tool.access}) cần người dùng duyệt trước khi chạy, và lần này ${ctx.approve ? "người dùng không duyệt" : "không có ai để hỏi"}. Không thử lại; báo người dùng chạy lệnh có xác nhận (vd: run.js sync --yes).`, true);
    }
  }
  try {
    const data = await HANDLERS[tool.name](input, ctx);
    return out("run", fit(data), false);
  } catch (e) {
    if (e instanceof DeniedError) return out("policy", e.message, true);
    if (e instanceof ToolError || e instanceof SonarHttpError) return out("run", e.message, true);
    return out("run", `Lỗi không mong đợi khi chạy ${tool.name}: ${String(e.message).slice(0, 200)}. Báo người dùng thử lại sau.`, true);
  }
}
