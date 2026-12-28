# PE11: tool_choice với model từ chối forced tool choice

Chạy lúc 2026-12-28T17:11:01.739Z. Backend API thật, model `claude-sonnet-5-5`, effort low. Mọi tool gửi đi có `strict: true` (3/3).

| Thử | tool_choice | HTTP | request_id | Kết quả |
|---|---|---|---|---|
| forced any | `{"type":"any"}` | 400 | `req_011CiUVgss8oXNPVnDTzeyAJ` | invalid_request_error: tool_choice: type "tool" and "any" are not supported for this model. |
| forced tool get_rule | `{"type":"tool","name":"get_rule"}` | 400 | `req_011CiUVguaKxarKdtcxrK7yk` | invalid_request_error: tool_choice: type "tool" and "any" are not supported for this model. |
| auto + strict | `{"type":"auto"}` | 200 | `req_011CiUVgw1eRNEEfKURSmDfC` | stop_reason=tool_use; tool_use: get_rule({"rule_key":"java:S1481"}) |

Agent không bao giờ gửi forced tool choice: `assertToolChoice` chặn trước khi gửi → "tool_choice "any" bị claude-sonnet-5-5 từ chối (400). Dùng {type:"auto"} + strict: true và nói rõ trong prompt tool nào nên dùng.".

Agent dùng `tool_choice: auto` ở mọi lượt, `none` ở lượt cuối (xem outputs/model_calls.jsonl, cột tool_choice và strict_tools). Body request mẫu: outputs/API_REQUEST.json.
