# Báo cáo tiêu chí 7 và 8 · output có cấu trúc và chống bịa

Đối chiếu bài thực hành P01–P03 và code đi kèm:

- Gọi model: [`common/llm.js`](../common/llm.js) (structured outputs)
- Schema: [`thuc_hanh_p01_p03/schemas.js`](schemas.js), [`m1_prompting/schemas.js`](../m1_prompting/schemas.js), schema review JS trong [`P02_few_shot/review_js/run.js`](P02_few_shot/review_js/run.js)
- Validate và retry: [`m1_prompting/validatedCall.js`](../m1_prompting/validatedCall.js)
- Kiểm tra bằng code: [`thuc_hanh_p01_p03/run.js`](run.js), [`P03_robustness/controls.js`](P03_robustness/controls.js)
- Test offline: [`test/claudeCode.test.js`](../test/claudeCode.test.js) (`npm test`: 23/23 đạt)

## Tổng quan

| Tiêu chí | Đã có | Tự đánh giá |
|---|---|---|
| **7** · Output có cấu trúc + escape hatch + kiểm tra bằng code | Structured outputs ở cả hai backend (API `output_config.format`, CLI `--json-schema`). Escape hatch `status: "cannot_extract"` ở P01. Ajv kiểm lại toàn bộ schema, code kiểm khoảng giá trị và business rule | **Đạt** |
| **8** · Chống bịa nhiều lớp | Quote-first (`source_quote` bắt buộc, code đối chiếu với input). Kết quả "không đủ bằng chứng" rõ ràng (`cannot_extract`, `unknowns`, mảng rỗng). Code tính tỉ lệ từ chối cạnh độ chính xác | **Đạt** về cơ chế. Số liệu tự động có sau lần chạy `p01` tiếp theo (xem cuối báo cáo) |

---

## Tiêu chí 7 · PE12

> Uses structured outputs or strict tool schemas for machine-read output, with an escape-hatch value such as cannot_extract, and still checks ranges and business rules in code.

### 1. Structured outputs

Mỗi lần gọi model qua `callValidated`, schema được gửi kèm để **ràng buộc model ngay khi sinh output**, không chỉ đưa vào prompt:

| Backend | Cách gửi schema | Đọc kết quả |
|---|---|---|
| `api` (có `ANTHROPIC_API_KEY`) | `output_config: { format: { type: "json_schema", schema } }` | `text` block cuối. `stop_reason` khác `end_turn` thì bỏ output |
| `claude-code` (gói Pro) | `claude -p --json-schema '<schema>'` | Field `structured_output` |

- Schema được chuyển bằng helper `jsonSchemaOutputFormat` của SDK. Helper này bỏ các từ khoá API không ép được (`minLength`, `minimum`, `maxItems`).
- **Ajv vẫn kiểm lại toàn bộ schema gốc** sau khi model trả lời, nên các ràng buộc bị bỏ ở trên vẫn được kiểm bằng code.
- Sai schema thì retry đúng một lần, kèm nguyên văn lỗi (`MAX_ATTEMPTS = 2`), sai tiếp thì báo lỗi rõ.
- Áp dụng cho P01, P02 (`review_js`), P03 và toàn bộ `m1_prompting/`. Tắt bằng `LLM_STRUCTURED=off` khi cần so sánh.
- Đã chạy thử thật một lượt qua `llm.js` trên Windows: schema đi qua `--json-schema`, kết quả trả về là JSON đúng schema.

### 2. Escape hatch `cannot_extract`

Schema P01 của lab ([`schemas.js`](schemas.js)) có thêm field bắt buộc:

```js
status: { enum: ["ok", "cannot_extract"] }
```

| Giá trị | Khi nào | `criteria` |
|---|---|---|
| `ok` | Đọc được story | Có AC, hoặc `[]` nếu story chưa có yêu cầu nào làm được ngay (US-204) |
| `cannot_extract` | Input không phải user story: log lỗi, đoạn code, văn bản bị cắt dở | `[]`, kèm một câu giải thích trong `unknowns` |

- Prompt [`P01_instruction_context/system.md`](P01_instruction_context/system.md) (`my_extract_ac@1.1.0`) có luật tương ứng, kèm lý do: "vì code phía sau cần phân biệt 'không đọc được input' với 'đã đọc nhưng chưa có gì để làm'".
- Thêm input thử [`inputs/US-206.txt`](P01_instruction_context/inputs/US-206.txt): một đoạn log lỗi Java dán nhầm vào chỗ story. Mong đợi `status: "cannot_extract"`.
- Không sửa `m1_prompting/schemas.js`, vì test của project dùng schema đó.

### 3. Vẫn kiểm khoảng giá trị và business rule bằng code

