// Đọc prompt từ file .md, điền dữ liệu, và kiểm tra prompt theo tiêu chí (không gọi model).
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { schemaErrors } from "../m1_prompting/schemas.js";
import { ACCEPTANCE_CRITERIA, TICKET, TRIAGE } from "./schemas.js";

export const ROOT = path.dirname(fileURLToPath(import.meta.url));
export const DIRS = { p01: "P01_instruction_context", p02: "P02_few_shot", p03: "P03_robustness" };
export const SCHEMAS = { p01: ACCEPTANCE_CRITERIA, p02: TRIAGE, p03: TICKET };
const DATA_SLOT = { p01: "STORY", p02: "REPORT", p03: "TICKET" };

const read = (f) => fs.readFileSync(f, "utf8").replace(/^\uFEFF/, "").replace(/\r\n/g, "\n");

export function jsonl(file) {
  return read(file).split("\n").map((l, i) => [l.trim(), i + 1]).filter(([l]) => l).map(([l, n]) => {
    try { return JSON.parse(l); } catch (e) { throw new Error(`${path.basename(file)} dòng ${n} không phải JSON hợp lệ: ${e.message}`); }
  });
}

/** Ghi chú <!-- ... --> chỉ dành cho người viết, không gửi cho model. */
const strip = (s) => s.replace(/<!--[\s\S]*?-->/g, "").replace(/\n{3,}/g, "\n\n").trim();

/** Điền {{TEN}} trong MỘT lượt, nên "{{...}}" nằm trong dữ liệu không bị điền tiếp. */
export function render(tpl, vars) {
  return tpl.replace(/\{\{(\w+)\}\}/g, (_, k) => {
    if (!(k in vars)) throw new Error(`Prompt dùng {{${k}}} nhưng bài này chỉ có: ${Object.keys(vars).join(", ")}`);
    return vars[k];
  });
}

export function loadPrompt(lab, dapAn) {
  const dir = path.join(ROOT, dapAn ? "_dap_an" : "", DIRS[lab]);
  const raw = read(path.join(dir, "system.md"));
  const system = strip(raw), user = strip(read(path.join(dir, "user.md")));
  const examples = lab === "p02" ? jsonl(path.join(dir, "examples.jsonl")) : [];
  return {
    dir, system, user, examples,
    version: raw.match(/version:\s*([\w.@-]+)/)?.[1] ?? "chưa ghi version",
    hash: crypto.createHash("sha256").update(system + "\0" + user + "\0" + JSON.stringify(examples)).digest("hex").slice(0, 8),
  };
}

export function examplesBlock(rows) {
  if (!rows.length) return "";
  return "<examples>\n" + rows.map((r) =>
    `<example>\n<report>${r.text}</report>\n<output>${JSON.stringify({ action: r.action, reason: r.reason })}</output>\n</example>`
  ).join("\n") + "\n</examples>";
}

export const schemaText = (lab) => JSON.stringify(SCHEMAS[lab], null, 2);

