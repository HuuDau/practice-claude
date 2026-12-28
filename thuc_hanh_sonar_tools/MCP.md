# MCP server `sonar-rules`: cấu hình và giải thích

## Host, client, server

| Vai trò | Trong bài này | Việc nó làm |
|---|---|---|
| **Host** | Claude Code (`claude -p --mcp-config ...`), hoặc `run.js mcp-demo` | Ứng dụng người dùng chạy: chứa model, quyết định cấp quyền (`--allowedTools`), tạo client cho từng server, đưa kết quả tool vào hội thoại |
| **Client** | Một kết nối 1–1 do host tạo (`Client` của `@modelcontextprotocol/sdk`) | Bắt tay `initialize`, hỏi server có gì (`tools/list`, `resources/list`, `prompts/list`), gửi `tools/call` |
| **Server** | `mcp_server.js` | Khai báo capability, liệt kê và chạy tool, đọc resource, trả prompt. Server không biết model là gì |

Một host có thể có nhiều client, mỗi client nối với đúng một server.

## Transport

| Transport | Khi nào dùng | Trong bài |
|---|---|---|
| **stdio** | Server chạy như tiến trình con trên máy người dùng. Thông điệp JSON-RPC đi qua stdin/stdout, nên server **không được in gì khác ra stdout** (log ghi ra stderr) | Đang dùng: `mcp.json`, `run.js mcp-demo` |
| **Streamable HTTP** | Server chạy từ xa, nhiều người dùng chung. Cần xác thực (OAuth hoặc token), TLS, kiểm soát origin | Không dùng. Muốn chuyển thì giữ nguyên `createSonarMcpServer`, chỉ đổi transport |
| In-memory | Test: client và server cùng tiến trình | `test/sonar_tools.test.js` |

## Primitive

| Primitive | Ai điều khiển | Trong server này |
|---|---|---|
| **Tools** | Model chọn gọi | `search_rules`, `get_rule`, `count_rules` (role reader); `save_rules_snapshot` (role sync) |
| **Resources** | Ứng dụng hoặc người dùng chọn đưa vào context | `sonar://languages` (bảng gộp ngôn ngữ), `sonar://snapshots/latest` |
| **Prompts** | Người dùng chọn (ví dụ slash command) | `answer_with_rules(question)` |

Schema tool lấy từ đúng `TOOLS` trong `tools.js`, và việc kiểm tra dùng chung `executeToolUse` (Ajv, route, is_error). Nhờ vậy agent tự viết và MCP không bị lệch nhau.

## Cấu hình

`thuc_hanh_sonar_tools/mcp.json`:

```json
{ "mcpServers": { "sonar-rules": { "type": "stdio", "command": "node",
  "args": ["thuc_hanh_sonar_tools/mcp_server.js"], "env": { "SONAR_MCP_ROLE": "reader" } } } }
```

Dùng với Claude Code:

```powershell
# một lần, chỉ server này, chỉ cho phép 3 tool đọc
claude -p --mcp-config thuc_hanh_sonar_tools/mcp.json --strict-mcp-config `
  --allowedTools "mcp__sonar-rules__search_rules,mcp__sonar-rules__get_rule,mcp__sonar-rules__count_rules" "Có bao nhiêu rule cho scss?"
# hoặc thêm vào project
claude mcp add sonar-rules --scope project --env SONAR_MCP_ROLE=reader -- node thuc_hanh_sonar_tools/mcp_server.js
```

Biến môi trường: `SONAR_MCP_ROLE` (reader | sync), `SONAR_URL` (mặc định https://sonarcloud.io), `SONAR_ORG` (mặc định sonarsource), `SONAR_TOKEN` (khi dùng SonarQube nội bộ), `SONAR_ALLOWED_HOSTS`.

## Bằng chứng

- `outputs/MCP_DEMO.md`: client nói chuyện với server qua stdio (initialize, list và call cả ba primitive, lỗi is_error, lời gọi bị từ chối). Không gọi model.
- `outputs/MCP_CLAUDE.md`: Claude Code làm host, gọi tool của server này (`run.js mcp-claude`).
