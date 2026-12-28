# Agent tra cứu rule SonarQube

Chạy lúc 2026-12-28T17:11:16.113Z. Prompt sonar_rules_agent@1.0.0, backend api, model claude-sonnet-5-5, effort mặc định. Route qa, tool: search_rules, get_rule, count_rules.

## D1. Sonar hiện có bao nhiêu rule cho từng ngôn ngữ html, js, jsx, ts, tsx, java, css, scss?

Minh hoạ: count_rules, gộp ngôn ngữ. Kết quả: có câu trả lời sau 2 lượt.

| Message | Role | Khối |
|---|---|---|
| 0 | user | text: Sonar hiện có bao nhiêu rule cho từng ngôn ngữ html, js, jsx, ts, tsx, java, css, scss? |
| 1 | assistant | **tool_use** id=`toolu_01KACW1D9nNJCRL8qtM656Kq` count_rules({"languages":["html","js","jsx","ts","tsx","java","css","scss"],"group_by":"language"}) |
| 2 | user | **tool_result** tool_use_id=`toolu_01KACW1D9nNJCRL8qtM656Kq` is_error=false: {"total":2188,"group_by":"language","filters":{"type":null,"severity":null},"note":"Sonar gộp: html→web, jsx→js, tsx→ts, scss→css.","counts":[{"value":"java","i… |
| 3 | assistant | text: Số rule Sonar hiện có, theo kết quả từ `count_rules`:  \| Ngôn ngữ bạn hỏi \| Nhóm trong Sonar \| Số rule \| \|---\|---\|---\| \| java \| java \| 840 \| \| ts, tsx \| ts \| 60… |

Kiểm tra ghép cặp tool_use ↔ tool_result: đúng (mỗi id có đúng một tool_result ở message ngay sau, các kết quả song song nằm chung một message).

**Câu trả lời:**

> Số rule Sonar hiện có, theo kết quả từ `count_rules`:
> 
> | Ngôn ngữ bạn hỏi | Nhóm trong Sonar | Số rule |
> |---|---|---|
> | java | java | 840 |
> | ts, tsx | ts | 609 |
> | js, jsx | js | 590 |
> | html | web | 96 |
> | css, scss | css | 53 |
> 
> Tổng cộng là 2188 rule.
> 
> Sonar gộp jsx vào js, tsx vào ts và scss vào css. Vì vậy jsx dùng chung 590 rule với js, tsx dùng chung 609 rule với ts, và scss dùng chung 53 rule với css. Sonar không tách số riêng cho jsx, tsx hay scss. Đừng cộng các cặp này với nhau, vì sẽ bị tính hai lần.

## D2. So sánh hai rule javascript:S1481 và typescript:S1481.

Minh hoạ: 2 tool_use song song, 2 tool_result cùng một message. Kết quả: có câu trả lời sau 3 lượt.

| Message | Role | Khối |
|---|---|---|
| 0 | user | text: So sánh hai rule javascript:S1481 và typescript:S1481. |
| 1 | assistant | **tool_use** id=`toolu_013PnJdgQ4hqzqFLeUUMRYzh` get_rule({"rule_key":"javascript:S1481"})<br>**tool_use** id=`toolu_01Sgo4xbzQhk1CWAQnBuormE` get_rule({"rule_key":"typescript:S1481"}) |
| 2 | user | **tool_result** tool_use_id=`toolu_013PnJdgQ4hqzqFLeUUMRYzh` is_error=false: {"key":"javascript:S1481","name":"Unused local variables and functions should be removed","language":"JavaScript","type":"CODE_SMELL","severity":"MINOR","impact…<br>**tool_result** tool_use_id=`toolu_01Sgo4xbzQhk1CWAQnBuormE` is_error=true: Không có rule "typescript:S1481" trên sonarcloud.io. Kiểm tra tiền tố repo (JS là "javascript:", TS là "typescript:", HTML là "Web:", SCSS dùng "css:"), hoặc gọ… |
| 3 | assistant | thinking<br>**tool_use** id=`toolu_013e7yTwHKv8dZC4qoMQBUon` search_rules({"languages":["ts"],"query":"unused local variables"}) |
| 4 | user | **tool_result** tool_use_id=`toolu_013e7yTwHKv8dZC4qoMQBUon` is_error=false: {"total":2,"page":1,"page_size":10,"has_more":false,"next_page":null,"items":[{"key":"typescript:S1128","name":"Unnecessary imports should be removed","language… |
| 5 | assistant | text: Chưa so sánh được hai rule, vì `typescript:S1481` không tồn tại trên sonarcloud.io.  **`javascript:S1481`** (Sonar gộp jsx vào js, nên rule này áp dụng cho cả J… |

Kiểm tra ghép cặp tool_use ↔ tool_result: đúng (mỗi id có đúng một tool_result ở message ngay sau, các kết quả song song nằm chung một message).

**Câu trả lời:**

> Chưa so sánh được hai rule, vì `typescript:S1481` không tồn tại trên sonarcloud.io.
> 
> **`javascript:S1481`** (Sonar gộp jsx vào js, nên rule này áp dụng cho cả JSX):
> - Tên: "Unused local variables and functions should be removed".
> - Loại: CODE_SMELL.
> - Mức độ: MINOR.
> - Impact: MAINTAINABILITY:LOW.
> - Tag: `editable-source`, `unused`.
> - Clean code attribute: CLEAR.
> - Không có tham số.
> 
> **`typescript:S1481`**: tool báo không có rule này. Tôi đã tìm thêm rule TS với từ khoá "unused local variables" (Sonar gộp tsx vào ts). Kết quả không có rule tương đương S1481, chỉ có hai rule gần chủ đề:
> - `typescript:S1128`: "Unnecessary imports should be removed" (CODE_SMELL, MINOR).
> - `typescript:S1854`: "Unused assignments should be removed" (CODE_SMELL, MAJOR).
> 
> Hai rule này khác nội dung với S1481, nên không phải bản tương ứng. Nếu cần chắc hơn, bạn có thể kiểm tra trực tiếp trên SonarQube: https://sonarcloud.io/organizations/sonarsource/rules?open=javascript%3AS1481&rule_key=javascript%3AS1481

## D3. Liệt kê 5 rule về selector áp dụng cho file scss.

Minh hoạ: search_rules phân trang, mã rule dễ đọc. Kết quả: có câu trả lời sau 2 lượt.

| Message | Role | Khối |
|---|---|---|
| 0 | user | text: Liệt kê 5 rule về selector áp dụng cho file scss. |
| 1 | assistant | **tool_use** id=`toolu_01UhX3dyJN5qZLBCvbMQb9xd` search_rules({"languages":["scss"],"query":"selector","page_size":5}) |
| 2 | user | **tool_result** tool_use_id=`toolu_01UhX3dyJN5qZLBCvbMQb9xd` is_error=false: {"total":15,"page":1,"page_size":5,"has_more":true,"next_page":2,"note":"Sonar gộp: scss→css.","items":[{"key":"css:S1874","name":"Deprecated CSS features shoul… |
| 3 | assistant | text: Đây là 5 rule khớp từ khoá "selector". Sonar gộp scss vào css nên mã rule đều có tiền tố `css:`. Tổng cộng có 15 rule khớp, đây mới là trang đầu.  \| Mã rule \| T… |

Kiểm tra ghép cặp tool_use ↔ tool_result: đúng (mỗi id có đúng một tool_result ở message ngay sau, các kết quả song song nằm chung một message).

**Câu trả lời:**

> Đây là 5 rule khớp từ khoá "selector". Sonar gộp scss vào css nên mã rule đều có tiền tố `css:`. Tổng cộng có 15 rule khớp, đây mới là trang đầu.
> 
> | Mã rule | Tên | Loại | Mức độ |
> |---|---|---|---|
> | css:S1874 | Deprecated CSS features should not be used | Code smell | Minor |
> | css:S4659 | Pseudo-class selectors should be valid | Bug | Major |
> | css:S4660 | Pseudo-element selectors should be valid | Bug | Major |
> | css:S4664 | Selectors of lower specificity should come before overriding selectors of higher specificity | Code smell | Critical |
> | css:S4666 | Selectors should not be duplicated | Code smell | Major |
> 
> Lưu ý: css:S1874 xuất hiện trong kết quả dù tên không có chữ "selector". Tôi chưa kiểm tra vì sao nó khớp.
> 
> Bạn muốn xem tiếp 10 rule còn lại thì nói tôi biết.

## D4. Rule js:S1481 là gì?

Minh hoạ: mã sai tiền tố → is_error có hướng dẫn → model sửa. Kết quả: có câu trả lời sau 2 lượt.

| Message | Role | Khối |
|---|---|---|
| 0 | user | text: Rule js:S1481 là gì? |
| 1 | assistant | text: Mã rule này đã biết, nên tôi dùng get_rule. Repo của JS là `javascript`, nên key cần tra là `javascript:S1481`.<br>**tool_use** id=`toolu_01D3oH6A4NRHUosNyTaJ3uae` get_rule({"rule_key":"javascript:S1481"}) |
| 2 | user | **tool_result** tool_use_id=`toolu_01D3oH6A4NRHUosNyTaJ3uae` is_error=false: {"key":"javascript:S1481","name":"Unused local variables and functions should be removed","language":"JavaScript","type":"CODE_SMELL","severity":"MINOR","impact… |
| 3 | assistant | text: **javascript:S1481** (bạn gõ `js:S1481`, nhưng tiền tố repo đúng của Sonar là `javascript`) là rule sau:  - **Tên:** Unused local variables and functions should… |

Kiểm tra ghép cặp tool_use ↔ tool_result: đúng (mỗi id có đúng một tool_result ở message ngay sau, các kết quả song song nằm chung một message).

**Câu trả lời:**

> **javascript:S1481** (bạn gõ `js:S1481`, nhưng tiền tố repo đúng của Sonar là `javascript`) là rule sau:
> 
> - **Tên:** Unused local variables and functions should be removed (nên xoá biến cục bộ và hàm không dùng).
> - **Ngôn ngữ:** JavaScript. Sonar gộp JSX vào JS, nên rule này áp dụng cả cho file `.jsx`.
> - **Loại:** Code smell.
> - **Mức độ:** Minor.
> - **Impact:** Maintainability ở mức Low.
> - **Clean Code attribute:** Clear.
> - **Tag:** `unused`, `editable-source`.
> - **Trạng thái:** Ready.
> - **Tham số:** Không có.
> 
> API công khai không trả mô tả đầy đủ của rule. Bạn có thể xem phần đó ở link: https://sonarcloud.io/organizations/sonarsource/rules?open=javascript%3AS1481&rule_key=javascript%3AS1481
