#!/usr/bin/env node
// Quét file .css / .scss tìm lỗi thứ tự selector (no-descending-specificity) và block trùng.
// Chỉ đọc file, không bao giờ ghi.
//
//   node scan.js <file> [<file> ...]      in bảng Markdown
//   node scan.js <file> --json            in JSON (fix.js và các công cụ khác dùng)
//
// Exit code: 0 không có lỗi HIGH, 1 có lỗi HIGH, 2 lỗi khi chạy (không đọc được file...).

import fs from "node:fs";
import { pathToFileURL } from "node:url";

const SCOPE_AT = new Set(["media", "supports", "container", "layer", "document"]);
const LEGACY_PSEUDO_ELEMENTS = new Set(["before", "after", "first-line", "first-letter"]);
const HOVER_LIKE = /:(hover|focus|focus-visible|focus-within|active)\b/;

// ---------- Tách comment và chuỗi, giữ nguyên offset ----------

/** clean: comment thay bằng khoảng trắng. struct: như clean nhưng nội dung chuỗi cũng bị che, dùng để tìm { } ; */
function strip(text, isScss) {
  const clean = text.split("");
  const struct = text.split("");
  const comments = [];
  const blank = (arr, s, e) => { for (let k = s; k < e; k++) if (arr[k] !== "\n") arr[k] = " "; };
  let quote = null, paren = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quote) {
      if (ch === "\\") { struct[i] = "_"; if (i + 1 < text.length) struct[i + 1] = "_"; i++; continue; }
      if (ch === quote) { quote = null; continue; }
      if (ch !== "\n") struct[i] = "_";
      continue;
    }
    if (ch === '"' || ch === "'") { quote = ch; continue; }
    if (ch === "/" && text[i + 1] === "*") {
      const e = text.indexOf("*/", i + 2), end = e < 0 ? text.length : e + 2;
      comments.push({ start: i, end, text: text.slice(i, end) });
      blank(clean, i, end); blank(struct, i, end); i = end - 1; continue;
    }
    if (isScss && ch === "/" && text[i + 1] === "/" && paren === 0) {
      const e = text.indexOf("\n", i), end = e < 0 ? text.length : e;
      comments.push({ start: i, end, text: text.slice(i, end) });
      blank(clean, i, end); blank(struct, i, end); i = end - 1; continue;
    }
    if (ch === "(") paren++;
    else if (ch === ")" && paren > 0) paren--;
  }
  return { clean: clean.join(""), struct: struct.join(""), comments };
}

// ---------- Tiện ích selector ----------

/** Tách theo ký tự sep, bỏ qua phần nằm trong () và []. */
function splitTop(str, sep) {
  const out = []; let depth = 0, last = 0;
  for (let i = 0; i < str.length; i++) {
    const ch = str[i];
    if (ch === "(" || ch === "[") depth++;
    else if ((ch === ")" || ch === "]") && depth > 0) depth--;
    else if (ch === sep && depth === 0) { out.push(str.slice(last, i)); last = i + 1; }
  }
  out.push(str.slice(last));
  return out;
}

/** Chuẩn hoá khoảng trắng và combinator (ngoài [] và ()), để so selector trùng. */
export function normSel(sel) {
  let out = "", depth = 0;
  const s = sel.trim().replace(/\s+/g, " ");
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === "(" || ch === "[") depth++;
    else if ((ch === ")" || ch === "]") && depth > 0) depth--;
    if (depth === 0 && (ch === ">" || ch === "+" || ch === "~")) { out = out.trimEnd() + " " + ch + " "; while (s[i + 1] === " ") i++; continue; }
    out += ch;
  }
  return out.trim();
}

function combine(parents, own) {
  const out = [];
  for (const p of parents) for (const s of own) out.push(normSel(s.includes("&") ? s.replace(/&/g, p) : `${p} ${s}`));
  return out;
}

function skipIdent(s, i) {
  while (i < s.length) {
    const ch = s[i];
    if (ch === "\\") { i += 2; continue; }
    if (/[\w-]/.test(ch) || ch.charCodeAt(0) > 127) { i++; continue; }
    break;
  }
  return i;
}

function matchClose(s, i, open, close) {
  let depth = 0;
  for (let k = i; k < s.length; k++) {
    if (s[k] === open) depth++;
    else if (s[k] === close && --depth === 0) return k;
  }
  return s.length - 1;
}

