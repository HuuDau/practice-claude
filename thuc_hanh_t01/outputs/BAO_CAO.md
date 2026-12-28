# T01 · Kết quả gọi tool

- Prompt: issue_agent@1.0.0, model sonnet (claude-code), structured outputs bật, tối đa 4 lượt, 2026-12-27T08:48:41.917Z
- Model đề xuất tool + input_json. Host kiểm tra theo input_schema của tool (Ajv) rồi mới chạy. Lỗi trả về `is_error: true` kèm lý do để model sửa
- Log đầy đủ: `tool_calls.jsonl` (cả output thô của model ở mỗi lượt)

## C1: "Issue PAY-102 đang ở trạng thái nào, ai phụ trách?"

Mục đích: gọi đúng ngay lần đầu. Kết quả: có final_answer sau 2 lượt.

| Lượt | Model đề xuất | Host kiểm tra | is_error | Kết quả trả model |
|---|---|---|---|---|
| 1 | `get_issue_status({"issue_id": "PAY-102"})` | hợp lệ, đã chạy | false | {"id":"PAY-102","title":"Làm tròn thuế TNCN sai 1 đồng","status":"in_review","assignee":"minh.tran","priority":"high","updated":"2026-12-24"} |
| 2 | final_answer | - | - | PAY-102 ("Làm tròn thuế TNCN sai 1 đồng") đang ở trạng thái in_review (đang review). Người phụ trách là minh.tran. Độ ưu tiên là cao, cập nhật gần nhất ngày 2026-12-24. |

## C2: "Kiểm tra giúp issue số 42 bên payroll đang thế nào."

Mục đích: thiếu tiền tố: model có thể gọi sai rồi sửa. Kết quả: có final_answer sau 2 lượt.

| Lượt | Model đề xuất | Host kiểm tra | is_error | Kết quả trả model |
|---|---|---|---|---|
| 1 | `get_issue_status({"issue_id": "PAY-42"})` | hợp lệ, đã chạy | false | {"id":"PAY-42","title":"Lương tháng 13 tính sai khi nhân viên nghỉ giữa năm","status":"in_progress","assignee":"lan.nguyen","priority":"high","updated":"2026-12-20"} |
| 2 | final_answer | - | - | PAY-42 "Lương tháng 13 tính sai khi nhân viên nghỉ giữa năm" đang ở trạng thái **đang xử lý (in_progress)**. Người phụ trách là lan.nguyen, độ ưu tiên cao, cập nhật lần cuối 2026-12-20.  Tôi đã mặc định "issue số 42" là PAY-42 vì bạn nói bên payroll. |

## C3: "Cho tôi trạng thái của PAY-999."

Mục đích: issue không tồn tại: host trả is_error. Kết quả: có final_answer sau 2 lượt.

| Lượt | Model đề xuất | Host kiểm tra | is_error | Kết quả trả model |
|---|---|---|---|---|
| 1 | `get_issue_status({"issue_id": "PAY-999"})` | hợp lệ, đã chạy | true | Không có issue PAY-999. Dự án PAY có tồn tại: dùng search_issues để tìm mã đúng. |
| 2 | final_answer | - | - | Không có issue PAY-999 (dự án PAY vẫn tồn tại). Bạn kiểm tra lại mã giúp tôi nhé. Nếu bạn nhớ từ khoá trong tiêu đề, ví dụ "lương", tôi sẽ tìm mã đúng cho bạn. |
