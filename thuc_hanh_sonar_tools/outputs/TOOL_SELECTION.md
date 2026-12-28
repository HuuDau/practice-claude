# Độ chính xác chọn tool trên bộ có nhãn

Chạy lúc 2026-12-28T14:27:59.369Z. Prompt sonar_rules_agent@1.0.0, backend claude-code, model sonnet, effort mặc định. Bộ nhãn: eval/tool_selection.jsonl (20 câu). Chỉ chấm lượt đầu: tập tool model chọn phải đúng tập nhãn (và đúng số lời gọi nếu nhãn có expected_calls).

**Accuracy: 19/20 = 95%**

| Nhãn | Đúng |
|---|---|
| (không gọi) | 4/4 |
| count_rules | 5/5 |
| get_rule | 5/5 |
| search_rules | 5/6 |

## Ma trận nhầm lẫn (hàng = nhãn, cột = model chọn)

| | (không gọi) | count_rules | get_rule | search_rules |
|---|---|---|---|---|
| (không gọi) | 4 |  |  |  |
| count_rules |  | 5 |  |  |
| get_rule |  |  | 5 |  |
| search_rules | 1 |  |  | 5 |

## Từng câu

| ID | Câu hỏi | Nhãn | Model chọn | Input | Đúng |
|---|---|---|---|---|---|
| S01 | Hiện SonarQube có bao nhiêu rule cho Java? | count_rules | count_rules | [{"languages":["java"],"group_by":"language"}] | ✓ |
| S02 | So sánh số lượng rule giữa tsx và jsx. | count_rules | count_rules | [{"languages":["tsx","jsx"],"group_by":"language"}] | ✓ |
| S03 | Trong bộ rule cho scss, có bao nhiêu rule là BUG và bao nhiêu là CODE_SMELL? | count_rules | count_rules | [{"languages":["scss"],"group_by":"type"}] | ✓ |
| S04 | Bộ rule TypeScript có bao nhiêu rule mức BLOCKER? | count_rules | count_rules | [{"languages":["ts"],"group_by":"severity","severity":"BLOCKER"}] | ✓ |
| S05 | Tổng cộng html, js, jsx, ts, tsx, java, css, scss có bao nhiêu rule, chia theo mức độ? | count_rules | count_rules | [{"languages":["html","js","jsx","ts","tsx","java","css","scss"],"group_by":"severity"}] | ✓ |
| S06 | Liệt kê các rule về selector cho file scss. | search_rules | search_rules | [{"languages":["scss"],"query":"selector","page_size":25}] | ✓ |
| S07 | Có rule nào bắt biến khai báo mà không dùng trong JavaScript không? | search_rules | search_rules | [{"languages":["js"],"query":"unused"}] | ✓ |
| S08 | Cho tôi danh sách rule VULNERABILITY mức BLOCKER của Java. | search_rules | (không gọi) | [] | ✗ |
| S09 | Rule nào của HTML kiểm tra ảnh thiếu thuộc tính alt? | search_rules | search_rules | [{"languages":["html"],"query":"alt"}] | ✓ |
| S10 | Tìm các rule liên quan đến font trong CSS. | search_rules | search_rules | [{"languages":["css"],"query":"font","page_size":25}] | ✓ |
| S11 | Trong tsx có rule nào nói về React hooks? | search_rules | search_rules | [{"languages":["tsx"],"query":"hook"}] | ✓ |
| S12 | Rule css:S4664 nói gì, mức độ thế nào? | get_rule | get_rule | [{"rule_key":"css:S4664"}] | ✓ |
| S13 | Cho tôi chi tiết rule java:S1481. | get_rule | get_rule | [{"rule_key":"java:S1481"}] | ✓ |
| S14 | So sánh hai rule javascript:S1481 và typescript:S1481. | get_rule ×2 | get_rule ×2 | [{"rule_key":"javascript:S1481"},{"rule_key":"typescript:S1481"}] | ✓ |
| S15 | Rule Web:ImgWithoutAltCheck thuộc loại gì? | get_rule | get_rule | [{"rule_key":"Web:ImgWithoutAltCheck"}] | ✓ |
| S16 | typescript:S6481 có tham số cấu hình nào không? | get_rule | get_rule | [{"rule_key":"typescript:S6481"}] | ✓ |
| S17 | Specificity trong CSS được tính thế nào? | (không gọi) | (không gọi) | [] | ✓ |
| S18 | Viết giúp tôi một đoạn SCSS cho nút bấm màu xanh có hover. | (không gọi) | (không gọi) | [] | ✓ |
| S19 | Chào bạn, bạn giúp được những gì? | (không gọi) | (không gọi) | [] | ✓ |
| S20 | let và const trong JavaScript khác nhau thế nào? | (không gọi) | (không gọi) | [] | ✓ |
