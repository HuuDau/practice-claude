#!/usr/bin/env node
// Eval chức năng của scan.js / fix.js trên các file mẫu có đáp án. KHÔNG gọi model.
//   node .claude/skills/css-scss-style-scan/evals/run_script_eval.js
// Mỗi ca chạy trên bản sao trong thư mục tạm, file trong fixtures/ không bị sửa.
// Exit 0 khi mọi ca đạt, 1 khi có ca trượt.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SCRIPTS = path.join(HERE, "..", "scripts");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "css-scan-eval-"));

let n = 0;
function copy(name) {
  const dir = path.join(tmp, String(++n)); // mỗi ca một thư mục, không dùng chung .bak
  fs.mkdirSync(dir);
  const f = path.join(dir, name);
  fs.copyFileSync(path.join(HERE, "fixtures", name), f);
  return f;
}
const node = (script, ...args) => {
  const r = spawnSync(process.execPath, [path.join(SCRIPTS, script), ...args], { encoding: "utf8" });
  return { code: r.status, out: r.stdout + r.stderr };
};
const scanJson = (f) => JSON.parse(node("scan.js", f, "--json").out);
const highOf = (res) => (Array.isArray(res) ? res : [res]).flatMap((x) => x.issues).filter((i) => i.severity === "HIGH");

const cases = [
  {
    name: "app.css: scan tìm đủ 7 lỗi HIGH (C1×2, C2×3, C6×2)",
    run() {
      const f = copy("app.css");
      const high = highOf(scanJson(f));
      const by = (c) => high.filter((i) => i.criterion === c).length;
      return [high.length === 7 && by("C1") === 2 && by("C2") === 3 && by("C6") === 2, `HIGH ${high.length} (C1 ${by("C1")}, C2 ${by("C2")}, C6 ${by("C6")})`];
    },
  },
  {
    name: "app.css: fix sửa hết, scan lại còn 0, có .bak, vòng lặp ≤ 3",
    run() {
      const f = copy("app.css");
      const r = node("fix.js", f);
      const rounds = (r.out.match(/^- Vòng \d+:/gm) || []).length;
      const left = highOf(scanJson(f)).length;
      return [r.code === 0 && left === 0 && fs.existsSync(`${f}.bak`) && rounds >= 1 && rounds <= 3, `exit ${r.code}, còn ${left} lỗi, ${rounds} vòng, .bak ${fs.existsSync(`${f}.bak`) ? "có" : "không"}`];
    },
  },
  {
    name: "app.css: --dry-run không ghi file",
    run() {
      const f = copy("app.css");
      const before = fs.readFileSync(f, "utf8");
      node("fix.js", f, "--dry-run");
      return [fs.readFileSync(f, "utf8") === before && !fs.existsSync(`${f}.bak`), "file giữ nguyên"];
    },
  },
  {
    name: "conflict.css: cùng specificity + cùng property → dừng, không ghi file",
    run() {
      const f = copy("conflict.css");
      const before = fs.readFileSync(f, "utf8");
      const r = node("fix.js", f);
      const stopped = /Dừng, cần người quyết định/.test(r.out) && /cùng specificity/.test(r.out);
      return [r.code === 1 && stopped && fs.readFileSync(f, "utf8") === before, `exit ${r.code}, ${stopped ? "có" : "không"} báo dừng`];
    },
  },
  {
    name: "table.scss: ghép selector lồng nhau, báo C1 + C2 (HIGH) và C7 (MEDIUM)",
    run() {
      const f = copy("table.scss");
      const res = scanJson(f);
      const all = (Array.isArray(res) ? res : [res]).flatMap((x) => x.issues);
      const has = (c, s) => all.some((i) => i.criterion === c && i.severity === s);
      return [has("C1", "HIGH") && has("C2", "HIGH") && has("C7", "MEDIUM"), all.map((i) => `${i.criterion}/${i.severity}`).join(", ")];
    },
  },
  {
    name: "table.scss: rule SCSS lồng nhau → fix từ chối sửa tay, không ghi file",
    run() {
      const f = copy("table.scss");
      const before = fs.readFileSync(f, "utf8");
      const r = node("fix.js", f);
      return [r.code === 1 && /lồng nhau, cần sửa tay/.test(r.out) && fs.readFileSync(f, "utf8") === before, `exit ${r.code}`];
    },
  },
  {
    name: "file không phải css/scss → exit 2",
    run() {
      const r = node("scan.js", path.join(HERE, "fixtures", "util.js"));
      return [r.code === 2, `exit ${r.code}`];
    },
  },
];

let pass = 0;
const rows = [];
for (const c of cases) {
  let ok = false, note;
  try { [ok, note] = c.run(); } catch (e) { note = `lỗi: ${e.message}`; }
  if (ok) pass++;
  rows.push(`| ${ok ? "✅" : "❌"} | ${c.name} | ${String(note).replace(/\|/g, "/")} |`);
}
fs.rmSync(tmp, { recursive: true, force: true });
console.log(["| | Ca | Kết quả |", "|---|---|---|", ...rows, "", `Đạt ${pass}/${cases.length}`].join("\n"));
process.exitCode = pass === cases.length ? 0 : 1;
