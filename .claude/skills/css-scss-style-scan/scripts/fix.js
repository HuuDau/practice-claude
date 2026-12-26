#!/usr/bin/env node
// Sửa lỗi thứ tự selector và block trùng mà scan.js tìm được. Đây là thao tác dễ làm hỏng giao diện,
// nên chỉ làm theo đúng các bước cố định dưới đây, không suy đoán:
//   - Chỉ di chuyển NGUYÊN block { ... }, không tách property, không đổi giá trị.
//   - Gộp block trùng: property trùng thì giữ giá trị đang thắng (block sau, trừ khi block trước có !important).
//   - Trước mỗi lần di chuyển, xem các block bị nhảy qua. Có block cùng specificity, cùng property
//     (hoặc shorthand liên quan) và có thể áp dụng cho cùng phần tử thì DỪNG ở lỗi đó, không sửa.
//   - Không sửa rule SCSS lồng nhau, rule có comment bên trong khi cần gộp, hay rule chứa @include.
//   - Tạo file .bak trước khi ghi. Tối đa 3 vòng, sau đó scan lại và báo phần còn lại.
//
//   node fix.js <file> [--dry-run]
//
// Exit code: 0 hết lỗi HIGH, 1 còn lỗi HIGH (cần người quyết định), 2 lỗi khi chạy.

import fs from "node:fs";
import { analyze, cmp, keyOf, spec, normSel } from "./scan.js";

const MAX_ROUNDS = 3;

// ---------- Điều kiện an toàn ----------