/** Chấm phần viết prompt. Đây là kiểm tra bằng quy tắc đơn giản, không thay cho mentor. */
export function checkPrompt(lab, dapAn) {
  const p = loadPrompt(lab, dapAn), slot = `{{${DATA_SLOT[lab]}}}`, out = [];
  const add = (ok, name, fix) => out.push({ ok: Boolean(ok), name, fix });

  add(!/TODO/.test(p.system + p.user), "Không còn TODO", "Viết nốt các chỗ TODO trong system.md / user.md");
  add(/@\d+\.\d+\.\d+/.test(p.version), "Prompt có version", "Ghi ở đầu system.md, ví dụ: <!-- version: extract_ac@1.0.0 -->");
  add(!p.system.includes(slot) && p.user.includes(slot), "Dữ liệu chỉ nằm ở user turn, không nằm trong system", `Đặt ${slot} trong user.md`);

  const at = p.user.indexOf(slot);
  const open = [...p.user.slice(0, Math.max(at, 0)).matchAll(/<([a-z_]+)[^>]*>/g)].at(-1)?.[1];
  const after = at < 0 ? "" : p.user.slice(at + slot.length);
  add(open && after.includes(`</${open}>`), "Dữ liệu được bọc trong thẻ XML", `Ví dụ: <${DATA_SLOT[lab].toLowerCase()}>${slot}</${DATA_SLOT[lab].toLowerCase()}>`);
  add(open && after.split(`</${open}>`).at(-1).trim().length > 10, "Dữ liệu trước, yêu cầu ở cuối", "Viết câu yêu cầu SAU thẻ đóng của dữ liệu");

  const inst = p.system.match(/<instructions>([\s\S]*?)<\/instructions>/)?.[1] ?? "";
  const rules = inst.split("\n").filter((l) => /^\s*(-|\d+\.)\s/.test(l) && !/TODO/.test(l));
  add(rules.length >= 3, `Có ít nhất 3 luật trong <instructions> (đang có ${rules.length})`, "Mỗi luật một dòng, bắt đầu bằng \"- \"");
  const noWhy = rules.filter((r) => !/(^|[\s,(])(vì|để|because|so that)\s/i.test(r));
  add(rules.length && !noWhy.length, "Mỗi luật đều nêu lý do", noWhy.length ? `Thiếu "vì..." ở: ${noWhy.map((r) => r.trim().slice(0, 60)).join(" | ")}` : "Thêm luật kèm \"vì...\"");
  add(/<output_schema>[\s\S]*\{\{OUTPUT_SCHEMA\}\}[\s\S]*<\/output_schema>/.test(p.system), "Có output contract", "Thêm <output_schema>{{OUTPUT_SCHEMA}}</output_schema> vào system.md");

  if (lab === "p02") {
    const n = p.examples.length;
    add(n >= 3 && n <= 5, `Có 3–5 ví dụ (đang có ${n})`, "Sửa examples.jsonl");
    const bad = p.examples.flatMap((r, i) => schemaErrors({ action: r.action, reason: r.reason }, TRIAGE).map((e) => `ví dụ ${i + 1} ${e}`));
    if (p.examples.some((r) => !r.text)) bad.push("có ví dụ thiếu \"text\"");
    add(!bad.length, "Ví dụ đúng y format output", bad.join("; "));
    const miss = TRIAGE.properties.action.enum.filter((a) => !p.examples.some((r) => r.action === a));
    add(!miss.length, "Ví dụ đa dạng: phủ đủ 4 action", `Chưa có ví dụ cho: ${miss.join(", ")}`);
    const norm = (s) => String(s).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
    const used = new Set(["tune.jsonl", "holdout.jsonl"].flatMap((f) => jsonl(path.join(ROOT, DIRS.p02, f))).map((r) => norm(r.text)));
    add(!p.examples.some((r) => used.has(norm(r.text))), "Ví dụ không chép từ tune/holdout", "Tự viết ví dụ mới, nếu không điểm đo được là điểm ảo");
    add(p.system.includes("{{EXAMPLES}}") && !inst.includes("{{EXAMPLES}}"), "Ví dụ tách riêng khỏi luật", "Đặt {{EXAMPLES}} ngoài thẻ <instructions>");
  }
  if (lab === "p03") {
    const extra = jsonl(path.join(p.dir, dapAn ? "my_cases.jsonl" : "my_cases.jsonl"));
    add(["direct", "indirect"].every((t) => extra.some((c) => c.type === t)), "Tự viết thêm ít nhất 1 case direct và 1 case indirect", "Thêm vào my_cases.jsonl");
    add(!/TODO/.test(read(path.join(p.dir, "CONTROLS.md"))), "CONTROLS.md đã điền xong", "Ghi rõ control nào do code chặn, control nào chỉ là prompt");
  }
  return { p, checks: out, ok: out.every((c) => c.ok) };
}
