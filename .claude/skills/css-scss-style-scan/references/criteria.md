# Tiêu chí chi tiết · css-scss-style-scan

Tài liệu tầng 3: chỉ đọc khi SKILL.md yêu cầu, tức là khi cần kiểm hoặc sửa nhãn C3–C5, hoặc khi người dùng muốn giải thích vì sao một selector bị báo lỗi. Việc tính specificity luôn do `scripts/scan.js` làm, phần dưới chỉ để đối chiếu.

## Quy tắc gốc

`no-descending-specificity`: khi hai selector kết thúc bằng cùng một phần tử (bỏ qua pseudo-class như `:hover`), selector có specificity thấp phải đứng trước selector có specificity cao.

Cách tính specificity (a, b, c), so từ trái sang phải:

- a: số `#id`
- b: số class, attribute, pseudo-class (`.x`, `[x]`, `:hover`, `:host`)
- c: số thẻ và pseudo-element (`td`, `p-table`, `::before`, `::ng-deep`)

Với SCSS, ghép selector lồng nhau và `&` thành selector đầy đủ trước khi so. Selector trong `@media` chỉ so với selector trong cùng `@media` đó.

## Tiêu chí

| Mã | Tiêu chí | Sai | Đúng |
|---|---|---|---|
| C1 | Base trước `:hover` / `:focus`, kể cả khi khác class cha | `.x .p-button:hover` rồi `.y .p-button` | Mọi base trước, mọi hover sau |
| C2 | Ít cụ thể trước, cụ thể sau | `tr.md-row-level-1 > td` rồi `tr > td` | `tr > td` rồi `tr.md-row-level-1 > td` |
| C3 | Hai host wrapper: `.md-table …` trước `p-table.md-table …` | `p-table.md-table th` rồi `.md-table th` | Ngược lại |
| C4 | Sticky/freeze: nhóm theo cùng class cuối, xếp theo specificity thật | `tbody tr:hover > .md-sticky` rồi `thead .md-sticky` | `thead .md-sticky` rồi `tbody tr:hover > .md-sticky` |
| C5 | Class của component trước block `:host ::ng-deep` dùng chung | `:host ::ng-deep .rc-table .rc-cell-text` rồi `.rc-ip-name .rc-cell-text` | Ngược lại |
| C6 | Mỗi selector một chỗ | Hai block `.d` riêng | Một block; các selector có cùng declarations thì gộp bằng dấu phẩy |
| C7 | SCSS: giá trị biến (shadow…) viết trên một dòng hoặc tách sang file variables | Biến xuống nhiều dòng, có thể gây WARN highlight của Sonar | Một dòng |

Tên class trong bảng là ví dụ. Áp dụng cùng nguyên tắc cho class khác.
