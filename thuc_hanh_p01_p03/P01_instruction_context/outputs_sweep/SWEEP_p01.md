# Sweep effort · P01

- Prompt: my_extract_ac@1.1.0 (hash 291ef4b9), model sonnet (claude-code), 2026-12-26T09:36:12.023Z
- Giữ nguyên prompt, model và input, chỉ đổi effort.

| Effort | Điểm | Kết quả | Lời gọi | Sai schema | Thời gian | Chi phí |
|---|---|---|---|---|---|---|
| low | 100% | chính xác 6/6 (100%), từ chối đúng 2/2, từ chối sai 0/4 | 6 | 0 | 31 s | $0.0702 |
| medium | 100% | chính xác 6/6 (100%), từ chối đúng 2/2, từ chối sai 0/4 | 6 | 0 | 33 s | $0.0544 |
| high | 83% | chính xác 5/6 (83%), từ chối đúng 2/2, từ chối sai 0/4 | 6 | 0 | 43 s | $0.074 |

Gợi ý: **low**, mức thấp nhất đạt điểm cao nhất (100%). Nếu đồng ý, ghi "p01": "low" vào effort.json.
Một lần chạy mỗi mức chỉ là ước lượng: chênh 1 ca có thể do ngẫu nhiên, nên chạy lại mức được chọn trước khi chốt.
