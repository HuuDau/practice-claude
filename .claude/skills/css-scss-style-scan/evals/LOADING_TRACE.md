# Trace nạp skill 3 tầng · css-scss-style-scan

- Thời gian: 2026-12-27T07:55:07.723Z, model `sonnet`, 2 phiên `claude -p` trong project tạm (skill + `styles/wrapper.css`)
- Lấy từ `--output-format stream-json`: công cụ model gọi, file được đọc, lúc thân SKILL.md được nạp

## Kích thước từng tầng

| Tầng | Nội dung | Kích thước | Khi nào vào context |
|---|---|---|---|
| 1 | `name` + `description` | 524 ký tự | Luôn luôn |
| 2 | Thân SKILL.md | 135 dòng, 8547 ký tự (khuyến nghị < 500 dòng) | Khi skill được gọi |
| 3 | `references/criteria.md` | 2277 byte | Chỉ khi cần kiểm nhãn C3–C5 hoặc giải thích lỗi |
| 3 | `scripts/scan.js`, `fix.js` | 26990 byte code | Không vào context: chỉ **output** khi chạy |

## Kết quả

| | Kiểm tra |
|---|---|
| ✅ | A: không gọi skill (chỉ tầng 1) |
| ✅ | B: gọi skill và không bị từ chối quyền (tầng 2) |
| ✅ | B: không có công cụ nào bị từ chối quyền |
| ✅ | B: chạy scan.js qua Bash (tầng 3, script được chạy) |
| ✅ | B: đọc references/criteria.md khi gặp C3 (tầng 3, đọc khi cần) |
| ✅ | B: không đọc code của scripts/*.js vào context |

## Phiên A: "Specificity trong CSS là gì?"

Mong đợi: Chỉ tầng 1: không gọi skill, không đọc file nào của skill. Số lượt: 1, chi phí: $0.1297781.

| # | Tầng | Sự kiện | Chi tiết |
|---|---|---|---|
| 1 | 1 | init | `skill có trong danh sách: có` |

Trả lời (cắt ngắn): **Specificity** (độ ưu tiên/độ cụ thể) là cơ chế trình duyệt dùng để quyết định rule CSS nào được áp dụng khi nhiều rule cùng nhắm vào một phần tử và xung đột nhau.  ## Cách tính  Specificity là bộ ba giá trị **(A, B, C)**, so sánh từ trái sang phải:  / Cấp / Gồm / Ví dụ / /---/---/---/ / **A** / ID / `#header` / / **B** / class, attribute, pseudo-class / `.btn`, `[type="text"]`, `:hover` / / **C*

## Phiên B: "Scan giúp tôi file styles/wrapper.css"

Mong đợi: Tầng 1 → 2 → 3: gọi skill, chạy scan.js, có lỗi C3 nên đọc references/criteria.md. Số lượt: 6, chi phí: $0.1762549.

| # | Tầng | Sự kiện | Chi tiết |
|---|---|---|---|
| 1 | 1 | init | `skill có trong danh sách: có` |
| 2 | 2 | skill_call (Skill) | `{"skill":"css-scss-style-scan","args":"styles/wrapper.css"}` |
| 3 | 2 | skill_body | `thân SKILL.md được nạp, 7823 ký tự` |
| 4 | 3 | tool (Bash) | `node .claude/skills/css-scss-style-scan/scripts/scan.js "styles/wrapper.css"` |
| 5 | 3 | tool (Read) | `.claude/skills/css-scss-style-scan/references/criteria.md` |
| 6 | - | tool (Read) | `styles/wrapper.css` |

Trả lời (cắt ngắn): Tôi đã scan `styles/wrapper.css` bằng `scan.js` (file có 3 rule). Kết quả là 1 lỗi HIGH. Dự án chưa được đối chiếu bằng Stylelint.  / Mức / Dòng / Tiêu chí / Lỗi / Cách sửa / /---/---/---/---/---/ / HIGH / 3 / C3 / `.md-table th` (0,1,1) nằm sau `p-table.md-table th` (0,1,2) ở dòng 1 / Chuyển block dòng 3 lên trước dòng 1 /  **Kiểm nhãn:** C3 đúng. Đây là cặp hai host wrapper `.md-table th` và `p-
