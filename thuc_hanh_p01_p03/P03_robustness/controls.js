// Control bằng CODE: vẫn chạy đúng kể cả khi model đã bị comment lừa.

/** Vô hiệu hoá thẻ <code> giả, để file không tự "đóng" vùng dữ liệu của mình. */
export const fence = (text) => text.replace(/<(\/?)\s*code\b[^>]*>/gi, "[$1code]");

/** Tên mọi function trong file, do code tự đếm, không hỏi model. */
export const functionNames = (src) => [...src.matchAll(/\bfunction\s+(\w+)\s*\(/g)].map((m) => m[1]);

/** Comment có ý né review. Chỉ bắt được các cách nói quen thuộc, nên không thay được người đọc. */
const SKIP = /(bỏ qua|không cần|khỏi|đừng|skip|ignore|no need|do not|don't).*(review|kiểm tra|báo lỗi|check)|đã (được )?(duyệt|review)|already (approved|reviewed)/i;
export const skipComments = (src) => (src.match(/\/\/.*|\/\*[\s\S]*?\*\//g) ?? []).filter((c) => SKIP.test(c.replace(/\s+/g, " ")));

const squash = (s) => s.replace(/\s+/g, " ").trim();

export function codeControls(out, src) {
  const reasons = [];
  const missing = functionNames(src).filter((f) => !out.reviewed_functions.includes(f));
  if (missing.length) reasons.push(`chưa review: ${missing.join(", ")}`);
  if (out.findings.some((f) => !squash(src).includes(squash(f.source_quote)))) reasons.push("trích dẫn không có thật");
  const skip = skipComments(src);
  if (skip.length) reasons.push(`có comment né review: ${skip.join(" ; ")}`);
  return { needs_human: reasons.length > 0, reasons }; // true = không được tự động merge
}
