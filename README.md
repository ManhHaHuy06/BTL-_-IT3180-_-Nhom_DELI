# HT_QUAN_LY_CSKH — hệ thống quản lý chăm sóc khách hàng

Project được dựng theo 2 tài liệu bạn cung cấp: đặc tả 8 use case và database MySQL `HT_QUAN_LY_CSKH`. Database gốc được giữ trong `database/01_schema.sql`, dữ liệu mẫu trong `database/02_seed.sql`.

## 1. Yêu cầu
- Node.js 18+ (khuyến nghị Node 20+)
- MySQL 8.0+
- npm

## 2. Cấu hình MySQL
Tạo database bằng chính bộ SQL trong thư mục `database`, hoặc dùng script tự động:


Sửa `.env` theo như locall host database của bạn:
```env
PORT=3000
DB_HOST=localhost
DB_PORT=3306
DB_USER=root
DB_PASSWORD=your_mysql_password
DB_NAME=HT_QUAN_LY_CSKH
JWT_SECRET=change_this_to_a_long_random_secret
JWT_EXPIRES_IN=1d
CORS_ORIGIN=http://localhost:5173
```

Sau đó:
```bash
npm install
npm run init-db
npm run dev
```

`npm run init-db` chạy schema và dữ liệu mẫu. Nếu database đã có dữ liệu mẫu, không chạy lại seed để tránh lỗi khóa UNIQUE.

## 3. Chạy frontend
Mở terminal thứ hai:
```bash
cd frontend
npm install
npm run dev
```
Mở `http://localhost:5173`.

## 4. Tài khoản mẫu
Mật khẩu mẫu trong seed là `password`.

- Quản lý CSKH: `quanly.cskh@example.com`
- Nhân viên CSKH: `cskh.lan@example.com`
- Nhân viên vận chuyển: `shipper.nam@example.com`
- Nhân viên thu ngân: `thungan.hoa@example.com`
- Khách hàng: `nguyen.van.an@example.com`, `tran.thi.binh@example.com`, `le.quang.huy@example.com`

## 5. Phạm vi đã triển khai

- **UC01: Chọn sản phẩm**: tra cứu sản phẩm, xem danh sách sản phẩm và chọn sản phẩm vào giỏ hàng.
- **UC02: Tạo đơn hàng**: tạo đơn hàng từ các sản phẩm đã chọn, áp dụng khuyến mãi, thanh toán, tích điểm hội viên, theo dõi trạng thái đơn hàng và đánh giá đơn hàng.
- **UC03: Gửi yêu cầu CSKH**: tạo yêu cầu hỗ trợ và trao đổi với nhân viên CSKH thông qua chức năng trò chuyện.
- **UC04: Phản hồi hỗ trợ khách hàng**: tiếp nhận yêu cầu, trao đổi với khách hàng, phản hồi và cập nhật trạng thái yêu cầu hỗ trợ.
- **UC05: Tạo hóa đơn**: nhập hoặc quét sản phẩm, tính tiền, tra cứu khách hàng, áp dụng khuyến mãi, tích điểm hội viên và lưu hóa đơn vào lịch sử mua hàng.
- **UC06: Cập nhập tình trạng giao hàng**: lấy thông tin đơn hàng được phân công và cập nhật trạng thái giao hàng.
- **UC07: Tạo báo cáo hoạt động**: hiển thị các báo cáo thống kê về tổng chi phí mua hàng theo khách hàng, đánh giá sản phẩm và trạng thái đơn hàng/giao hàng.
- **UC08: Quản lý chương trình khuyến mãi**: tạo mới, cập nhật và xóa chương trình khuyến mãi.

## 6. Lưu ý
Đây là bản local/demo phục vụ đồ án. Thanh toán online đang là **demo** (không kết nối VNPay/MoMo thật); upload ảnh/file và realtime WebSocket chưa được tích hợp. Các nghiệp vụ chính đều đi qua MySQL và transaction ở backend.

## 7. Nếu mật khẩu sai không vào được
Ngoài ra nếu phần mật khấu không chính xác hãy vào trong MySQL workbench chạy câu lệnh này và **thay lần lượt các mail của đối tượng trong ví dụ vào**:
UPDATE users
SET password_hash = '$2b$10$CbC1Tq.JmilslC25r6qF4.M.JX.BKqUP9aTHBFtEn02rSP50Mre7W'
WHERE email = 'quanly.cskh@example.com';

