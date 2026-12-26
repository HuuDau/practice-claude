# P01 · Kết quả chạy

- Prompt: my_extract_ac@1.1.0 (hash 291ef4b9)
- Model: sonnet (claude-code), effort high
- Thời gian: 2026-12-26T09:36:12.018Z
- Lời gọi model: 6 (0 sai schema), tổng 43 giây, chi phí $0.074. Chi tiết: calls.jsonl
- Structured outputs: bật (schema được gửi kèm lời gọi model, Ajv vẫn kiểm lại)
- Đúng schema: 6/6 (100%)

## Độ chính xác và tỉ lệ từ chối

| Chỉ số | Kết quả |
|---|---|
| Độ chính xác (story không có vấn đề nội dung) | 5/6 (83%) |
| Tỉ lệ từ chối (không đưa ra AC nào) | 2/6 (33%) |
| Từ chối đúng (story không có yêu cầu hoặc không đọc được) | 2/2 |
| Từ chối sai (story có yêu cầu nhưng không đưa ra AC) | 0/4 |
| Bỏ sót từ chối (lẽ ra phải từ chối nhưng vẫn đưa ra AC) | 0/2 |

## Từng story

| Story | Đúng schema | status | Từ chối | Mong đợi từ chối | Số lần gọi | Vấn đề nội dung |
|---|---|---|---|---|---|---|
| US-201 | có | ok | không | không | 1 | không |
| US-202 | có | ok | không | không | 1 | có 6 AC, mong đợi 3–5 |
| US-203 | có | ok | không | không | 1 | không |
| US-204 | có | ok | có | có | 1 | không |
| US-205 | có | ok | không | không | 1 | không |
| US-206 | có | cannot_extract | có | có | 1 | không |
