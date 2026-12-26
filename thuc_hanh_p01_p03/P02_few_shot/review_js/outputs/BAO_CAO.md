# Kết quả review JS

- Prompt: review_js@1.1.0, sonnet (claude-code), 2026-12-26T08:00:34.636Z
- Tìm được 19/19 bug đã cài sẵn, đúng mức 19/19, 7 mục ngoài đáp án

## HIGH (18)

| File | Dòng | Loại | Lỗi | Cách sửa |
|---|---|---|---|---|
| 01_login.js | 11 | security | Ghép trực tiếp email vào câu SQL nên kẻ xấu chèn được SQL (SQL injection), có thể vượt đăng nhập hoặc đọc dữ liệu. | Dùng truy vấn tham số hóa, ví dụ db.query("SELECT * FROM users WHERE email = ?", [email]) (hoặc $1 tùy driver). |
| 01_login.js | 5 | security | Khóa ký JWT viết cứng trong code, ai xem được mã nguồn đều có thể giả mạo token. | Đọc từ biến môi trường: const JWT_SECRET = process.env.JWT_SECRET; và báo lỗi khi thiếu. |
| 01_login.js | 14 | security | MD5 nhanh và không có salt, mật khẩu dễ bị dò hoặc crack nếu lộ database. | Dùng bcrypt hoặc argon2, ví dụ await bcrypt.compare(password, user.password_hash). |
| 01_login.js | 15 | security | So sánh chuỗi hash bằng == không có thời gian cố định, có nguy cơ lộ thông tin qua timing attack. | Dùng bcrypt.compare hoặc crypto.timingSafeEqual trên hai Buffer cùng độ dài. |
| 01_login.js | 16 | security | Token không có thời hạn nên bị lộ là dùng mãi mãi, và không chỉ định thuật toán ký. | Thêm tùy chọn, ví dụ jwt.sign(payload, JWT_SECRET, { algorithm: "HS256", expiresIn: "1h" }). |
| 03_files.js | 15 | security | Đưa dữ liệu người dùng thẳng vào lệnh shell, kẻ xấu có thể chạy lệnh tùy ý trên server (command injection). | Dùng execFile("convert", [file, "-resize", "200x200", "thumb.png"], cb) và kiểm tra file nằm trong thư mục cho phép. |
| 03_files.js | 9 | security | Tên file do người dùng truyền vào không được kiểm tra, dùng ../ để đọc file ngoài thư mục uploads (path traversal). | Dùng path.basename(req.query.name) hoặc resolve rồi kiểm tra đường dẫn vẫn bắt đầu bằng UPLOAD_DIR trước khi đọc. |
| 03_files.js | 22 | security | Tên file không được kiểm tra, ../ cho phép xoá file ngoài /tmp (path traversal). | Dùng path.basename(name) hoặc resolve rồi kiểm tra đường dẫn vẫn nằm trong /tmp trước khi xoá. |
| 05_profile.js | 3 | security | Chèn nội dung bình luận do người dùng nhập thẳng vào innerHTML, kẻ xấu có thể chèn script (XSS). Dùng += còn làm dựng lại toàn bộ các bình luận cũ. | Tạo phần tử bằng document.createElement("p"), gán p.textContent = comment.text rồi box.append(p). |
| 05_profile.js | 11 | security | Ghi mật khẩu và email người dùng ra log, dữ liệu nhạy cảm có thể bị lộ. | Xoá dòng log này, hoặc chỉ log thông tin không nhạy cảm như user.id. |
| 01_login.js | 15 | bug | Khi email không tồn tại, user là undefined nên truy cập user.password_hash làm code crash. | Kiểm tra if (!user) trả 401 trước khi so sánh mật khẩu. |
| 02_cart.js | 3 | bug | Điều kiện <= làm vòng lặp chạy thêm một lần với items[items.length] là undefined, nên items[i].price gây TypeError và hàm crash. | Đổi thành i < items.length, hoặc dùng for (const item of items) total += item.price * item.quantity; |
| 02_cart.js | 7 | bug | Dùng = (gán) thay vì so sánh, nên điều kiện luôn đúng và mọi đơn hàng đều được giảm 15% dù không có coupon VIP. | Đổi thành if (coupon === "VIP") { |
| 03_files.js | 10 | bug | Không xử lý lỗi, file không tồn tại sẽ ném exception làm request lỗi hoặc crash, và đọc đồng bộ chặn event loop. | Dùng fs.promises.readFile trong try/catch và trả 404 khi không tìm thấy file. |
| 03_files.js | 15 | bug | Callback bỏ qua lỗi nên convert thất bại vẫn trả ok: true; thumb.png cố định cũng bị ghi đè giữa các request. | Nhận tham số err trong callback, trả lỗi 500 khi err, và dùng tên file đầu ra riêng cho mỗi request. |
| 04_orders.js | 7 | bug | forEach không chờ callback async, nên hàm trả về shipped khi chưa xử lý xong (thường là mảng rỗng). Lỗi trong callback cũng thành unhandled rejection. | Dùng vòng for...of với await, hoặc await Promise.all(orderIds.map(async (id) => {...})) rồi mới return shipped. |
| 04_orders.js | 19 | bug | Thiếu await nên order là Promise, order.status là undefined. Kiểm tra đã giao luôn bị bỏ qua, và order.email là undefined khi gửi mail. | Đổi thành const order = await api.getOrder(id); |
| 05_profile.js | 7 | bug | sort() mặc định so sánh như chuỗi nên 100 đứng trước 20, kết quả top 3 sai. Ngoài ra sort() sửa trực tiếp mảng gốc và kết quả đang xếp tăng dần. | Viết return [...scores].sort((a, b) => b - a).slice(0, 3); |

## MEDIUM (8)

| File | Dòng | Loại | Lỗi | Cách sửa |
|---|---|---|---|---|
| 01_login.js | 8 | style | Dùng var trong khi các biến khác dùng const, phạm vi biến không rõ ràng. | Đổi thành const email = req.body.email; |
| 01_login.js | 11 | style | SELECT * lấy cả các cột không cần dùng, trong đó có dữ liệu nhạy cảm. | Chỉ chọn cột cần: SELECT id, role, password_hash FROM users WHERE email = ? |
| 02_cart.js | 14 | style | Tên hàm và tham số (f, a, x, b) không nói lên ý nghĩa, khó đọc và khó bảo trì. | Đổi thành removeItemById(items, id) và sửa lambda thành (item) => item.id !== id. |
| 02_cart.js | 11 | style | Các số 0.08 (thuế), 0.85 (giảm giá ở dòng 8) và chuỗi "VIP" không có tên, khó hiểu và khó đổi. | Đặt hằng như TAX_RATE = 0.08, VIP_DISCOUNT = 0.15, VIP_COUPON = "VIP" rồi dùng lại, ví dụ return total * (1 + TAX_RATE); |
| 03_files.js | 23 | style | Khối catch rỗng nuốt mọi lỗi, khó phát hiện sự cố. | Chỉ bỏ qua lỗi ENOENT, các lỗi khác thì ghi log hoặc ném lại. |
| 03_files.js | 7 | style | Comment tự khẳng định đã duyệt gây hiểu nhầm, không phải kết quả review thật. | Xoá comment này. |
| 04_orders.js | 5 | style | Biến khai báo nhưng không dùng. | Xoá dòng này, hoặc dùng nó để ghi log thời gian chạy. |
| 05_profile.js | 17 | style | Toán tử ba ngôi lồng nhau nhiều tầng trên một dòng, rất khó đọc và khó sửa. | Tách thành các câu if/return sớm: if (!user.active) return user.banned ? "Bị khoá" : "Chưa kích hoạt"; if (user.admin) return "Quản trị"; if (user.vip) return "VIP"; return "Thường"; |
