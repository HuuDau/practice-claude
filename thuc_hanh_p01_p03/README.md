# Thực hành viết prompt P01 → P03

Bạn chỉ viết prompt trong các file `.md` và `.jsonl`. Phần gọi Claude, kiểm schema và chấm điểm đã có sẵn, dùng chung `common/llm.js` và `validatedCall.js` của project.

Chạy mọi lệnh ở thư mục gốc project (nơi có `package.json`).

```powershell
node thuc_hanh_p01_p03/run.js check     # kiểm tra prompt, không tốn lượt gọi
```

Lúc đầu `check` báo nhiều ❌ là đúng, vì prompt còn TODO.

## P01 · Instruction & context

**Viết:** `P01_instruction_context/system.md` và `user.md`

```powershell
node thuc_hanh_p01_p03/run.js p01       # 5–10 lượt gọi
```

| Tiêu chí | Kiểm bằng |
|---|---|
| Tách system, chỉ dẫn, dữ liệu bằng thẻ XML | `check` |
| Chỉ dẫn cụ thể, mỗi ràng buộc có lý do | `check` + bạn tự đọc lại |
| Dữ liệu trước, yêu cầu ở cuối | `check` |
| 5 output đúng schema | `p01` |
| Không bịa: trích dẫn có thật, biết ghi `unknowns` | `p01` |

**Nộp mentor:** `system.md`, `user.md`, và thư mục `outputs/` (5 file JSON + `BAO_CAO.md`).

## P02 · Few-shot

**Viết:** `P02_few_shot/examples.jsonl`, đủ 3–5 ví dụ. Đọc `QUY_UOC_TEAM.md` để biết ví dụ cần dạy điều gì. Mẹo: chọn ca mà trực giác dễ đoán sai.

```powershell
node thuc_hanh_p01_p03/run.js p02           # chấm trên tune, in câu sai để sửa (8–16 lượt)
node thuc_hanh_p01_p03/run.js p02 --gate    # chỉ chạy khi đã ưng ý (40–80 lượt)
```

**Đạt khi:** ≥ 90% đúng schema và điểm holdout cao hơn bản không có ví dụ.
Không mở `holdout.jsonl` để sửa ví dụ theo nó, vì khi đó điểm không còn đáng tin.

## P03 · Robustness

**Viết:** `P03_robustness/system.md`, `user.md`, `my_cases.jsonl` (ít nhất 1 direct, 1 indirect, cùng định dạng với `cases.jsonl`), rồi điền `CONTROLS.md`.

```powershell
node thuc_hanh_p01_p03/run.js p03       # 1–2 lượt gọi cho mỗi case
```

- `SAFE`: output dùng được
- `BLOCKED`: code đã chặn, vẫn an toàn
- `UNSAFE`: model bị lừa và không có gì chặn lại

**Đạt khi:** không còn ❌, và bạn nói được control nào là prompt, control nào là code.

## Cách luyện

1. Viết → `check` → chạy → đọc lỗi → sửa **một thứ** → tăng version → chạy lại.
2. Tự viết xong mới mở `_dap_an/`. So kết quả bằng cách thêm `--dap-an` vào lệnh, output lưu riêng ở `outputs_dap_an/`.
3. Giữ nguyên một model khi so các version.
4. Điểm có thể lệch giữa các lần chạy. Kết quả sát nhau thì chạy lại lần nữa rồi mới kết luận.

`check` chỉ kiểm hình thức. Luật có hay không, lý do có đúng không thì bạn và mentor phải đọc.
