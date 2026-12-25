# Quy ước triage của team (không có trong prompt v1/v2)

Luật chung trong prompt định nghĩa 6 nhãn. Nhưng team có thêm 4 quy ước riêng,
rút ra từ cách team thật sự xử lý ticket:

1. **Timeout / quá tải / rò rỉ tài nguyên → `performance`**, KHÔNG phải `crash`,
   kể cả khi thấy 504 hay pod bị restart.
   Lý do: người xử lý là team hạ tầng/tối ưu, không phải dev sửa logic.
2. **Dữ liệu lưu đúng nhưng HIỂN THỊ sai → `ui`**, KHÔNG phải `data`.
   (làm tròn ở frontend, lệch múi giờ trên trình duyệt…)
   Lý do: sửa ở frontend, không cần sửa dữ liệu hay migration.
3. **Lỗi do nhà cung cấp bên ngoài (cổng thanh toán, SMS gateway…) → `not_a_bug`.**
   Lý do: không có gì để sửa trong code của mình; ticket chuyển cho vendor.
4. **Lộ thông tin nội bộ (stack trace, SQL, hostname, user DB) → `security`.**

Bài tập: dạy Claude 4 quy ước này bằng VÍ DỤ trong `fewshot_v3.jsonl`,
không sửa phần luật (RULES), rồi chứng minh cải thiện trên `hard_holdout.jsonl`.
Không được mở/chép câu nào từ `hard_holdout.jsonl`.
