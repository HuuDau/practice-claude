# Kết quả review JS

- Prompt: review_js@1.1.0, sonnet (claude-code), 2026-12-25T17:09:20.199Z
- Tìm được 19/19 bug đã cài sẵn, đúng mức 19/19, 7 mục ngoài đáp án

## HIGH (19)

| File | Dòng | Loại | Lỗi | Cách sửa |
|---|---|---|---|---|
| 01_login.js | 11 | security | Ghép trực tiếp email của người dùng vào câu SQL, kẻ xấu có thể SQL injection để đăng nhập trái phép hoặc đọc dữ liệu. | Dùng truy vấn tham số hoá, ví dụ db.query("SELECT * FROM users WHERE email = ?", [email]) (hoặc $1 tuỳ driver). |
| 01_login.js | 5 | security | Khoá ký JWT viết cứng trong code, ai xem được mã nguồn đều giả mạo được token. | Đọc khoá từ biến môi trường (process.env.JWT_SECRET) và tạo khoá mới đủ dài, ngẫu nhiên. |
| 01_login.js | 14 | security | MD5 nhanh và không có salt, mật khẩu dễ bị dò ra nếu lộ database. | Dùng bcrypt hoặc argon2 để băm và so sánh mật khẩu (ví dụ bcrypt.compare(password, user.password_hash)). |
| 01_login.js | 15 | security | So sánh hash bằng == không chống timing attack, có thể bị dò dần giá trị hash. | Dùng bcrypt.compare hoặc crypto.timingSafeEqual để so sánh. |
| 01_login.js | 16 | security | Token không có thời hạn nên bị lộ là dùng được mãi mãi. | Thêm expiresIn, ví dụ jwt.sign(payload, JWT_SECRET, { expiresIn: "1h" }). |
| 03_files.js | 9 | security | Tên file do người dùng truyền vào được nối thẳng vào đường dẫn, có thể dùng ../ để đọc file ngoài thư mục uploads (path traversal). | Dùng path.basename(req.query.name) hoặc resolve đường dẫn rồi kiểm tra nó vẫn bắt đầu bằng UPLOAD_DIR trước khi đọc. |
| 03_files.js | 15 | security | Dữ liệu từ người dùng được ghép vào câu lệnh shell, kẻ xấu có thể chèn lệnh tùy ý (command injection). | Dùng execFile("convert", [file, "-resize", "200x200", "thumb.png"], callback) và kiểm tra file nằm trong thư mục cho phép. |
| 03_files.js | 22 | security | Tham số name không được kiểm tra, nếu nhận từ người dùng thì ../ cho phép xoá file ngoài /tmp. | Dùng path.basename(name) hoặc kiểm tra đường dẫn sau khi resolve vẫn nằm trong /tmp. |
| 05_profile.js | 3 | security | Chèn nội dung bình luận của người dùng vào innerHTML, kẻ xấu có thể chèn script (XSS). Dùng += còn dựng lại toàn bộ DOM cũ. | Tạo phần tử bằng document.createElement("p"), gán p.textContent = comment.text rồi box.append(p). |
| 05_profile.js | 11 | security | Ghi email và mật khẩu dạng rõ ra log, làm lộ thông tin đăng nhập của người dùng. | Xoá dòng log này, hoặc chỉ log thông tin không nhạy cảm như user.id. |
| 01_login.js | 15 | bug | Khi email không tồn tại, user là undefined nên truy cập password_hash làm code crash. | Kiểm tra if (!user) trả 401 trước khi so sánh mật khẩu. |
| 02_cart.js | 3 | bug | Điều kiện i <= items.length làm vòng lặp chạy dư một lần, items[i] là undefined nên code crash ở dòng 4. | Đổi thành i < items.length hoặc dùng for (const item of items). |
| 02_cart.js | 7 | bug | Dùng phép gán = thay vì so sánh, nên điều kiện luôn đúng và mọi đơn hàng đều được giảm 15%. | Đổi thành if (coupon === "VIP") { |
| 03_files.js | 15 | bug | Callback bỏ qua lỗi nên convert thất bại vẫn trả { ok: true }; ngoài ra mọi request đều ghi đè cùng một thumb.png. | Nhận tham số err trong callback, nếu có lỗi thì trả res.status(500); đặt tên file đầu ra riêng cho mỗi request. |
| 03_files.js | 10 | bug | Nếu file không tồn tại thì readFileSync ném lỗi và request bị lỗi; ngoài ra đọc đồng bộ chặn toàn bộ server. | Dùng fs.promises.readFile hoặc createReadStream trong try/catch, file không có thì trả 404. |
| 04_orders.js | 7 | bug | forEach không chờ hàm async, nên shipOrders trả về mảng shipped còn rỗng trước khi các đơn được gửi đi xong. Lỗi trong api.getOrder hoặc api.ship cũng thành unhandled rejection. | Dùng await Promise.all(orderIds.map(async (id) => { ... })) hoặc vòng for...of với await rồi mới return shipped. |
| 04_orders.js | 19 | bug | Thiếu await nên order là Promise, order.status là undefined. Kiểm tra đơn đã giao luôn sai và order.email ở dòng 24 cũng undefined. | Đổi thành const order = await api.getOrder(id); |
| 05_profile.js | 7 | bug | sort() mặc định so sánh theo chuỗi nên [5, 10, 100] bị xếp sai, top 3 sai. Ngoài ra sort làm thay đổi mảng gốc. | Dùng [...scores].sort((a, b) => b - a).slice(0, 3); |
| 05_profile.js | 12 | bug | Không có header Content-Type nên server thường không parse được JSON, và không kiểm tra res.ok nên lỗi từ server vẫn bị xử lý như thành công. | Thêm headers: { "Content-Type": "application/json" } và kiểm tra if (!res.ok) throw new Error(`Lưu thất bại: ${res.status}`); trước khi gọi res.json(). |

## MEDIUM (7)

| File | Dòng | Loại | Lỗi | Cách sửa |
|---|---|---|---|---|
| 01_login.js | 8 | style | Dùng var trong khi các biến khác dùng const, phạm vi biến khó đoán. | Đổi thành const email = req.body.email; |
| 02_cart.js | 14 | style | Tên hàm và tham số f, a, x không nói lên ý nghĩa, khó đọc và khó bảo trì. | Đổi thành removeItemById(items, id) và cập nhật các chỗ gọi. |
| 02_cart.js | 8 | style | Số 0.85 không có tên nên không rõ là mức giảm giá nào. | Đặt hằng VIP_DISCOUNT_RATE = 0.85 và dùng total * VIP_DISCOUNT_RATE. |
| 02_cart.js | 11 | style | Số 0.08 không có tên nên không rõ là thuế suất. | Đặt hằng TAX_RATE = 0.08 và viết return total * (1 + TAX_RATE); |
| 03_files.js | 23 | style | Khối catch rỗng nuốt mọi lỗi, khó phát hiện khi xoá file thất bại. | Chỉ bỏ qua lỗi ENOENT, các lỗi khác thì ghi log hoặc ném lại. |
| 04_orders.js | 5 | style | Biến startTime khai báo nhưng không dùng. | Xoá dòng này, hoặc dùng để log thời gian xử lý. |
| 05_profile.js | 17 | style | Nhiều toán tử ba ngôi lồng nhau trên một dòng, rất khó đọc và khó sửa. | Tách thành các câu if sớm: if (!user.active) return user.banned ? "Bị khoá" : "Chưa kích hoạt"; if (user.admin) return "Quản trị"; if (user.vip) return "VIP"; return "Thường"; |
