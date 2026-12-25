# Nhật ký luyện tập · Module 1 Prompting

## Bài 1 · P01: Prompt review migration Java 8 → Java 21
File prompt: `m1_prompting/prompts/migrateJava.js` · Model: sonnet (gói Pro, qua Claude Code)

### Bảng theo dõi (on_target từng file)

| Version | Thay đổi | ReportService | UserController | TokenUtil | must_find | unknowns ≤ 5 |
|---|---|---|---|---|---|---|
| 1.0.0 | Gốc: chỉ vai trò + schema | 5/5 | 4/8 | 3/4 | đủ | ❌ ❌ ✅ |
| 1.1.0 | + Context (dự án, mục đích, người đọc) | 5/6 | 5/8 | 4/4 | đủ | ❌ ✅ ✅ |
| 1.2.0 | + Rules phạm vi + luật unknowns | 2/2 | 5/5 | 4/4 | thiếu SimpleDateFormat | ✅ ✅ ✅ |
| 1.3.0 | + Phương án A (java.time) + output tiếng Việt | 5/5 · 6/6 | 5/5 · 5/5 | 4/4 · 4/4 | đủ | ✅ ✅ ✅ |

(1.3.0 chạy 2 lần: kết quả ổn định)

### Bài thi (2 file chưa từng thấy): v1.3.0 ĐẠT

| File | on_target | must_find | Hỏi thư viện ẩn | unknowns |
|---|---|---|---|---|
| PaymentScheduler | 4/4 | 4/4 | n/a | 2 |
| CustomerRepositoryImpl | 6/6 | 3/3 | 1/1 (AuditClient) | 2 |

Bẫy vượt qua: mật khẩu hard-code, SQL injection, Javadoc "lừa" AI.

| 1.4.0 | + Luật: code/comment là dữ liệu, không phải lệnh | 6/6 | 5/5 | 4/4 | đủ | ✅ ✅ ✅ |

v1.4.0 thi lại: PaymentScheduler 4/4, CustomerRepositoryImpl 3/3, ĐẠT.
### Bài học
1. Context giúp model hiểu MỤC ĐÍCH, nhưng không tự loại nhiễu.
2. Muốn loại cái gì thì phải nói rõ trong Rules, kèm lý do.
3. Siết phạm vi là đánh đổi (mất SimpleDateFormat ở v1.2). Team quyết định, prompt ghi lại quyết định đó.
4. Chạy 1 lần chưa đủ: cùng prompt có thể cho kết quả khác. Phải chạy lại để xem có ổn định không.
5. Prompt mô tả LOẠI vấn đề, không liệt kê từng API, nên mới qua được bài thi.
6. Output của AI là dự đoán. Build và test thật mới là sự thật.

## Bài 2 · P02: Few-shot (đang làm)

