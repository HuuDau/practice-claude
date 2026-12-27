# Changelog · css-scss-style-scan

| | |
|---|---|
| Người phụ trách | daunh |
| Phiên bản hiện tại | 1.2.0 |
| Ngừng dùng sau | 2027-02-28. Trước ngày này owner chạy lại eval (mục "Đánh giá" bên dưới), rồi gia hạn bằng một PR mới hoặc xoá skill |

Quy trình thay đổi: mọi thay đổi skill (SKILL.md, scripts, quyền) đi qua PR vào `main`, kèm dòng changelog và kết quả hai eval. Người khác review, owner không tự merge.

Đánh số phiên bản:
- **major**: đổi quyền (`allowed-tools`) hoặc cách sửa file
- **minor**: đổi description, quy trình, thêm tiêu chí
- **patch**: sửa lỗi script, không đổi hành vi đã ghi trong SKILL.md

## 1.2.0 · 2026-12-27

- **Nạp 3 tầng** (S02): bảng tiêu chí C1–C7 chi tiết và cách tính specificity chuyển sang `references/criteria.md` (tầng 3). SKILL.md chỉ giữ bảng tóm tắt, dài 134 dòng (khuyến nghị dưới 500). Output của `scan.js` có C3/C4/C5 thì bắt buộc đọc `references/criteria.md` để kiểm nhãn.
- **Quy trình:** bước 2 ghi rõ không chạy được `scan.js` thì dừng và báo, không tự tính specificity. Mục "Không làm" thêm luật: chế độ Scan không ghi file bằng bất kỳ công cụ nào.
- **Quyền:** không đổi so với 1.1.0. Đã thử thêm quyền `PowerShell(...)` cho 3 lệnh rồi bỏ, vì trace cho thấy agent chạy script bằng Bash bình thường.
- **Eval:** thêm `evals/run_loading_trace.js` (2 phiên `claude -p`, ghi trace 3 tầng) và fixture `wrapper.css` (có lỗi C3).
  - Trace lần 1 (`LOADING_TRACE_lan1.md`) thất bại do lỗi của môi trường thử: ở chế độ `-p`, lời gọi `Skill` bị từ chối quyền nên thân SKILL.md không được nạp, và agent tự nhẩm rồi tìm cách ghi file. Script trace giờ cho phép trước `Skill(css-scss-style-scan)` và ghi lại mọi lần bị từ chối quyền.
  - Trace trên bản cuối (`LOADING_TRACE.md`): đạt 6/6. Câu không liên quan chỉ dùng tầng 1. Câu scan gọi skill (tầng 2, không bị từ chối quyền), chạy `scan.js` bằng Bash, đọc `references/criteria.md` khi có C3, không đọc code script.
  - Eval chức năng: 7/7.
  - Eval kích hoạt (sonnet, 24 câu, chỉ chạy bản mới vì description không đổi): precision 100%, recall 100% (`evals/RESULTS.md`). Kết quả so với baseline của 1.1.0 giữ ở `evals/RESULTS_v1.1.0.md`.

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