/** Specificity [a, b, c] theo CSS Selectors Level 4. ::ng-deep tính như pseudo-element (c). */
export function spec(sel) {
  let a = 0, b = 0, c = 0, i = 0;
  const s = sel;
  const add = (x) => { a += x[0]; b += x[1]; c += x[2]; };
  const maxOf = (list) => splitTop(list, ",").map((x) => spec(x.trim())).reduce((m, x) => (cmp(x, m) > 0 ? x : m), [0, 0, 0]);
  while (i < s.length) {
    const ch = s[i];
    if (ch === "#") { a++; i = skipIdent(s, i + 1); }
    else if (ch === ".") { b++; i = skipIdent(s, i + 1); }
    else if (ch === "[") { b++; i = matchClose(s, i, "[", "]") + 1; }
    else if (ch === ":") {
      const dbl = s[i + 1] === ":";
      let j = i + (dbl ? 2 : 1);
      const st = j; j = skipIdent(s, j);
      const name = s.slice(st, j).toLowerCase();
      let args = null;
      if (s[j] === "(") { const e = matchClose(s, j, "(", ")"); args = s.slice(j + 1, e); j = e + 1; }
      if (dbl) { c++; if (args) add(maxOf(args)); }
      else if (LEGACY_PSEUDO_ELEMENTS.has(name)) c++;
      else if (name === "where") { /* luôn bằng 0 */ }
      else if (["not", "is", "has", "matches", "-webkit-any", "-moz-any"].includes(name)) add(maxOf(args ?? ""));
      else if (/^nth-(last-)?child$/.test(name) && args && /\sof\s/.test(args)) { b++; add(maxOf(args.split(/\sof\s/)[1])); }
      else { b++; if ((name === "host" || name === "host-context") && args) add(maxOf(args)); }
      i = j;
    }
    else if (ch === "*") { i++; }
    else if (/[a-zA-Z_\\-]/.test(ch) || ch.charCodeAt(0) > 127) { c++; i = skipIdent(s, i); }
    else i++;
  }
  return [a, b, c];
}

export function cmp(x, y) {
  for (let k = 0; k < 3; k++) if (x[k] !== y[k]) return x[k] - y[k];
  return 0;
}

/** Compound cuối của selector, bỏ pseudo-class: hai selector cùng key mới đem so specificity. */
export function keyOf(sel) {
  let depth = 0, last = 0;
  for (let i = 0; i < sel.length; i++) {
    const ch = sel[i];
    if (ch === "(" || ch === "[") depth++;
    else if ((ch === ")" || ch === "]") && depth > 0) depth--;
    else if (depth === 0 && (ch === " " || ch === ">" || ch === "+" || ch === "~")) last = i + 1;
  }
  const comp = sel.slice(last).trim();
  let out = "", i = 0;
  while (i < comp.length) {
    if (comp[i] === ":" && comp[i + 1] !== ":") {
      let j = skipIdent(comp, i + 1);
      const name = comp.slice(i + 1, j).toLowerCase();
      if (comp[j] === "(") j = matchClose(comp, j, "(", ")") + 1;
      if (LEGACY_PSEUDO_ELEMENTS.has(name)) out += comp.slice(i, j);
      i = j;
    } else if (comp[i] === ":" && comp[i + 1] === ":") {
      let j = skipIdent(comp, i + 2);
      if (comp[j] === "(") j = matchClose(comp, j, "(", ")") + 1;
      out += comp.slice(i, j); i = j;
    } else if (comp[i] === "[") {
      const e = matchClose(comp, i, "[", "]"); out += comp.slice(i, e + 1); i = e + 1;
    } else { out += comp[i]; i++; }
  }
  return out || "*";
}

const fmtSpec = (x) => `(${x.join(",")})`;

// ---------- Parse ----------

