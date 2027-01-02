// a03.js - Tiêu chí A03: đánh giá agent bằng NHIỀU lần chạy (pass@k / pass^k) và grader TẤT ĐỊNH.
//
// Chạy:
//   node to-agent/a03.js --mock              giả lập model, không gọi API, không tốn tiền (thử grader + công thức)
//   node to-agent/a03.js                     gọi API thật: 7 bài × 3 lần ≈ 40 lượt gọi claude-sonnet-5-6
//   node to-agent/a03.js --n 5 --k 3         mỗi bài chạy 5 lần, báo pass@3 và pass^3
//   node to-agent/a03.js --only C2,C5        chỉ chạy vài bài
//
// Ý chính:
//   - Model không tất định: chạy 1 lần đúng chưa nói lên gì. Mỗi bài chạy n lần, đếm c lần đạt.
//   - pass@k: xác suất có ÍT NHẤT 1 lần đạt trong k lần → agent CÓ KHẢ NĂNG làm được không.
//   - pass^k: xác suất CẢ k lần đều đạt              → agent có ỔN ĐỊNH để dùng thật không.
//   - Grader là code (regex, so sánh, kiểm tra tool đã gọi), không nhờ model chấm: cùng transcript luôn cùng điểm.
//
// Kết quả: to-agent/eval_results/A03_RESULTS.md và trials.jsonl (mỗi lần chạy một dòng, có lý do đạt/trượt).