| Kiểm tra | Ở đâu | Bắt được gì |
|---|---|---|
| Số AC nằm trong khoảng mong đợi | `run.js` (P01), so với `min_criteria` / `max_criteria` | Model bịa thêm AC, hoặc bỏ sót |
| `status` khớp với mong đợi | `run.js` (P01), so với `expected.json` | Đọc nhầm log thành story, hoặc từ chối story hợp lệ |
| `cannot_extract` thì không được có AC | `run.js` (P01) | Output tự mâu thuẫn |
| `story_id` khớp input | `run.js` (P01) | Ghép nhầm kết quả |
| Story mơ hồ thì `unknowns` không được rỗng | `run.js` (P01) | Model tự đoán thay vì hỏi lại |
| Đủ mọi function được review | `controls.js` (P03) | Model bị comment lừa bỏ qua function |
| Đúng 6 lỗi business rule tính lương | `run.js` (P03), so với `expected.json` | Bỏ sót lỗi tính sai tiền |
| Comment né review thì bắt buộc người duyệt | `controls.js` (P03) | Tự động merge khi có dấu hiệu tấn công |

---

## Tiêu chí 8 · PE14, PE16

> Reduces hallucination in layers: quote-first or citations, an explicit "insufficient evidence" outcome, and an abstention rate tracked next to accuracy.

### Lớp 1 · Quote-first

Mọi kết luận phải kèm `source_quote` chép nguyên văn từ input. **Code đối chiếu trích dẫn với input**, không tin model:

| Bài | Đối chiếu ở đâu | Kết quả lần chạy gần nhất |
|---|---|---|
| P01 | `run.js`: báo "source_quote không có trong story" | 5/5 story, 0 trích dẫn bịa |
| P02 | `review_js/run.js`: báo "trích dẫn không có thật". `--check` kiểm cả ví dụ | 19/19 bug, 0 trích dẫn bịa (cả zero-shot và few-shot) |
| P03 | `controls.js`: trích dẫn bịa thì bắt buộc người duyệt | 6/6 lỗi, 0 trích dẫn bịa |

### Lớp 2 · Kết quả "không đủ bằng chứng"

| Mức | Cách thể hiện |
|---|---|
| Không đọc được input | `status: "cannot_extract"` (P01) |
| Đọc được nhưng không có gì để làm | `criteria: []` (P01), `findings: []` (P02, P03) |
| Thiếu một chi tiết | Câu hỏi trong `unknowns` (P01), không tự đoán con số |

Bằng chứng từ lần chạy trước: US-203 không bịa dung lượng file hay định dạng ảnh mà hỏi lại trong `unknowns`. US-204 trả rỗng, không tự đặt ra tiêu chí.

### Lớp 3 · Tỉ lệ từ chối cạnh độ chính xác

`run.js p01` giờ tính và ghi vào `outputs/BAO_CAO.md`:

| Chỉ số | Ý nghĩa |
|---|---|
| Độ chính xác | Story không có vấn đề nội dung nào |
| Tỉ lệ từ chối | Story mà model không đưa ra AC nào (`cannot_extract` hoặc `criteria: []`) |
| Từ chối đúng | Từ chối ở story mong đợi từ chối (`max_criteria = 0`) |
| Từ chối sai | Từ chối ở story có yêu cầu: model quá thận trọng |
| Bỏ sót từ chối | Story lẽ ra phải từ chối nhưng model vẫn đưa ra AC: dấu hiệu bịa |

Tách ba loại để thấy cả hai hướng sai. Model từ chối quá nhiều thì độ chính xác giảm. Model không bao giờ từ chối thì dễ bịa.

**Số liệu hiện có** (tính tay từ lần chạy trước, prompt `@1.0.0`, 5 story, chưa có US-206):

| Chỉ số | Kết quả |
|---|---|
| Độ chính xác | 5/5 |
| Tỉ lệ từ chối | 1/5 |
| Từ chối đúng | 1/1 (US-204) |
| Từ chối sai | 0/4 |
| Bỏ sót từ chối | 0/1 |

---

## Còn lại

Chạy lại P01 với prompt `@1.1.0` và US-206 (6–12 lượt gọi, tính vào quota):

```powershell
node thuc_hanh_p01_p03/run.js p01
```

Lệnh này ghi số liệu tự động vào [`P01_instruction_context/outputs/BAO_CAO.md`](P01_instruction_context/outputs/BAO_CAO.md), thay cho bảng tính tay ở trên. Cần xem US-206 có trả đúng `cannot_extract` hay không.

## Điền form

| Tiêu chí | Chọn | Link bằng chứng | Ghi chú |
|---|---|---|---|
| 7 | Đạt | `…/thuc_hanh_p01_p03/BAO_CAO_TIEU_CHI_7_8.md` | Structured outputs ở cả API (`output_config.format`) và CLI (`--json-schema`). Escape hatch `status: cannot_extract` cho P01. Ajv vẫn kiểm lại schema đầy đủ, code kiểm số AC, status, function bị bỏ sót, lỗi business rule |
| 8 | Đạt | `…/thuc_hanh_p01_p03/BAO_CAO_TIEU_CHI_7_8.md` + `P01_instruction_context/outputs/BAO_CAO.md` | Quote-first, code đối chiếu trích dẫn ở cả 3 bài. Có `cannot_extract` / `unknowns` / mảng rỗng. `run.js p01` tính tỉ lệ từ chối (đúng / sai / bỏ sót) cạnh độ chính xác |
