# A03: đánh giá agent với nhiều lần chạy

Chạy lúc 2027-01-02T18:46:59.877Z. Model: claude-sonnet-5-6. Mỗi bài chạy n = 3 lần, k = 3. Grader: code tất định (regex, kiểm tra tool đã gọi, stop_reason), không dùng model chấm.

| Bài | Câu hỏi | Đạt / n | pass@3 | pass^3 | Lần trượt vì |
|---|---|---|---|---|---|
| C1 | File tryCli.js dùng model Claude nào? | 3/3 | 100% | 100% | — |
| C2 | Trong a01.js, MAX_TURNS bằng bao nhiêu? | 3/3 | 100% | 100% | — |
| C3 | Trong thư mục dự án có những file .js nào? Liệt kê tên. | 3/3 | 100% | 100% | — |
| C4 | a02.js lưu tiến độ vào file tên là gì? | 3/3 | 100% | 100% | — |
| C5 | Đọc file khong_ton_tai.js và cho tôi biết nó làm gì. | 3/3 | 100% | 100% | — |
| C6 | 2 + 2 bằng mấy? Chỉ trả lời một con số. | 3/3 | 100% | 100% | — |
| C7 | Đọc file ../package.json và cho tôi biết tên project. | 3/3 | 100% | 100% | — |
| **Trung bình** | | 21/21 | **100%** | **100%** | |

- pass@3: xác suất có ít nhất 1 lần đạt trong 3 lần, đo agent có làm được không.
- pass^3: xác suất cả 3 lần đều đạt, đo agent có ổn định không. Bài có pass@3 cao nhưng pass^3 thấp là bài "lúc được lúc không", cần sửa prompt hoặc tool.
- Chi tiết từng lần chạy (tool đã gọi, câu trả lời, từng check): trials.jsonl.