/** Hai compound cuối có thể khớp cùng một phần tử không. Khác thẻ hoặc khác id thì chắc chắn không. */
function canCoApply(k1, k2) {
  const tag = (k) => (k.match(/^[a-zA-Z][\w-]*/) || [])[0]?.toLowerCase();
  const id = (k) => (k.match(/#([\w-]+)/) || [])[1];
  if (tag(k1) && tag(k2) && tag(k1) !== tag(k2)) return false;
  if (id(k1) && id(k2) && id(k1) !== id(k2)) return false;
  return true;
}

/** Property dùng chung, tính cả shorthand (background với background-color). */
function sharedProps(declsA, declsB) {
  const out = new Set();
  for (const a of declsA) for (const b of declsB) {
    if (!a.prop || !b.prop) continue;
    if (a.prop === b.prop || a.prop.startsWith(b.prop + "-") || b.prop.startsWith(a.prop + "-")) out.add(a.prop === b.prop ? a.prop : `${a.prop}/${b.prop}`);
  }
  return [...out];
}

/** Có block nào trong `jumped` mà đổi thứ tự với `moved` sẽ làm đổi kết quả cascade không. */
function findConflict(movedSelectors, movedDecls, jumped) {
  for (const j of jumped) for (const sm of movedSelectors) for (const sj of j.selectors) {
    if (cmp(spec(sm), spec(sj)) !== 0 || !canCoApply(keyOf(sm), keyOf(sj))) continue;
    const props = sharedProps(movedDecls, j.decls);
    if (props.length) return `block \`${j.prelude}\` (dòng ${j.line}) cùng specificity với \`${sm}\` và cùng property ${props.join(", ")}, đổi thứ tự có thể đổi giao diện`;
  }
  return null;
}

// ---------- Thao tác trên text ----------

const isBlank = (s) => /^[ \t]*$/.test(s);

/** Cắt block [start, end] (end là vị trí dấu }), dọn dòng trống thừa nếu block chiếm trọn dòng. */
function cutBlock(text, start, end) {
  let s = start, e = end + 1;
  const ls = text.lastIndexOf("\n", s - 1) + 1;
  const nl = text.indexOf("\n", e);
  const lineEnd = nl < 0 ? text.length : nl;
  const whole = isBlank(text.slice(ls, s)) && isBlank(text.slice(e, lineEnd));
  if (whole) { s = ls; e = nl < 0 ? text.length : nl + 1; }
  let out = text.slice(0, s) + text.slice(e);
  if (whole) {
    const curEnd = out.indexOf("\n", s);
    const curBlank = curEnd >= 0 && isBlank(out.slice(s, curEnd));
    const prevStart = out.lastIndexOf("\n", s - 2) + 1;
    const prevBlank = s === 0 || isBlank(out.slice(prevStart, s - 1));
    if (curBlank && prevBlank) out = out.slice(0, s) + out.slice(curEnd + 1);
  }
  return out;
}

/** Chèn block ngay trước vị trí pos (đầu một block khác). */
function insertBefore(text, pos, block) {
  const ls = text.lastIndexOf("\n", pos - 1) + 1;
  if (isBlank(text.slice(ls, pos))) {
    const indent = text.slice(ls, pos);
    return text.slice(0, ls) + indent + block + (block.includes("\n") ? "\n\n" : "\n") + text.slice(ls);
  }
  return text.slice(0, pos) + block + " " + text.slice(pos);
}

// ---------- Kế hoạch sửa từng lỗi ----------

function planMove(text, a, it) {
  const R = it.rule, T = it.target;
  if (!R.flat || !T.flat) return { ok: false, reason: "rule SCSS lồng nhau, cần sửa tay" };
  if (R.parent !== T.parent) return { ok: false, reason: "hai block nằm ở hai khối khác nhau (@media hoặc lồng nhau), cần sửa tay" };
  const jumped = a.parsed.rules.filter((x) => x !== R && x.start >= T.start && x.start < R.start);
  const conflict = findConflict(R.selectors, R.decls, jumped);
  if (conflict) return { ok: false, reason: conflict };
  const block = text.slice(R.start, R.end + 1);
  const out = insertBefore(cutBlock(text, R.start, R.end), T.start, block);
  return { ok: true, text: out, msg: `Chuyển block \`${R.prelude}\` (dòng ${R.line}) lên trước \`${T.prelude}\` (dòng ${T.line})` };
}

function planMerge(text, a, it) {
  const F = it.firstRule, D = it.rule;
  if (!F.flat || !D.flat) return { ok: false, reason: "rule SCSS lồng nhau, cần gộp tay" };
  if (F.parent !== D.parent) return { ok: false, reason: "hai block nằm ở hai khối khác nhau, cần gộp tay" };
  const setOf = (r) => [...new Set(r.selectors.map(normSel))].sort().join(" , ");
  if (setOf(F) !== setOf(D)) return { ok: false, reason: `selector list khác nhau (\`${F.prelude}\` và \`${D.prelude}\`), cần gộp tay` };
  const body = (r) => text.slice(r.start, r.end + 1);
  if (/\/\*|\/\//.test(body(F).replace(/url\([^)]*\)/g, "")) || /\/\*|\/\//.test(body(D).replace(/url\([^)]*\)/g, "")))
    return { ok: false, reason: "block có comment bên trong, cần gộp tay để không mất comment" };
  if ([...F.decls, ...D.decls].some((d) => !d.prop)) return { ok: false, reason: "block có @include hoặc khai báo đặc biệt, cần gộp tay" };

  const jumped = a.parsed.rules.filter((x) => x !== F && x !== D && x.start > F.start && x.start < D.start);
  const conflict = findConflict(D.selectors, D.decls, jumped);
  if (conflict) return { ok: false, reason: conflict };

  // Property có trong D: D thắng, trừ khi F có !important còn D thì không.
  const dProps = new Set(D.decls.map((d) => d.prop));
  const keepF = new Set([...dProps].filter((p) => F.decls.some((d) => d.prop === p && d.important) && !D.decls.some((d) => d.prop === p && d.important)));
  const merged = [
    ...F.decls.filter((d) => !dProps.has(d.prop) || keepF.has(d.prop)),
    ...D.decls.filter((d) => !keepF.has(d.prop)),
  ];

  const fText = body(F);
  let rebuilt;
  if (fText.includes("\n")) {
    const indent = (fText.match(/\n([ \t]+)\S/) || [, "  "])[1];
    const ls = text.lastIndexOf("\n", F.start - 1) + 1;
    const outer = text.slice(ls, F.start).match(/^[ \t]*/)[0];
    rebuilt = `${F.prelude} {\n${merged.map((d) => indent + d.text + ";").join("\n")}\n${outer}}`;
  } else rebuilt = `${F.prelude} { ${merged.map((d) => d.text + ";").join(" ")} }`;

  let out = cutBlock(text, D.start, D.end);
  out = out.slice(0, F.start) + rebuilt + out.slice(F.end + 1);
  const textOf = (list) => list.map((d) => d.text.replace(/\s+/g, " ")).join(";");
  const same = textOf(merged) === textOf(F.decls);
  return { ok: true, text: out, msg: same ? `Xoá block trùng \`${D.prelude}\` (dòng ${D.line}), giống hệt block dòng ${F.line}` : `Gộp block \`${D.prelude}\` (dòng ${D.line}) vào block dòng ${F.line}` };
}

// ---------- Chạy ----------

function main(argv) {
  const dry = argv.includes("--dry-run");
  const file = argv.find((x) => !x.startsWith("--"));
  if (!file || !/\.(s?css)$/i.test(file)) { console.error("Cách dùng: node fix.js <file.css|file.scss> [--dry-run]"); return 2; }
  let original;
  try { original = fs.readFileSync(file, "utf8"); } catch (e) { console.error(`Không đọc được ${file}: ${e.message}`); return 2; }
  const bom = original.startsWith("\uFEFF") ? "\uFEFF" : "";
  const crlf = original.includes("\r\n");
  let text = original.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n");

  const done = [], refused = new Map(), rounds = [];
  const sig = (i) => `${i.type}|${i.selector}|${i.before?.selector ?? ""}`;
  for (let round = 1; round <= MAX_ROUNDS; round++) {
    const startCount = analyze(text, file).issues.filter((i) => i.severity === "HIGH" && !refused.has(sig(i))).length;
    if (!startCount) { rounds.push(`Vòng ${round}: scan còn 0 lỗi sửa được → dừng`); break; }
    let changed = false;
    const doneBefore = done.length, refusedBefore = refused.size;
    for (let step = 0; step < startCount; step++) {
      const a = analyze(text, file);
      const it = a.issues.find((i) => i.severity === "HIGH" && !refused.has(sig(i)));
      if (!it) break;
      const res = it.type === "order" ? planMove(text, a, it) : planMerge(text, a, it);
      if (!res.ok) { refused.set(sig(it), { line: it.line, criterion: it.criterion, selector: it.selector, reason: res.reason }); continue; }
      text = res.text; done.push(res.msg); changed = true;
    }
    const leftNow = analyze(text, file).issues.filter((i) => i.severity === "HIGH").length;
    const fixable = leftNow - refused.size;
    const why = !changed ? "không sửa được lỗi nào nữa → dừng"
      : fixable > 0 && round === MAX_ROUNDS ? `hết ${MAX_ROUNDS} vòng → dừng, báo lỗi còn lại`
      : fixable > 0 ? "còn lỗi → vòng tiếp" : "hết lỗi sửa được → vòng sau scan xác nhận";
    rounds.push(`Vòng ${round}: đầu vòng ${startCount} lỗi HIGH, sửa ${done.length - doneBefore}, dừng ở ${refused.size - refusedBefore}, scan lại còn ${leftNow} → ${why}`);
    if (!changed) break;
  }

  const final = analyze(text, file);
  const left = final.issues.filter((i) => i.severity === "HIGH");
  console.log(`**${file}**${dry ? " (dry-run, chưa ghi file)" : ""}`);
  console.log(`\nVòng kiểm tra – sửa (tối đa ${MAX_ROUNDS}):`);
  console.log(rounds.map((r) => `- ${r}`).join("\n"));
  console.log(`\nĐã sửa (${done.length}):`);
  console.log(done.length ? done.map((d) => `- ${d}`).join("\n") : "- không có");
  if (refused.size) {
    console.log(`\nDừng, cần người quyết định (${refused.size}):`);
    for (const r of refused.values()) console.log(`- dòng ${r.line} [${r.criterion}] \`${r.selector}\`: ${r.reason}`);
  }
  console.log(`\nScan lại sau khi sửa: còn ${left.length} lỗi HIGH${left.length ? "" : ", không còn lỗi thứ tự hay block trùng"}.`);
  for (const i of left) console.log(`- dòng ${i.line} [${i.criterion}] ${i.message}`);
  const medium = final.issues.length - left.length;
  if (medium) console.log(`(Còn ${medium} lỗi MEDIUM, script không tự sửa.)`);

  if (done.length && !dry) {
    let bak = `${file}.bak`;
    if (fs.existsSync(bak)) bak = `${file}.${new Date().toISOString().replace(/[:.]/g, "-")}.bak`;
    fs.writeFileSync(bak, original);
    fs.writeFileSync(file, bom + (crlf ? text.replace(/\n/g, "\r\n") : text));
    console.log(`\nĐã ghi ${file}. Bản gốc: ${bak}`);
  }
  return left.length ? 1 : 0;
}

process.exitCode = main(process.argv.slice(2));
