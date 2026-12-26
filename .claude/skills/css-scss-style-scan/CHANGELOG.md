# Changelog · css-scss-style-scan

| | |
|---|---|
| Người phụ trách | daunh |
| Phiên bản hiện tại | 1.1.0 |
| Ngừng dùng sau | 2027-02-28. Trước ngày này owner chạy lại eval (mục "Đánh giá" bên dưới), rồi gia hạn bằng một PR mới hoặc xoá skill |

Quy trình thay đổi: mọi thay đổi skill (SKILL.md, scripts, quyền) đi qua PR vào `main`, kèm dòng changelog và kết quả hai eval. Người khác review, owner không tự merge.

Đánh số phiên bản:
- **major**: đổi quyền (`allowed-tools`) hoặc cách sửa file
- **minor**: đổi description, quy trình, thêm tiêu chí
- **patch**: sửa lỗi script, không đổi hành vi đã ghi trong SKILL.md

## 1.1.0 · 2026-12-26

- **Description** (S04): nêu rõ skill làm gì, dùng khi nào (có đường dẫn file style, hoặc dán cảnh báo Sonar), và không dùng khi nào (lý thuyết CSS, viết CSS mới, đổi màu, layout, format, rule lint khác). Sửa lỗi YAML: description cũ bị tách thành 2 dòng, nên frontmatter không đọc được.
- **Quy trình** (S06): thêm mục "Các bước và điểm quyết định" gồm 6 bước, có vòng kiểm tra – sửa tối đa 3 vòng. Agent chỉ chạy `fix.js` một lần cho mỗi file.
- **`fix.js`**: in log từng vòng. Cách sửa không đổi.
- **Quản lý** (S07): thêm `metadata` (owner, version, deprecate_after), file CHANGELOG này, và thư mục `evals/`.
- **Eval**: `evals/run_script_eval.js` (chức năng, offline) và `evals/run_trigger_eval.js` (kích hoạt, 24 câu có nhãn, so với description 1.0.0). Kết quả ở `evals/RESULTS.md`:
  - Chức năng: 7/7 ca đạt.
  - Kích hoạt (sonnet, 24 câu): baseline 1.0.0 có precision 92%, recall 100% (gọi nhầm ở N07 "thêm media query"). Bản 1.1.0 đạt precision 100%, recall 100%.

## 1.0.0 · 2026-12-26

- Skill đầu tiên: tiêu chí C1–C7, quy trình scan / sửa, báo cáo theo mức HIGH / MEDIUM.
- `scripts/scan.js` (chỉ đọc) và `scripts/fix.js` (sửa theo luật cố định, tạo `.bak`, tối đa 3 vòng). `allowed-tools` chỉ gồm `Read` và đúng 3 lệnh (S05, xem README).

## Đánh giá

```bash
node .claude/skills/css-scss-style-scan/evals/run_script_eval.js     # offline, không tốn quota
node .claude/skills/css-scss-style-scan/evals/run_trigger_eval.js    # 48 phiên claude -p, tốn quota
```

Điều kiện để merge: eval chức năng đạt hết các ca. Eval kích hoạt đạt precision ≥ 90%, recall ≥ 90%, và không kém baseline ở chỉ số nào.
