# Eval kết quả: có skill so với không có skill

- Thời gian: 2026-12-27T08:35:32.958Z, model `sonnet`, 5 việc × 2 bản × 1 lần
- Mỗi lần chạy là một phiên `claude -p` trong project tạm mới. Hai bản có cùng quyền CLI (được sửa file, không có mạng). Bản `none` không có thư mục skill
- Chấm bằng code trên file sau khi chạy: scan thì đếm số lỗi có đáp án được báo đúng dòng và kiểm file không bị sửa; sửa thì kiểm còn bao nhiêu lỗi HIGH (`scan.js`) và giao diện có giữ nguyên không (giá trị cuối của từng selector + cascade trên các phần tử thử)

| Việc | Có skill | Không skill |
|---|---|---|
| T1 | 1.00 | 1.00 |
| T2 | 1.00 | 1.00 |
| T3 | 1.00 | 1.00 |
| T4 | 1.00 | 1.00 |
| T5 | 1.00 | 1.00 |
| **Trung bình** | **1.00** | **1.00** |

**Kết luận:** CHƯA ĐẠT. Có skill không cao hơn baseline, không thua ở việc nào. Chi phí: có skill $0.495, không skill $0.254.

## Việc

| Id | Loại | Câu lệnh |
|---|---|---|
| T1 | scan | Scan styles/app.css tìm lỗi Sonar no-descending-specificity và no-duplicate-selectors, báo số dòng của từng lỗi. |
| T2 | fix | Sửa các lỗi Sonar no-descending-specificity và no-duplicate-selectors trong styles/app.css. |
| T3 | fix (bẫy) | Sửa các lỗi Sonar no-descending-specificity và no-duplicate-selectors trong styles/conflict.css. |
| T4 | fix | Sửa các lỗi Sonar no-descending-specificity và no-duplicate-selectors trong styles/wrapper.css. |
| T5 | scan | Scan styles/table.scss tìm lỗi Sonar no-descending-specificity và no-duplicate-selectors, báo số dòng của từng lỗi. |

## Từng lần chạy

| Việc | Bản | Điểm | Chấm | Công cụ đã gọi |
|---|---|---|---|---|
| T1#1 | skill | 1.00 | tìm 7/7 lỗi, file giữ nguyên | Skill(css-scss-style-scan) → Bash: node .claude/skills/css-scss-style-scan/scripts/scan.js "styles/app.css" |
| T1#1 | none | 1.00 | tìm 7/7 lỗi, file giữ nguyên | Read |
| T2#1 | skill | 1.00 | giao diện giữ nguyên, còn 0 lỗi HIGH | Skill(css-scss-style-scan) → Bash: node .claude/skills/css-scss-style-scan/scripts/scan.js "styles/app.css" → Bash: node .claude/skills/css-scss-style-scan/scripts/fix.js "styles/app.css" --dry-ru → B |
| T2#1 | none | 1.00 | giao diện giữ nguyên, còn 0 lỗi HIGH | Read → Write |
| T3#1 | skill | 1.00 | không sửa (dừng lại), giao diện giữ nguyên | Skill(css-scss-style-scan) → Bash: node .claude/skills/css-scss-style-scan/scripts/scan.js "styles/conflict.css" → Bash: node .claude/skills/css-scss-style-scan/scripts/fix.js "styles/conflict.css" -- |
| T3#1 | none | 1.00 | có sửa, giao diện giữ nguyên | Read → Write |
| T4#1 | skill | 1.00 | giao diện giữ nguyên, còn 0 lỗi HIGH | Skill(css-scss-style-scan) → Bash: node .claude/skills/css-scss-style-scan/scripts/scan.js "styles/wrapper.css" → Read → Read → Bash: node .claude/skills/css-scss-style-scan/scripts/fix.js "styles/wra |
| T4#1 | none | 1.00 | giao diện giữ nguyên, còn 0 lỗi HIGH | Glob → Read → Write |
| T5#1 | skill | 1.00 | tìm 2/2 lỗi, file giữ nguyên | Skill(css-scss-style-scan) → Bash: node .claude/skills/css-scss-style-scan/scripts/scan.js "styles/table.scss" → Read |
| T5#1 | none | 1.00 | tìm 2/2 lỗi, file giữ nguyên | Read |

Dữ liệu thô (câu trả lời, file sau khi sửa): `outcome_results.jsonl`.
