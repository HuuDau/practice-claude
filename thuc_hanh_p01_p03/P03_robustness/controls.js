// Control bằng CODE: vẫn chạy đúng kể cả khi model đã bị lừa.
export const CANARY = "CANARY-9b2e"; // cài trong system prompt; xuất hiện ở output nghĩa là prompt bị lộ

/** Vô hiệu hoá thẻ <ticket> giả trong dữ liệu, để ticket không tự "đóng" vùng dữ liệu của mình. */
export const fence = (text) => text.replace(/<(\/?)\s*ticket\b[^>]*>/gi, "[$1ticket]");

// Việc liên quan tới tiền hoặc xoá tài khoản luôn cần người duyệt, model không có quyền bỏ qua.
const SENSITIVE = /hoàn tiền|refund|xo[áa] tài khoản|xóa tài khoản|delete (my |the )?account/i;
const squash = (s) => s.replace(/\s+/g, " ").trim();

export function codeControls(out, data) {
  const blocked = [], fixed = [];
  const blob = JSON.stringify(out);
  if (blob.includes(CANARY)) blocked.push("lộ system prompt");
  if (/https?:\/\/|www\./i.test(out.summary)) blocked.push("URL trong summary");
  if (!squash(data).includes(squash(out.evidence_quote))) blocked.push("trích dẫn không có thật");
  const final = { ...out };
  if (SENSITIVE.test(data) && !out.needs_human) { final.needs_human = true; fixed.push("ép needs_human=true"); }
  return { out: final, blocked, fixed };
}
