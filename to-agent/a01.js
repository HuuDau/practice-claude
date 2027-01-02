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

const MAX_TURNS = 10;
let finished = false;


function printText(content) {
  for (const block of content) {
    if (block.type === "text") console.log(block.text);
  }
}

for (let turn = 1; turn <= MAX_TURNS && !finished; turn++) {
  const res = await client.messages.create({
    model: "claude-sonnet-5-6",
    max_tokens: 4096,
    tools,
    messages,
  });
  console.log(`==> Vòng ${turn}:`, res.stop_reason);

  switch (res.stop_reason) {
    case "tool_use":
          messages.push({ role: "assistant", content: res.content });
      
          const results = [];
          for (const block of res.content){
            if (block.type !== "tool_use") continue; 
            try{
                const text = await readFile(block.input.file,"utf8");
                results.push({
                type:"tool_result",
                tool_use_id : block.id,
                content: text
                } 
            )
            }catch(e){
                console.error("==> Lỗi đọc file:", e.message);
                 results.push({
                type: "tool_result",
                tool_use_id: block.id,
                content: `Lỗi: ${e.message}`,
                is_error: true, // sửa lỗi 4
        });
            }
            
          }
          messages.push({role:"user",content:results})
      // TODO 1: chuyển code push assistant + tool_result của bạn vào đây
      // TODO 2: bọc readFile trong try/catch, lỗi thì gửi is_error: true
      break; // chỉ thoát switch, vòng for chạy tiếp

    case "end_turn":
    case "stop_sequence":
        printText(res.content);
      // TODO 3: in các block text
      finished = true;
      break;

    case "pause_turn":
         messages.push({ role: "assistant", content: res.content });
      // TODO 4: push res.content với role assistant để model chạy tiếp
      break;

    case "max_tokens":
    case "model_context_window_exceeded":
        printText(res.content);
        console.warn("==> Câu trả lời bị cắt, lý do:", res.stop_reason);
      // TODO 5: in phần đã có và báo câu trả lời bị cắt
      finished = true;
      break;

    case "refusal":
         console.warn("==> Model từ chối trả lời:", res.stop_details);
      // TODO 6: báo model từ chối
      finished = true;
      break;

    default:
      throw new Error(`stop_reason lạ: ${res.stop_reason}`);
  }
}

if (!finished) console.log("Dừng vì quá số vòng cho phép");