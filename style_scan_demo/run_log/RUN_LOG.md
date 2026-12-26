# Log chạy skill css-scss-style-scan · vòng kiểm tra – sửa

Chạy 2026-12-26T10:10Z, không gọi model: chỉ chạy script của skill theo đúng thứ tự trong SKILL.md (Bước 2 → 5).
Chạy trên bản sao trong `style_scan_demo/run_log/`, file `style_scan_demo/style.css` gốc giữ nguyên để làm bài test.

## Ca 1 · sửa hết lỗi trong giới hạn 3 vòng

**Bước 2 · scan** (chỉ đọc):

```console
$ node .claude/skills/css-scss-style-scan/scripts/scan.js style_scan_demo/run_log/style.copy.css
**style_scan_demo/run_log/style.copy.css**: 7 lỗi (HIGH 7, MEDIUM 0), 17 rule, kiểm bằng scripts/scan.js.

| Mức | Dòng | Tiêu chí | Lỗi | Cách sửa |
|---|---|---|---|---|
| HIGH | 8 | C1 | `.btn` (0,1,0) nằm sau `.btn:hover` (0,2,0) ở dòng 4 | Chuyển block dòng 8 lên trước dòng 4 |
| HIGH | 19 | C2 | `a` (0,0,1) nằm sau `.card .title a` (0,2,1) ở dòng 15 | Chuyển block dòng 19 lên trước dòng 15 |
| HIGH | 27 | C2 | `a:hover` (0,1,1) nằm sau `.card .title a` (0,2,1) ở dòng 15 | Chuyển block dòng 27 lên trước dòng 15 |
| HIGH | 41 | C6 | `.header` khai báo lại, đã có ở dòng 32 (giống hệt) | Xoá block dòng 41 |
| HIGH | 60 | C1 | `.footer .p-button` (0,2,0) nằm sau `.toolbar .p-button:hover` (0,3,0) ở dòng 59 | Chuyển block dòng 60 lên trước dòng 59 |
| HIGH | 63 | C2 | `tr > td` (0,0,2) nằm sau `tr.md-row-level-1 > td` (0,1,2) ở dòng 62 | Chuyển block dòng 63 lên trước dòng 62 |
| HIGH | 66 | C6 | `.title` khai báo lại, đã có ở dòng 65 | Gộp vào block dòng 65, giữ giá trị đang thắng |
(exit 1)
```

**Bước 4 · dry-run** (xem kế hoạch, chưa ghi file):

```console
$ node .claude/skills/css-scss-style-scan/scripts/fix.js style_scan_demo/run_log/style.copy.css --dry-run
**style_scan_demo/run_log/style.copy.css** (dry-run, chưa ghi file)

Vòng kiểm tra – sửa (tối đa 3):
- Vòng 1: đầu vòng 7 lỗi HIGH, sửa 7, dừng ở 0, scan lại còn 0 → hết lỗi sửa được → vòng sau scan xác nhận
- Vòng 2: scan còn 0 lỗi sửa được → dừng

Đã sửa (7):
- Chuyển block `.btn` (dòng 8) lên trước `.btn:hover` (dòng 4)
- Chuyển block `a` (dòng 19) lên trước `.card .title a` (dòng 15)
- Chuyển block `a:hover` (dòng 27) lên trước `.card .title a` (dòng 19)
- Xoá block trùng `.header` (dòng 41), giống hệt block dòng 32
- Chuyển block `.footer .p-button` (dòng 55) lên trước `.toolbar .p-button:hover` (dòng 54)
- Chuyển block `tr > td` (dòng 58) lên trước `tr.md-row-level-1 > td` (dòng 57)
- Gộp block `.title` (dòng 61) vào block dòng 60

Scan lại sau khi sửa: còn 0 lỗi HIGH, không còn lỗi thứ tự hay block trùng.
(exit 0)
```

**Bước 4 · sửa** (ghi file, tạo .bak):