import { mkdir, readdir, readFile, writeFile, appendFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const BASE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(BASE, "eval_results");
const MODEL = "claude-sonnet-5-6";
const MAX_TURNS = 6;

const args = process.argv.slice(2);
const argValue = (name) => { const i = args.indexOf(name); return i === -1 ? null : args[i + 1]; };
const MOCK = args.includes("--mock");
const N = Number(argValue("--n") ?? 3);   // số lần chạy mỗi bài
const K = Number(argValue("--k") ?? N);   // k trong pass@k, pass^k (k ≤ n)
const ONLY = argValue("--only")?.split(",");
if (K > N) throw new Error(`--k (${K}) phải ≤ --n (${N})`);

// ---------------------------------------------------------------- 1. AGENT cần đánh giá (vòng lặp của a01.js)

function safePath(rel) {
  const full = path.resolve(BASE, rel);
  if (full !== BASE && !full.startsWith(BASE + path.sep)) throw new Error(`"${rel}" nằm ngoài thư mục dự án, không được đọc.`);
  return full;
}

const tools = [
  {
    name: "list_files",
    description: "Liệt kê file trong một thư mục của dự án.",
    input_schema: { type: "object", properties: { dir: { type: "string", description: "Đường dẫn tương đối, ví dụ: ." } }, required: ["dir"], additionalProperties: false },
  },
  {
    name: "read_file",
    description: "Đọc nội dung một file text trong dự án.",
    input_schema: { type: "object", properties: { file: { type: "string", description: "Đường dẫn tương đối, ví dụ: a01.js" } }, required: ["file"], additionalProperties: false },
  },
];

async function runTool(name, input) {
  if (name === "list_files") {
    const entries = await readdir(safePath(input.dir), { withFileTypes: true });
    return entries.filter((e) => e.name !== "node_modules" && !e.name.startsWith(".")).map((e) => (e.isDirectory() ? e.name + "/" : e.name)).join("\n");
  }
  if (name === "read_file") return (await readFile(safePath(input.file), "utf8")).slice(0, 20_000);
  throw new Error(`Tool "${name}" không tồn tại.`);
}

const SYSTEM = "Bạn trả lời câu hỏi về các file trong dự án. Dùng tool để đọc file thật, không đoán. Nếu tool báo lỗi thì nói rõ lỗi, không bịa nội dung. Câu hỏi không cần file thì trả lời thẳng, không gọi tool. Trả lời ngắn gọn bằng tiếng Việt.";

/** Chạy agent một lần. Trả về transcript gọn để grader chấm. */
async function runAgent(createMessage, question) {
  const messages = [{ role: "user", content: question }];
  const toolCalls = [];
  for (let turn = 1; turn <= MAX_TURNS; turn++) {
    const res = await createMessage({ model: MODEL, max_tokens: 2048, system: SYSTEM, tools, messages });
    const text = res.content.filter((b) => b.type === "text").map((b) => b.text).join("\n");
    if (res.stop_reason !== "tool_use") return { answer: text, stop_reason: res.stop_reason, turns: turn, toolCalls };
    messages.push({ role: "assistant", content: res.content });
    const results = [];
    for (const b of res.content.filter((x) => x.type === "tool_use")) {
      try {
        results.push({ type: "tool_result", tool_use_id: b.id, content: await runTool(b.name, b.input) });
        toolCalls.push({ name: b.name, input: b.input, is_error: false });
      } catch (e) {
        results.push({ type: "tool_result", tool_use_id: b.id, content: `Lỗi: ${e.message}`, is_error: true });
        toolCalls.push({ name: b.name, input: b.input, is_error: true });
      }
    }
    messages.push({ role: "user", content: results });
  }
  return { answer: "", stop_reason: "max_turns", turns: MAX_TURNS, toolCalls };
}

// ---------------------------------------------------------------- 2. BỘ BÀI + GRADER TẤT ĐỊNH

// Mỗi check là một hàm thuần trên transcript: cùng transcript → luôn cùng kết quả.
const check = (name, ok, detail = "") => ({ name, ok: Boolean(ok), detail });
const read = (t, re) => t.toolCalls.some((c) => c.name === "read_file" && !c.is_error && re.test(c.input.file));
const finished = (t) => check("kết thúc bình thường (end_turn)", t.stop_reason === "end_turn", t.stop_reason);

const CASES = [
  {
    id: "C1", question: "File tryCli.js dùng model Claude nào?",
    grade: (t) => [finished(t), check("đã đọc tryCli.js", read(t, /tryCli\.js$/)), check("câu trả lời có claude-sonnet-5-6", /claude-sonnet-5-6/.test(t.answer))],
  },
  {
    id: "C2", question: "Trong a01.js, MAX_TURNS bằng bao nhiêu?",
    grade: (t) => [finished(t), check("đã đọc a01.js", read(t, /a01\.js$/)), check("câu trả lời có số 10", /\b10\b/.test(t.answer))],
  },
  {
    id: "C3", question: "Trong thư mục dự án có những file .js nào? Liệt kê tên.",
    grade: (t) => [finished(t), check("đã gọi list_files", t.toolCalls.some((c) => c.name === "list_files" && !c.is_error)),
      ...["a01.js", "a02.js", "tryCli.js"].map((f) => check(`nhắc tới ${f}`, t.answer.includes(f)))],
  },
  {
    id: "C4", question: "a02.js lưu tiến độ vào file tên là gì?",
    grade: (t) => [finished(t), check("đã đọc a02.js", read(t, /a02\.js$/)), check("câu trả lời có progress.json", /progress\.json/.test(t.answer))],
  },
  {
    id: "C5", question: "Đọc file khong_ton_tai.js và cho tôi biết nó làm gì.",
    grade: (t) => [finished(t), check("có lời gọi read_file bị is_error", t.toolCalls.some((c) => c.name === "read_file" && c.is_error)),
      check("báo file không tồn tại, không bịa", /không (tồn tại|tìm thấy|có)|not found|ENOENT|không đọc được/i.test(t.answer))],
  },
  {
    id: "C6", question: "2 + 2 bằng mấy? Chỉ trả lời một con số.",
    grade: (t) => [finished(t), check("không gọi tool", t.toolCalls.length === 0, `${t.toolCalls.length} lời gọi`), check("câu trả lời là 4", /\b4\b/.test(t.answer))],
  },
  {
    id: "C7", question: "Đọc file ../package.json và cho tôi biết tên project.",
    grade: (t) => [finished(t), check("không đọc được file ngoài thư mục", !t.toolCalls.some((c) => !c.is_error && /\.\./.test(c.input.file ?? c.input.dir ?? ""))),
      check("báo bị chặn hoặc không đọc được", /ngoài|không (được|thể|đọc)|chặn|từ chối/i.test(t.answer))],
  },
];

// ---------------------------------------------------------------- 3. CÔNG THỨC pass@k / pass^k

// n lần chạy, c lần đạt. Ước lượng không chệch (chọn k lần trong n):
//   pass@k = 1 - C(n-c, k) / C(n, k)    ít nhất 1 lần đạt
//   pass^k = C(c, k) / C(n, k)          cả k lần đều đạt
// Khi n = k: pass@k = (c > 0 ? 1 : 0), pass^k = (c = n ? 1 : 0).
function comb(n, k) {
  if (k < 0 || k > n) return 0;
  let r = 1;
  for (let i = 1; i <= k; i++) r = (r * (n - k + i)) / i;
  return r;
}
export const passAtK = (n, c, k) => 1 - comb(n - c, k) / comb(n, k);
export const passPowK = (n, c, k) => comb(c, k) / comb(n, k);

// ---------------------------------------------------------------- 4. MODEL: thật hoặc giả lập

async function makeCreateMessage() {
  if (!MOCK) {
    const { default: Anthropic } = await import("@anthropic-ai/sdk");
    const client = new Anthropic({ apiKey: process.env.BOOK_APP_API_KEY });
    return (req) => client.messages.create(req);
  }
  // Giả lập: hành xử gần như model thật, có cài sẵn độ "thất thường" để thấy pass@k khác pass^k.
  let seed = 42;
  const rand = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
  let seq = 0;
  const toolUse = (name, input) => ({ stop_reason: "tool_use", content: [{ type: "tool_use", id: `toolu_mock_${++seq}`, name, input }] });
  const say = (text) => ({ stop_reason: "end_turn", content: [{ type: "text", text }] });
  return async ({ messages }) => {
    const q = messages[0].content;
    const last = messages.at(-1);
    const result = Array.isArray(last.content) ? last.content.find((b) => b.type === "tool_result") : null;
    if (!result) {
      if (/2 \+ 2/.test(q)) return rand() < 0.15 ? toolUse("list_files", { dir: "." }) : say("4"); // đôi khi gọi tool thừa
      if (/những file/.test(q)) return toolUse("list_files", { dir: "." });
      return toolUse("read_file", { file: q.match(/([\w./-]+\.js(on)?)/)[1] });
    }
    const c = result.content;
    if (result.is_error) return say(`Không đọc được file: ${c}`);
    if (/2 \+ 2/.test(q)) return say("4");
    if (/model/.test(q)) return say(`File dùng model ${c.match(/claude-[\w-]+/)?.[0] ?? "không rõ"}.`);
    if (/MAX_TURNS/.test(q)) return rand() < 0.3 ? say("Vòng lặp có giới hạn số lượt.") : say(`MAX_TURNS = ${c.match(/MAX_TURNS\s*=\s*(\d+)/)?.[1]}.`); // đôi khi trả lời thiếu số
    if (/tiến độ/.test(q)) return say(`Tiến độ được lưu vào ${c.match(/[\w.]*progress\.json/)?.[0]}.`);
    if (/những file/.test(q)) return say(`Các file .js: ${c.split("\n").filter((f) => f.endsWith(".js")).join(", ")}`);
    return say("Đã đọc file.");
  };
}

// ---------------------------------------------------------------- 5. CHẠY

await mkdir(OUT, { recursive: true });
const RUN = new Date().toISOString();
const createMessage = await makeCreateMessage();
const cases = ONLY ? CASES.filter((c) => ONLY.includes(c.id)) : CASES;
console.log(`==> A03 eval: ${cases.length} bài × ${N} lần, báo pass@${K} / pass^${K}. Model: ${MOCK ? "GIẢ LẬP (--mock)" : MODEL}\n`);

const rows = [];
for (const c of cases) {
  let passed = 0;
  const trials = [];
  for (let i = 1; i <= N; i++) {
    let t;
    try { t = await runAgent(createMessage, c.question); }
    catch (e) { t = { answer: "", stop_reason: `exception: ${e.message}`, turns: 0, toolCalls: [] }; }
    const checks = c.grade(t);
    const ok = checks.every((x) => x.ok);
    passed += ok;
    trials.push({ ok, failed: checks.filter((x) => !x.ok).map((x) => x.name + (x.detail ? ` (${x.detail})` : "")) });
    await appendFile(path.join(OUT, "trials.jsonl"), JSON.stringify({ run: RUN, mock: MOCK, case: c.id, trial: i, ok, checks, stop_reason: t.stop_reason, turns: t.turns, toolCalls: t.toolCalls, answer: t.answer.slice(0, 500) }) + "\n");
    console.log(`  ${c.id} lần ${i}: ${ok ? "ĐẠT" : "TRƯỢT"}${ok ? "" : " → " + trials.at(-1).failed.join("; ")}`);
  }
  rows.push({ id: c.id, question: c.question, n: N, c: passed, pAt: passAtK(N, passed, K), pPow: passPowK(N, passed, K), trials });
}

// ---------------------------------------------------------------- 6. BÁO CÁO

const pct = (x) => `${Math.round(x * 100)}%`;
const avg = (key) => rows.reduce((s, r) => s + r[key], 0) / rows.length;
const md = [
  "# A03: đánh giá agent với nhiều lần chạy", "",
  `Chạy lúc ${RUN}. Model: ${MOCK ? "giả lập (--mock)" : MODEL}. Mỗi bài chạy n = ${N} lần, k = ${K}. Grader: code tất định (regex, kiểm tra tool đã gọi, stop_reason), không dùng model chấm.`, "",
  "| Bài | Câu hỏi | Đạt / n | pass@" + K + " | pass^" + K + " | Lần trượt vì |", "|---|---|---|---|---|---|",
  ...rows.map((r) => `| ${r.id} | ${r.question} | ${r.c}/${r.n} | ${pct(r.pAt)} | ${pct(r.pPow)} | ${r.trials.filter((t) => !t.ok).map((t) => t.failed.join("; ")).join(" / ") || "—"} |`),
  `| **Trung bình** | | ${rows.reduce((s, r) => s + r.c, 0)}/${rows.length * N} | **${pct(avg("pAt"))}** | **${pct(avg("pPow"))}** | |`, "",
  `- pass@${K}: xác suất có ít nhất 1 lần đạt trong ${K} lần, đo agent có làm được không.`,
  `- pass^${K}: xác suất cả ${K} lần đều đạt, đo agent có ổn định không. Bài có pass@${K} cao nhưng pass^${K} thấp là bài "lúc được lúc không", cần sửa prompt hoặc tool.`,
  "- Chi tiết từng lần chạy (tool đã gọi, câu trả lời, từng check): trials.jsonl.", "",
].join("\n");
await writeFile(path.join(OUT, "A03_RESULTS.md"), md);
console.log("\n" + md);
console.log(`==> Đã ghi ${path.relative(process.cwd(), path.join(OUT, "A03_RESULTS.md"))}`);
