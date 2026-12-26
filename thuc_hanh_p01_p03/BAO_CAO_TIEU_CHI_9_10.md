# Báo cáo tiêu chí 9 và 10 · độ sâu suy luận và quản lý prompt template

Đối chiếu bài thực hành P01–P03 và code đi kèm:

- Gọi model, effort, chi phí: [`common/llm.js`](../common/llm.js)
- Render, escape, log từng lời gọi, effort theo route: [`thuc_hanh_p01_p03/lib.js`](lib.js)
- Chạy bài và sweep: [`thuc_hanh_p01_p03/run.js`](run.js), [`P02_few_shot/review_js/run.js`](P02_few_shot/review_js/run.js)
- Cấu hình effort theo route: [`thuc_hanh_p01_p03/effort.json`](effort.json)
- Test offline: [`test/claudeCode.test.js`](../test/claudeCode.test.js) (27/27 pass)

## Tổng quan

| Tiêu chí | Đã có | Còn thiếu | Tự đánh giá |
|---|---|---|---|
| **9** · Chọn độ sâu suy luận theo route bằng effort sweep; chỉ dùng trace suy luận khi cần kiểm tra | Effort truyền được cho cả 2 backend, cấu hình riêng cho từng route, có lệnh `sweep` so điểm, thời gian và chi phí. P03 (route rủi ro cao) có trace `rule` + `reasoning` | **Chưa chạy sweep**, nên `effort.json` vẫn để mặc định cho mọi route | **Một phần** (đạt sau khi chạy sweep và ghi mức đã chọn) |
| **10** · Prompt là template file có version, render chặt, escape biến của user, ghi id + version + hash mỗi lần gọi | Template `.md` có version, render thiếu biến thì báo lỗi, escape thẻ bọc dữ liệu ở mọi bài, mỗi lời gọi ghi một dòng vào `calls.jsonl` | Log sẽ có dữ liệu thật sau lần chạy model kế tiếp | **Đạt** |

---

## Tiêu chí 9 · PE07, PE08

> Picks reasoning depth per route with an effort sweep on the evaluation set, and uses tagged reasoning (`<thinking>` / `<answer>`) only where an auditable trace is needed.

### Đã làm

| Yêu cầu | Cách làm | Ở đâu |
|---|---|---|
| Truyền effort cho model | `complete(..., { effort })`. Backend CLI thêm `--effort <mức>`, backend API gửi `output_config.effort`. Mức không hợp lệ thì báo lỗi ngay, không gọi model | `llm.js#complete`, `claudeArgs` |
| Effort theo route | Thứ tự ưu tiên: `--effort` trên dòng lệnh, rồi `effort.json` theo bài (`p01`, `p02`, `p03`, `review_js`), rồi biến `CLAUDE_EFFORT`, cuối cùng là mặc định của model | `lib.js#routeEffort`, `effort.json` |
| Effort sweep trên tập chấm | `node thuc_hanh_p01_p03/run.js sweep p01 [--levels low,medium,high]` (hoặc `p03`). Giữ nguyên prompt, model và input, chỉ đổi effort. Kết quả mỗi mức nằm ở `outputs_sweep/<mức>/`, bảng so sánh ở `outputs_sweep/SWEEP_<bài>.md` | `run.js#sweep` |
| Đo chi phí từng mức | Mỗi lời gọi ghi `ms`, `cost_usd` (CLI trả `total_cost_usd`), `usage`. Bảng sweep cộng lại theo mức | `llm.js` (`meta`), `lib.js#callStats` |
| Quy tắc chọn | Gợi ý **mức thấp nhất đạt điểm cao nhất**. Script không tự sửa `effort.json`: người chạy đọc bảng rồi quyết định | `SWEEP_<bài>.md` |
| Trace chỉ ở route cần | P03 (tính lương, sai là trả sai tiền): mỗi finding phải có `rule` (số business rule bị vi phạm, 0 = lỗi crash) và `reasoning` (rule yêu cầu gì, code đang làm gì). Schema bắt buộc 2 field này, `BAO_CAO.md` của P03 có thêm cột Rule và Căn cứ. P01 và P02 không thêm, vì `source_quote` đã đủ để kiểm tra | `schemas.js#PAYROLL_REVIEW`, `P03_robustness/system.md` (`review_payroll@1.1.0`) |

Không dùng thẻ `<thinking>` / `<answer>` tự do: output là JSON cho code đọc, nên trace được đặt thành field trong schema. Như vậy trace vẫn kiểm tra được bằng code. Model vẫn suy luận bên trong (thinking luôn bật trên model hiện tại), effort điều khiển mức suy luận đó.

### Kết quả sweep P01 (đã chạy 2026-12-26)

Prompt `my_extract_ac@1.1.0` (hash 291ef4b9), model sonnet, backend claude-code. Chi tiết ở [`P01_instruction_context/outputs_sweep/SWEEP_p01.md`](P01_instruction_context/outputs_sweep/SWEEP_p01.md).

| Effort | Độ chính xác | Từ chối đúng | Từ chối sai | Sai schema | Thời gian | Chi phí |
|---|---|---|---|---|---|---|
| low | 6/6 (100%) | 2/2 | 0/4 | 0 | 31 s | $0.0702 |
| medium | 6/6 (100%) | 2/2 | 0/4 | 0 | 33 s | $0.0544 |
| high | 5/6 (83%) | 2/2 | 0/4 | 0 | 43 s | $0.0740 |