```console
$ node .claude/skills/css-scss-style-scan/scripts/fix.js style_scan_demo/run_log/style.copy.css
**style_scan_demo/run_log/style.copy.css**

Vòng kiểm tra – sửa (tối đa 3):
- Vòng 1: đầu vòng 7 lỗi HIGH, sửa 7, dừng ở 0, scan lại còn 0 → hết lỗi sửa được → vòng sau scan xác nhận
- Vòng 2: scan còn 0 lỗi sửa được → dừng

Đã sửa (7):
- Chuyển block `.btn` (dòng 8) lên trước `.btn:hover` (dòng 4)
- Chuyển block `a` (dòng 19) lên trước `.card .title a` (dòng 15)
- Chuyển block `a:hover` (dòng 27) lên trước `.card .title a` (dòng 19)
- Xoá block trùng `.header` (dòng 41), giống hệt block dòng 32
- Chuyển block `.footer .p-button` (dòng 55) lên trước `.toolbar .p-button:hover` (dòng 54)
- Chuyển block `tr > td` (dòng 58) lên trước `tr.md-row-level-1 > td` (dòng 57)
- Gộp block `.title` (dòng 61) vào block dòng 60

Scan lại sau khi sửa: còn 0 lỗi HIGH, không còn lỗi thứ tự hay block trùng.

Đã ghi style_scan_demo/run_log/style.copy.css. Bản gốc: style_scan_demo/run_log/style.copy.css.bak
(exit 0)
```

**Bước 5 · scan lại để xác nhận:**

```console
$ node .claude/skills/css-scss-style-scan/scripts/scan.js style_scan_demo/run_log/style.copy.css
**style_scan_demo/run_log/style.copy.css**: 0 lỗi (HIGH 0, MEDIUM 0), 15 rule, kiểm bằng scripts/scan.js.

Không có lỗi.
(exit 0)
```

## Ca 2 · điểm dừng: đổi thứ tự có thể đổi giao diện

File có 2 block `.dup` trùng nhau, giữa chúng là `.mid` cùng specificity (0,1,0) và cùng property `color`. Gộp `.dup` sẽ đổi thứ tự với `.mid`, nên script dừng thay vì tự sửa.

```console
$ cat style_scan_demo/run_log/conflict.copy.css
.dup { color: red; }

.mid { color: blue; }

.dup { color: green; padding: 4px; }
(exit 0)
```

```console
$ node .claude/skills/css-scss-style-scan/scripts/scan.js style_scan_demo/run_log/conflict.copy.css
**style_scan_demo/run_log/conflict.copy.css**: 1 lỗi (HIGH 1, MEDIUM 0), 3 rule, kiểm bằng scripts/scan.js.

| Mức | Dòng | Tiêu chí | Lỗi | Cách sửa |
|---|---|---|---|---|
| HIGH | 5 | C6 | `.dup` khai báo lại, đã có ở dòng 1 | Gộp vào block dòng 1, giữ giá trị đang thắng |
(exit 1)
```

```console
$ node .claude/skills/css-scss-style-scan/scripts/fix.js style_scan_demo/run_log/conflict.copy.css
**style_scan_demo/run_log/conflict.copy.css**

Vòng kiểm tra – sửa (tối đa 3):
- Vòng 1: đầu vòng 1 lỗi HIGH, sửa 0, dừng ở 1, scan lại còn 1 → không sửa được lỗi nào nữa → dừng

Đã sửa (0):
- không có

Dừng, cần người quyết định (1):
- dòng 5 [C6] `.dup`: block `.mid` (dòng 3) cùng specificity với `.dup` và cùng property color, đổi thứ tự có thể đổi giao diện

Scan lại sau khi sửa: còn 1 lỗi HIGH.
- dòng 5 [C6] `.dup` khai báo lại, đã có ở dòng 1
(exit 1)
```

Kết quả: script dừng, exit 1, **không ghi file** (không có .bak). Theo Bước 4 trong SKILL.md, agent phải báo nguyên văn lý do và hỏi người dùng, không tự sửa tay để vượt qua.