/** Tách file thành danh sách rule (selector đầy đủ, phạm vi @media, vị trí, declarations). */
export function parse(text, file = "") {
  const isScss = /\.scss$/i.test(file);
  const { clean, struct, comments } = strip(text, isScss);
  const lineStarts = [0];
  for (let i = 0; i < text.length; i++) if (text[i] === "\n") lineStarts.push(i + 1);
  const lineOf = (off) => { let lo = 0, hi = lineStarts.length - 1; while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (lineStarts[mid] <= off) lo = mid; else hi = mid - 1; } return lo + 1; };

  const root = { type: "root", selectors: null, scope: "", children: [] };
  const stack = [root], rules = [], vars = [];
  let segStart = 0;

  const declAt = (top, from, to) => {
    const raw = clean.slice(from, to), d = raw.trim();
    if (!d) return;
    const at = from + raw.length - raw.trimStart().length;
    if (d.startsWith("$")) { vars.push({ name: d.slice(0, d.indexOf(":")).trim(), line: lineOf(at), multiline: d.includes("\n") }); return; }
    if (top.type !== "rule") return;
    const idx = d.indexOf(":");
    if (d.startsWith("@") || idx < 0) { top.decls.push({ text: d, prop: null }); return; }
    const value = d.slice(idx + 1).trim();
    top.decls.push({ text: d, prop: d.slice(0, idx).trim().toLowerCase(), important: /!\s*important\s*$/i.test(value) });
  };

  for (let i = 0; i < struct.length; i++) {
    const ch = struct[i];
    if (ch === "{") {
      const raw = clean.slice(segStart, i), prelude = raw.trim();
      const lead = segStart + raw.length - raw.trimStart().length;
      const parent = stack[stack.length - 1];
      let node;
      if (parent.type === "skip" || !prelude) node = { type: "skip" };
      else if (prelude.startsWith("@")) {
        const name = (prelude.match(/^@([\w-]+)/) || [])[1]?.toLowerCase();
        node = SCOPE_AT.has(name)
          ? { type: "scope", selectors: parent.selectors, scope: (parent.scope ? parent.scope + " " : "") + prelude.replace(/\s+/g, " "), parent, children: [] }
          : { type: "skip" };
      } else if (/:$/.test(prelude) || prelude.startsWith("%")) node = { type: "skip" };
      else {
        const own = splitTop(prelude, ",").map((s) => s.trim()).filter(Boolean);
        let p = parent, nested = false;
        while (p) { if (p.type === "rule") { nested = true; break; } p = p.parent; }
        node = {
          type: "rule", own, selectors: parent.selectors ? combine(parent.selectors, own) : own.map(normSel),
          scope: parent.scope, start: lead, line: lineOf(lead), prelude: text.slice(lead, i).trimEnd(),
          parent, nested, decls: [], children: [],
        };
        rules.push(node);
      }
      parent.children?.push(node);
      stack.push(node); segStart = i + 1;
    } else if (ch === ";") {
      declAt(stack[stack.length - 1], segStart, i); segStart = i + 1;
    } else if (ch === "}") {
      const top = stack[stack.length - 1];
      declAt(top, segStart, i);
      if (stack.length > 1) { top.end = i; stack.pop(); }
      segStart = i + 1;
    }
  }
  for (const r of rules) r.flat = !r.nested && r.children.length === 0;
  return { rules, vars, comments, lineOf };
}

// ---------- Phân tích ----------

function criterion(sel, prior, key) {
  if (HOVER_LIKE.test(prior) && !HOVER_LIKE.test(sel)) return "C1";
  if (/:host\b/.test(prior) && !/:host\b/.test(sel)) return "C5";
  if (/sticky|freeze/i.test(key)) return "C4";
  // C3: cùng class host, bản trước có thẻ đi kèm (p-table.md-table), bản sau thì không (.md-table).
  const host = prior.match(/(?:^|\s)([a-z][\w-]*)(\.[\w-]+)/i);
  if (host && sel.includes(host[2]) && !sel.includes(host[1] + host[2])) return "C3";
  return "C2";
}

const declKey = (r) => r.decls.map((d) => d.text.replace(/\s+/g, " ")).join(";");

