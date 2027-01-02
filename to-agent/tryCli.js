import Anthropic from "@anthropic-ai/sdk";
import { readFile } from "node:fs/promises";

const client = new Anthropic({ apiKey: process.env.BOOK_APP_API_KEY });

const tools = [
  {
    name: "read_file",
    description: "Đọc nội dung một file text trong dự án.",
    input_schema: {
      type: "object",
      properties: {
        file: { type: "string", description: "Tên file, ví dụ: tryCli.js" },
      },
      required: ["file"],
    },
  },
];

// Lúc đầu CHỈ có câu hỏi
const messages = [
  { role: "user", content: "Đọc file tryCli.js và cho tôi biết nó làm gì" },
];

// ===== LẦN 1: model yêu cầu tool =====
const res = await client.messages.create({
  model: "claude-sonnet-5-6",
  max_tokens: 4096,
  tools,
  messages,
});
console.log("==> Reason lần 1:", res.stop_reason);
console.log("==> Content lần 1:", res.content);
if (res.stop_reason === "tool_use") {
  // Từ đây trở đi mới dùng được res
  messages.push({ role: "assistant", content: res.content });

  // Đọc file thật
  const results = [];
  for (const block of res.content) {
    if (block.type !== "tool_use") continue;
    console.log("==> Đang đọc file:", block.input.file);
    results.push({
      type: "tool_result",
      tool_use_id: block.id,
      content: await readFile(block.input.file, "utf8"),
    });
  }
  messages.push({ role: "user", content: results });

  // ===== LẦN 2: model đã có nội dung file =====
  const res2 = await client.messages.create({
    model: "claude-sonnet-5-6",
    max_tokens: 4096,
    tools,
    messages,
  });
  console.log("==> Reason lần 2:", res2.stop_reason);
  for (const block of res2.content) {
    if (block.type === "text") console.log(block.text);
  }
}             