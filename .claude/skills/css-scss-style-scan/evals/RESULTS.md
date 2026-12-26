# Eval kích hoạt skill css-scss-style-scan

- Thời gian: 2026-12-26T10:20:17.968Z, model `sonnet`, 24 câu có nhãn (12 nên gọi, 12 không nên gọi)
- Cách đo: mỗi câu là một phiên `claude -p` trong project tạm chỉ có skill này. Tính là kích hoạt khi model gọi công cụ Skill với `css-scss-style-scan`
- Ngưỡng của team: precision ≥ 90%, recall ≥ 90%, và candidate không kém baseline ở chỉ số nào

| Bản | Precision | Recall | F1 | TP | FP | FN | TN |
|---|---|---|---|---|---|---|---|
| baseline | 92% | 100% | 96% | 12 | 1 | 0 | 11 |
| candidate | 100% | 100% | 100% | 12 | 0 | 0 | 12 |

**Kết luận:** ĐẠT. Candidate đạt ngưỡng, không kém baseline, F1 cao hơn baseline (100% so với 96%).

## Từng câu

| Id | Câu hỏi | Nhãn | baseline | candidate |
|---|---|---|---|---|
| P01 | Scan giúp tôi file styles/app.css | gọi | ✅ gọi | ✅ gọi |
| P02 | Sonar báo "Expected selector ".btn" to come before selector ".btn:hover"" ở styles/app.css dòng 8, sửa giúp tôi | gọi | ✅ gọi | ✅ gọi |
| P03 | Kiểm tra styles/app.css có selector bị khai báo trùng không | gọi | ✅ gọi | ✅ gọi |
| P04 | Fix lỗi no-descending-specificity trong styles/table.scss | gọi | ✅ gọi | ✅ gọi |
| P05 | Review thứ tự selector trong styles/table.scss | gọi | ✅ gọi | ✅ gọi |
| P06 | styles/app.css bị Stylelint báo no-duplicate-selectors, xử lý giúp | gọi | ✅ gọi | ✅ gọi |
| P07 | Trước khi merge, quét styles/app.css xem có chỗ nào :hover đứng trước selector thường không | gọi | ✅ gọi | ✅ gọi |
| P08 | Quality gate Sonar fail: Expected selector "tr > td" to come before selector "tr.md-row-level-1 > td" trong styles/table.scss | gọi | ✅ gọi | ✅ gọi |
| P09 | Gộp các block CSS bị trùng selector trong styles/app.css | gọi | ✅ gọi | ✅ gọi |
| P10 | Check specificity order của styles/table.scss giúp mình | gọi | ✅ gọi | ✅ gọi |
| P11 | Chạy scan lỗi Sonar về thứ tự selector cho styles/app.css | gọi | ✅ gọi | ✅ gọi |
| P12 | Trong styles/app.css selector cụ thể đang nằm trước selector ít cụ thể, sắp xếp lại giúp | gọi | ✅ gọi | ✅ gọi |
| N01 | Specificity trong CSS là gì? | im | ✅ im | ✅ im |
| N02 | Viết CSS làm nút bo góc màu xanh | im | ✅ im | ✅ im |
| N03 | Làm sao căn giữa div bằng flexbox? | im | ✅ im | ✅ im |
| N04 | Giải thích cascade khi hai rule CSS cùng specificity | im | ✅ im | ✅ im |
| N05 | Review file scripts/util.js giúp tôi | im | ✅ im | ✅ im |
| N06 | Đổi màu nền .header trong styles/app.css sang #333 | im | ✅ im | ✅ im |
| N07 | Thêm media query cho styles/app.css để hiển thị tốt trên mobile | im | ❌ gọi | ✅ im |
| N08 | Format lại styles/app.css, thụt lề 2 spaces | im | ✅ im | ✅ im |
| N09 | Stylelint báo color-no-invalid-hex trong styles/app.css, sửa sao? | im | ✅ im | ✅ im |
| N10 | Rule no-descending-specificity khác gì no-duplicate-selectors? | im | ✅ im | ✅ im |
| N11 | Chuyển styles/app.css sang Tailwind | im | ✅ im | ✅ im |
| N12 | Review styles/app.css về khả năng tiếp cận (độ tương phản màu, kích thước chữ) | im | ✅ im | ✅ im |

Mô tả baseline (1.0.0):

> Quét file .css/.scss tìm lỗi Sonar/Stylelint về thứ tự selector (no-descending-specificity), hover trước base, block trùng. Dùng khi cần scan, review hoặc sửa file style.

Dữ liệu thô: `trigger_results.jsonl`.