Nhận xét:
- Effort cao hơn không giúp gì cho P01. Ở `high`, US-202 có 6 AC, vượt khoảng mong đợi 3–5: model tách AC quá chi tiết.
- `low` và `medium` cùng đạt 100%. `low` nhanh hơn một chút, `medium` rẻ hơn một chút. Chênh lệch này nhỏ, một lần chạy chưa đủ để phân biệt.
- Script gợi ý `low`, là mức thấp nhất đạt điểm cao nhất.

### Còn lại

| Bài | Lệnh | Số lượt gọi ước tính |
|---|---|---|
| P03 | `node thuc_hanh_p01_p03/run.js sweep p03` | 3–4 lượt × 3 mức = 9–24 lượt |

Sau khi chạy: đọc `SWEEP_p01.md` / `SWEEP_p03.md`, ghi mức đã chọn vào `effort.json`, đính kèm 2 file đó làm bằng chứng. Một lần chạy mỗi mức chỉ là ước lượng: nếu hai mức chỉ chênh 1 ca, chạy lại mức được chọn trước khi chốt.

Giả thuyết trước khi đo: P01 `low` hoặc `medium` là đủ. P03 cần `medium` hoặc `high`.

### Thay đổi đi kèm ở backend API

- **Bỏ `temperature: 0`.** Model mặc định `claude-sonnet-5-5` trả lỗi 400 khi `temperature` khác mặc định, và từ API version `2026-10-21` mọi model đều từ chối tham số này. Độ ổn định giờ dựa vào: model cố định, effort cố định, schema, và chạy lại eval để đo.
- **`MAX_TOKENS` mặc định tăng từ 1024 lên 16000.** Thinking trên model hiện tại tính vào `max_tokens`. Giới hạn 1024 làm JSON bị cắt giữa chừng, nhất là ở effort cao. Trường hợp này `llm.js` trả về rỗng để `callValidated` báo lỗi rồi retry, không dùng output dở.

---

## Tiêu chí 10 · PE18

> Keeps prompts as versioned template files with strict rendering (a missing variable raises), escaped user variables, and the template id, version and hash logged on every call.

| Yêu cầu | Hiện trạng | Bằng chứng |
|---|---|---|
| **Template file có version** | ✅ Mỗi bài có `system.md` + `user.md`, dòng đầu là `<!-- version: tên@x.y.z -->`. `check` báo lỗi nếu thiếu version | `my_extract_ac@1.1.0`, `review_js@1.1.0`, `review_payroll@1.1.0` |
| **Render chặt** | ✅ `lib.js#render` báo lỗi khi template dùng `{{BIEN}}` không được truyền vào. Render một lượt, nên `{{…}}` nằm trong dữ liệu không bị điền tiếp | `render()` trong `lib.js` |
| **Escape biến của user** | ✅ `lib.js#escapeTag(text, tag)` đổi `<tag>` / `</tag>` nằm trong dữ liệu thành `[tag]` / `[/tag]`, nên dữ liệu không đóng thẻ sớm để chèn chỉ thị ra ngoài được. Áp dụng: P01 `story`, P02 `report`, `review_js` `code`. P03 giữ `fence()` cho `code`. Kiểm `source_quote` trên chính bản đã escape | Test `escapeTag stops data from closing its wrapper tag` |
| **Template id + version + hash** | ✅ P01–P03 dùng hash của `loadPrompt`. `review_js` giờ cũng tính hash (sha256 của system + user, 8 ký tự) và ghi vào `BAO_CAO.md`, `so_sanh.json` | `lib.js#promptHash` |
| **Ghi trên mỗi lời gọi** | ✅ `lib.js#loggedModel` bọc hàm gọi model. **Mỗi** lời gọi, kể cả retry, ghi một dòng vào `outputs/calls.jsonl` | Test `loggedModel writes one JSONL line per call, retries included` |

Một dòng trong `calls.jsonl` (lấy từ lần chạy thử bằng claude giả, không tốn quota):

```json
{"time":"2026-12-26T09:30:51.875Z","run_id":"20261226T093051-21424","template":"p01","version":"my_extract_ac@1.1.0","hash":"291ef4b9","input":"US-201","attempt":1,"model":"sonnet","backend":"claude-code","structured":true,"status":"invalid","effort":"low","ms":125,"cost_usd":0.0012,"usage":null,"stop_reason":null}
```

`status` dùng cùng phép kiểm với `callValidated`, nên log cho thấy lần nào sai schema rồi phải retry. `run_id` dùng để lọc theo từng lần chạy. `BAO_CAO.md` của mỗi bài in tổng số lời gọi, số lần sai schema, thời gian và chi phí của lần chạy đó.

---

## Điền form

| Tiêu chí | Chọn | Link bằng chứng | Ghi chú |
|---|---|---|---|
| 9 | Một phần (Đạt sau khi chạy sweep) | `…/thuc_hanh_p01_p03/BAO_CAO_TIEU_CHI_9_10.md`, `…/outputs_sweep/SWEEP_p01.md`, `SWEEP_p03.md` | Effort theo route có trong code và cấu hình, lệnh `sweep` so điểm, thời gian, chi phí rồi gợi ý mức thấp nhất giữ được điểm. Trace `rule` + `reasoning` chỉ ở P03, route rủi ro cao |
| 10 | Đạt | `…/thuc_hanh_p01_p03/BAO_CAO_TIEU_CHI_9_10.md`, `…/outputs/calls.jsonl` | Template `.md` có version, render thiếu biến thì báo lỗi, escape thẻ bọc dữ liệu ở mọi bài, mỗi lời gọi ghi template, version, hash, input, lần gọi, effort, chi phí |