/** Trả về danh sách lỗi, mỗi lỗi kèm rule liên quan để fix.js dùng lại. */
export function analyze(text, file = "") {
  const P = parse(text, file);
  const issues = [];
  const seen = new Map(), dup = new Map();
  const bucket = (m, k) => { if (!m.has(k)) m.set(k, new Map()); return m.get(k); };

  for (const r of P.rules) {
    const byKey = bucket(seen, r.scope), bySel = bucket(dup, r.scope);
    for (const sel of r.selectors) {
      const key = keyOf(sel), sp = spec(sel);
      const list = byKey.get(key) ?? [];
      const prior = list.find((e) => e.rule !== r && cmp(e.spec, sp) > 0);
      if (prior) {
        issues.push({
          type: "order", criterion: criterion(sel, prior.sel, key), severity: "HIGH", line: r.line,
          selector: sel, spec: sp, before: { selector: prior.sel, line: prior.rule.line, spec: prior.spec },
          message: `\`${sel}\` ${fmtSpec(sp)} nằm sau \`${prior.sel}\` ${fmtSpec(prior.spec)} ở dòng ${prior.rule.line}`,
          fix: `Chuyển block dòng ${r.line} lên trước dòng ${prior.rule.line}`,
          rule: r, target: prior.rule,
        });
      }
      list.push({ sel, spec: sp, rule: r });
      byKey.set(key, list);

      const first = bySel.get(sel);
      if (first && first !== r) {
        const same = declKey(first) === declKey(r);
        issues.push({
          type: "dup", criterion: "C6", severity: "HIGH", line: r.line, selector: sel, first: { line: first.line },
          message: `\`${sel}\` khai báo lại, đã có ở dòng ${first.line}${same ? " (giống hệt)" : ""}`,
          fix: same ? `Xoá block dòng ${r.line}` : `Gộp vào block dòng ${first.line}, giữ giá trị đang thắng`,
          rule: r, firstRule: first,
        });
      } else if (!first) bySel.set(sel, r);
    }
  }
  for (const v of P.vars) {
    if (v.multiline) issues.push({
      type: "var", criterion: "C7", severity: "MEDIUM", line: v.line, selector: v.name,
      message: `Biến \`${v.name}\` viết trên nhiều dòng, Sonar có thể báo WARN`,
      fix: "Viết giá trị trên một dòng hoặc tách sang file variables",
    });
  }
  issues.sort((x, y) => x.line - y.line || (x.severity === "HIGH" ? -1 : 1));
  const disables = P.comments.filter((c) => /stylelint-disable/.test(c.text)).map((c) => ({ line: P.lineOf(c.start), text: c.text.trim() }));
  return { file, rules: P.rules.length, issues, disables, parsed: P };
}

// ---------- In kết quả ----------

const cell = (s) => String(s).replace(/\|/g, "\\|");

export function toMarkdown(res) {
  const high = res.issues.filter((i) => i.severity === "HIGH").length;
  const medium = res.issues.length - high;
  const out = [`**${res.file}**: ${res.issues.length} lỗi (HIGH ${high}, MEDIUM ${medium}), ${res.rules} rule, kiểm bằng scripts/scan.js.`, ""];
  if (res.issues.length) {
    out.push("| Mức | Dòng | Tiêu chí | Lỗi | Cách sửa |", "|---|---|---|---|---|");
    for (const i of res.issues) out.push(`| ${i.severity} | ${i.line} | ${i.criterion} | ${cell(i.message)} | ${cell(i.fix)} |`);
  } else out.push("Không có lỗi.");
  if (res.disables.length) out.push("", `Lưu ý: file có ${res.disables.length} comment stylelint-disable (dòng ${res.disables.map((d) => d.line).join(", ")}). Lỗi trong vùng đó vẫn được báo ở trên.`);
  return out.join("\n");
}

const plain = (res) => ({
  file: res.file, rules: res.rules, disables: res.disables,
  issues: res.issues.map(({ rule, target, firstRule, ...rest }) => rest),
});

function main(argv) {
  const json = argv.includes("--json");
  const files = argv.filter((a) => !a.startsWith("--"));
  if (!files.length) { console.error("Cách dùng: node scan.js <file.css|file.scss> [...] [--json]"); return 2; }
  const results = [];
  for (const f of files) {
    if (!/\.(s?css)$/i.test(f)) { console.error(`Bỏ qua ${f}: chỉ nhận .css hoặc .scss`); return 2; }
    let text;
    try { text = fs.readFileSync(f, "utf8").replace(/^\uFEFF/, ""); } catch (e) { console.error(`Không đọc được ${f}: ${e.message}`); return 2; }
    results.push(analyze(text.replace(/\r\n/g, "\n"), f));
  }
  if (json) console.log(JSON.stringify(results.map(plain), null, 2));
  else console.log(results.map(toMarkdown).join("\n\n"));
  return results.some((r) => r.issues.some((i) => i.severity === "HIGH")) ? 1 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exitCode = main(process.argv.slice(2));
