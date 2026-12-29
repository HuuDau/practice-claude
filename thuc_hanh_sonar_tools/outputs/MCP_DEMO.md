# MCP demo: client ↔ server sonar-rules qua stdio

Chạy lúc 2026-12-29T17:04:12.859Z. Không gọi model. Server: `node thuc_hanh_sonar_tools/mcp_server.js`, role reader.

## initialize → server info + capabilities

```json
{
  "server": {
    "name": "sonar-rules",
    "version": "1.0.0"
  },
  "capabilities": {
    "prompts": {},
    "resources": {},
    "tools": {}
  }
}
```

## tools/list

```json
[
  {
    "name": "search_rules",
    "required": [
      "languages"
    ]
  },
  {
    "name": "get_rule",
    "required": [
      "rule_key"
    ]
  },
  {
    "name": "count_rules",
    "required": [
      "languages",
      "group_by"
    ]
  }
]
```

## resources/list

```json
[
  "sonar://languages",
  "sonar://snapshots/latest"
]
```

## resources/read sonar://languages

```json
{
  "html": "web",
  "js": "js",
  "jsx": "js",
  "ts": "ts",
  "tsx": "ts",
  "java": "java",
  "css": "css",
  "scss": "css"
}
```

## prompts/list

```json
[
  "answer_with_rules"
]
```

## prompts/get answer_with_rules

```json
"Dùng tool sonar-rules (count_rules để đếm, search_rules để liệt kê, get_rule cho một mã rule) để trả lời, dẫn mã rule, nói rõ Sonar gộp jsx→js, tsx→ts, scss→css.\n<question>Có bao nhiêu rule cho scss?</question>"
```

## tools/call count_rules (hợp lệ)

```json
{
  "content": [
    {
      "type": "text",
      "text": "{\"total\":2188,\"group_by\":\"language\",\"filters\":{\"type\":null,\"severity\":null},\"note\":\"Sonar gộp: html→web, jsx→js, tsx→ts, scss→css.\",\"counts\":[{\"value\":\"java\",\"inputs\":[\"java\"],\"count\":840},{\"value\":\"ts\",\"inputs\":[\"tsx\"],\"count\":609},{\"value\":\"js\",\"inputs\":[\"jsx\"],\"count\":590},{\"value\":\"web\",\"inputs\":[\"html\"],\"count\":96},{\"value\":\"css\",\"inputs\":[\"scss\"],\"count\":53}]}"
    }
  ],
  "isError": false
}
```

## tools/call search_rules (phân trang)

```json
{
  "content": [
    {
      "type": "text",
      "text": "{\"total\":15,\"page\":1,\"page_size\":3,\"has_more\":true,\"next_page\":2,\"note\":\"Sonar gộp: scss→css.\",\"items\":[{\"key\":\"css:S1874\",\"name\":\"Deprecated CSS features should not be used\",\"language\":\"CSS\",\"type\":\"CODE_SMELL\",\"severity\":\"MINOR\",\"impacts\":[\"MAINTAINABILITY:LOW\"]},{\"key\":\"css:S4659\",\"name\":\"Pseudo-class selectors should be valid\",\"language\":\"CSS\",\"type\":\"BUG\",\"severity\":\"MAJOR\",\"impacts\":[\"RELIABILITY:MEDIUM\"]},{\"key\":\"css:S4660\",\"name\":\"Pseudo-element selectors should be valid\",\"language\":\"CSS\",\"type\":\"BUG\",\"severity\":\"MAJOR\",\"impacts\":[\"RELIABILITY:MEDIUM\"]}]}"
    }
  ],
  "isError": false
}
```

## tools/call get_rule sai định dạng → is_error có hướng dẫn

```json
{
  "content": [
    {
      "type": "text",
      "text": "Tham số không hợp lệ cho get_rule: /rule_key: must match pattern \"^[A-Za-z]+:[A-Za-z0-9_]+$\". Sửa đúng các trường này rồi gọi lại. Ví dụ hợp lệ: {\"rule_key\":\"javascript:S1481\"}"
    }
  ],
  "isError": true
}
```

## tools/call save_rules_snapshot với role reader → bị từ chối

```json
{
  "content": [
    {
      "type": "text",
      "text": "Từ chối: tool \"save_rules_snapshot\" (quyền write) không được cấp cho route \"qa\". Route này chỉ có: search_rules, get_rule, count_rules. Hãy trả lời bằng các tool đó, hoặc báo người dùng rằng thao tác này cần chạy ở route có quyền."
    }
  ],
  "isError": true
}
```
