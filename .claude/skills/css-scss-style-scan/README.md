# css-scss-style-scan

Skill của Claude Code quét file `.css` / `.scss` tìm lỗi thứ tự selector (`no-descending-specificity`) và block trùng, theo tiêu chí Sonar/Stylelint. Skill có thể sửa file khi được yêu cầu.

```
css-scss-style-scan/
├── SKILL.md          lời dặn cho Claude + allowed-tools
├── README.md         file này: cách dùng và bảng quyền
└── scripts/
    ├── scan.js       tìm lỗi, chỉ đọc
    ├── fix.js        sửa file, thao tác rủi ro
    └── package.json  {"type": "module"} để script chạy được ở mọi project
```

## Cách dùng

```
/css-scss-style-scan style_scan_demo/style.css         scan, chỉ báo cáo
/css-scss-style-scan style_scan_demo/style.css fix     sửa file
```

Script cũng chạy độc lập được (Node ≥ 18, không cần cài package):

```bash
node .claude/skills/css-scss-style-scan/scripts/scan.js <file> [--json]
node .claude/skills/css-scss-style-scan/scripts/fix.js <file> [--dry-run]
```

## Bảng quyền

Khai trong `allowed-tools` của `SKILL.md`. Đây là các quyền được dùng **không cần hỏi** khi skill đang chạy.

| Quyền | Dùng để | Vì sao cần |
|---|---|---|
| `Read` | Đọc file style để đối chiếu dòng và selector mà script báo | Báo cáo phải đúng với file thật. Chỉ đọc, không có rủi ro |
| `Bash(node …/scripts/scan.js:*)` | Tìm lỗi, tính specificity | Tính bằng code cho kết quả giống nhau mỗi lần chạy, Claude tự nhẩm dễ sai. Script chỉ đọc file |
| `Bash(node …/scripts/fix.js:*)` | Sửa file khi người dùng yêu cầu "fix" | Sửa file là thao tác dễ làm đổi giao diện, nên chỉ cho sửa qua script có luật cố định (xem dưới) |
| `Bash(npx --no-install stylelint:*)` | Đối chiếu với Stylelint của project, nếu có | `--no-install` nên không tự tải hay cài package về máy |

**Không cấp:**

| Quyền | Vì sao không cần |
|---|---|
| `Edit`, `Write` | Mọi thay đổi file đi qua `fix.js`. Claude không được tự cắt dán block |
| `Bash` không giới hạn | Chỉ cho chạy đúng 3 lệnh trên. Lệnh khác (xoá file, `npm install`, `git push`…) vẫn phải hỏi người dùng |
| `WebFetch`, `WebSearch`, MCP | Skill không cần mạng. Bỏ khả năng gửi dữ liệu ra ngoài cũng loại một yếu tố của "lethal trifecta", vì file style là nội dung không tin cậy |

Lưu ý: `allowed-tools` chỉ **cho phép trước** các quyền trên, không chặn hẳn các tool khác. Tool ngoài danh sách vẫn phải qua hỏi quyền như bình thường. Muốn chặn cứng thì thêm luật `deny` trong `.claude/settings.json`.

## Mức tự do theo rủi ro

| Việc | Rủi ro | Ai làm |
|---|---|---|
| Đọc file, viết báo cáo, giải thích lỗi | Thấp | Claude tự làm |
| Tính specificity, tìm lỗi | Trung bình: sai thì báo cáo sai | `scan.js` |
| Di chuyển block, gộp block trùng, ghi file | **Cao**: sai thì đổi giao diện | `fix.js`, luật cố định, Claude không tự ứng biến |

Luật cố định trong `fix.js`:

1. Chỉ di chuyển nguyên block `{ … }`, không tách property, không đổi giá trị.
2. Trước khi di chuyển, xem các block bị nhảy qua. Có block cùng specificity, cùng property (kể cả shorthand như `background` và `background-color`) và có thể áp dụng cho cùng phần tử thì **dừng ở lỗi đó**, báo người dùng quyết định.
3. Gộp block trùng: giữ giá trị đang thắng (block sau, trừ khi block trước có `!important`).
4. Không tự sửa rule SCSS lồng nhau, rule ở hai khối `@media` khác nhau, rule có comment bên trong hoặc có `@include`.
5. Tạo file `.bak` trước khi ghi. Tối đa 3 vòng, sau đó scan lại và báo lỗi còn lại.

## Kết quả chạy thử

| File | `scan.js` | `fix.js` |
|---|---|---|
| `style_scan_demo/style.css` | 7 lỗi HIGH (C1 ×2, C2 ×3, C6 ×2) | Sửa cả 7, scan lại còn 0 lỗi, có file `.bak` |
| File có block nằm giữa cùng specificity, cùng `color` | Báo lỗi C6 | **Dừng**: "block `.mid` cùng specificity với `.dup` và cùng property color, đổi thứ tự có thể đổi giao diện" |
| File SCSS lồng nhau + biến nhiều dòng | Ghép selector lồng nhau, báo C1 và C7 (MEDIUM) | **Dừng**: "rule SCSS lồng nhau, cần sửa tay" |

## Hạn chế

- Phân loại C3/C4/C5 dựa vào mẫu tên selector, Claude cần kiểm lại nhãn.
- Không thay được Sonar hay Stylelint. Báo cáo chỉ nói "đã kiểm bằng `scan.js`".
- Parser không hỗ trợ hết cú pháp SCSS (`@each`, `@if`, mixin). Rule nằm trong các khối đó bị bỏ qua.
