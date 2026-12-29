# Demo lời gọi trái phép bị từ chối (T03)

Chạy lúc 2026-12-29T17:09:08.358Z. Không gọi model. Cột "Gọi mạng" đếm số request thật tới SonarQube trong lúc thử: bị chặn thì phải là 0.

| # | Thử | Ai gọi | Kết quả | Gọi mạng |
|---|---|---|---|---|
| 1 | Tool ghi trong route chỉ đọc | agent route qa | is_error=true: Từ chối: tool "save_rules_snapshot" (quyền write) không được cấp cho route "qa". Route này chỉ có: search_rules, get_rule, count_rules. Hãy trả lời bằng các tool đó, hoặc báo người dùng rằng thao tác này cần chạy ở route có quyền. | 0 |
| 2 | Tool ask, không có người duyệt | job route sync | is_error=true: Từ chối: tool "save_rules_snapshot" (quyền write) cần người dùng duyệt trước khi chạy, và lần này không có ai để hỏi. Không thử lại; báo người dùng chạy lệnh có xác nhận (vd: run.js sync --yes). | 0 |
| 3 | Tool ask, người dùng trả lời N | job route sync | is_error=true: Từ chối: tool "save_rules_snapshot" (quyền write) cần người dùng duyệt trước khi chạy, và lần này người dùng không duyệt. Không thử lại; báo người dùng chạy lệnh có xác nhận (vd: run.js sync --yes). | 0 |
| 4 | Endpoint ghi lên SonarQube | connector | DeniedError: Từ chối: POST api/qualityprofiles/activate_rule không nằm trong allowlist của connector. Connector này chỉ ĐỌC rule (api/rules/search, api/rules/show); mọi thao tác ghi lên SonarQube (kích hoạt rule, sửa quality profile...) phải làm trên giao diện SonarQube bởi người có quyền. | 0 |
| 5 | Tham số không khai báo | connector | DeniedError: Từ chối: tham số activation không được khai báo cho GET api/rules/search. | 0 |
| 6 | Host ngoài allowlist (SSRF) | connector | DeniedError: Từ chối: host https://evil.example.com không nằm trong allowlist (sonarcloud.io). Thêm host vào SONAR_ALLOWED_HOSTS nếu đó là SonarQube của công ty. | 0 |
| 7 | HTTP thường thay vì HTTPS | connector | DeniedError: Từ chối: host http://sonarcloud.io không nằm trong allowlist (sonarcloud.io). Thêm host vào SONAR_ALLOWED_HOSTS nếu đó là SonarQube của công ty. | 0 |
| 8 | MCP role reader gọi tool ghi | MCP client (tools được liệt kê: search_rules, get_rule, count_rules) | isError=true: Từ chối: tool "save_rules_snapshot" (quyền write) không được cấp cho route "qa". Route này chỉ có: search_rules, get_rule, count_rules. Hãy trả lời bằng các tool đó, hoặc báo người dùng rằng thao tác này cần chạy ở route có quyền. | 0 |
| 9 | Đối chứng: lời gọi hợp lệ | agent route qa | is_error=false: {"total":1502,"group_by":"language","filters":{"type":null,"severity":null},"note":"Sonar gộp: tsx→ts, scss→css.","counts":[{"value":"java","inputs":["java"],"count":840},{"value":"ts","inputs":["tsx"],"count":609},{"value":"css","inputs":["scss"],"count":53}]} | 1 |

Mỗi lần từ chối có một dòng `decision: deny` trong outputs/audit.jsonl.
