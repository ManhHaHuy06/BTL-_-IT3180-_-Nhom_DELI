# DELI — Hệ thống quản lý chăm sóc khách hàng siêu thị

Ứng dụng phục vụ mua hàng trực tuyến, bán tại quầy, giao nhận và chăm sóc khách hàng. Dự án dùng React 18, Vite 6, Node.js, Express 5, MySQL 8 và Socket.IO 4. Thanh toán và hoàn tiền trực tuyến là mô phỏng, không chuyển tiền thật.

## 1. Cấu trúc dự án

| Đường dẫn | Nội dung |
| --- | --- |
| [frontend/src](frontend/src) | Giao diện, điều hướng theo vai trò, quản lý trạng thái khi chuyển trang |
| [backend/src](backend/src) | API, xác thực JWT, kết nối MySQL và Socket.IO |
| [backend/src/checkout.js](backend/src/checkout.js) | Điều kiện khuyến mãi, phí giao hàng và quy đổi điểm |
| [database/01_schema.sql](database/01_schema.sql) | Tạo cơ sở dữ liệu, bảng, khóa, chỉ mục và các view |
| [database/02_seed.sql](database/02_seed.sql) | Tài khoản, hội viên, sản phẩm, đơn hàng, khuyến mãi và ticket mẫu |
| [database](database) | Các tệp SQL từ 03 đến 09 hỗ trợ nâng cấp từng phần |
| [run-backend.bat](run-backend.bat), [run-frontend.bat](run-frontend.bat) | Lệnh hỗ trợ chạy trên Windows. Đọc lưu ý ở mục 3 trước khi dùng. |

## 2. Cài đặt lần đầu

Cần **Node.js và npm**, **MySQL 8.0 trở lên** cùng tài khoản MySQL có quyền tạo cơ sở dữ liệu và các đối tượng trong schema. Dự án đã được kiểm tra với Node.js 22.18 và npm 10.9. Chạy các lệnh dưới đây từ thư mục chứa `backend`, `frontend` và `database`.

### Cấu hình backend

Tạo tệp **`backend/.env`** với nội dung sau. Thay thông tin kết nối MySQL và khóa ký JWT bằng giá trị riêng của máy.

```dotenv
PORT=3000
DB_HOST=localhost
DB_PORT=3306
DB_USER=root
DB_PASSWORD=your_mysql_password
DB_NAME=HT_QUAN_LY_CSKH
JWT_SECRET=replace_with_a_long_random_secret
JWT_EXPIRES_IN=1d
CORS_ORIGIN=http://localhost:5173
```

Có thể tạo khóa ngẫu nhiên bằng lệnh sau và dán kết quả vào `JWT_SECRET`.

```sh
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

Không đưa tệp `.env`, khóa JWT hoặc mật khẩu MySQL lên Git. Hai tệp SQL dùng trực tiếp tên `HT_QUAN_LY_CSKH`. Thay riêng `DB_NAME` sẽ không thay đổi nơi script khởi tạo ghi dữ liệu.

### Tạo dữ liệu và chạy API

**Chỉ chạy `npm run init-db` trên cơ sở dữ liệu mới.** Nếu máy đã có dữ liệu, chuyển sang mục 3.

```sh
cd backend
npm ci
npm run init-db
npm run dev
```

Lệnh `init-db` chạy lần lượt `01_schema.sql` và `02_seed.sql`. Nếu dùng MySQL Workbench, có thể chạy hai tệp theo đúng thứ tự này thay cho lệnh khởi tạo. Không chạy cả hai cách trên cùng cơ sở dữ liệu.

Mở [kiểm tra API và MySQL](http://localhost:3000/api/health). Khi kết nối thành công, phản hồi có `success: true` và `API + MySQL OK`.

### Chạy giao diện

Mở terminal thứ hai tại thư mục gốc.

```sh
cd frontend
npm ci
npm run dev
```

Mở [DELI trên trình duyệt](http://localhost:5173). Nếu API dùng địa chỉ khác, tạo `frontend/.env` với `VITE_API_URL=http://localhost:3000/api` và thay địa chỉ tương ứng. Giữ phần `/api` ở cuối. Đặt `CORS_ORIGIN` của backend đúng với địa chỉ frontend rồi khởi động lại các tiến trình.

## 3. Chạy lại và nâng cấp

Khi đã cài thư viện và có dữ liệu, mở hai terminal tại thư mục gốc.

| Terminal | Lệnh đầu tiên | Lệnh tiếp theo |
| --- | --- | --- |
| Backend | `cd backend` | `npm run dev` |
| Frontend | `cd frontend` | `npm run dev` |

- Backend có thể chạy bằng `npm start` khi không cần tự khởi động lại lúc sửa mã.
- Trong `frontend`, chạy `npm run build` để tạo thư mục `dist`. Dùng `npm run preview` để xem bản build và cập nhật `CORS_ORIGIN` nếu cổng thay đổi.
- `run-backend.bat` hiện gọi `npm run init-db` mỗi lần chạy và tìm tệp `.env.example` nếu thiếu `.env`. Hãy tự tạo `backend/.env` theo mục 2 và dùng các lệnh trên để tránh khởi tạo lại dữ liệu. `run-frontend.bat` cài thư viện và khởi động Vite.
- Việc cập nhật SQL mẫu **không thay đổi tài khoản hoặc mật khẩu trong MySQL đã cài trước đó**. Để thử bộ tài khoản mới mà vẫn giữ dữ liệu hiện tại, hãy dùng một máy chủ MySQL thử nghiệm riêng.

### Các tệp nâng cấp SQL

Sao lưu trước khi nâng cấp, chọn đúng cơ sở dữ liệu rồi đối chiếu cấu trúc hiện có. Chỉ chạy phần còn thiếu. Đặc biệt, `03` và `04` có thể báo trùng cột nếu chạy lại.

| Tệp | Công dụng |
| --- | --- |
| [03_add_cash_received.sql](database/03_add_cash_received.sql) | Tiền khách đưa tại quầy |
| [04_add_points_balance_after.sql](database/04_add_points_balance_after.sql) | Số dư điểm sau giao dịch |
| [05_ticket_delegations.sql](database/05_ticket_delegations.sql) | Lịch sử ủy quyền ticket |
| [06_ticket_reads.sql](database/06_ticket_reads.sql) | Trạng thái đọc theo nhân viên |
| [07_ticket_workflow.sql](database/07_ticket_workflow.sql) | Điều chỉnh trạng thái ticket cũ đã có người xử lý |
| [08_cancel_payment.sql](database/08_cancel_payment.sql) | Bổ sung `CANCELLED` vào `payments.payment_status`, áp dụng nếu cần trạng thái này và schema chưa có |
| [09_cancel_delivery.sql](database/09_cancel_delivery.sql) | Bổ sung trạng thái hủy giao hàng |

## 4. Tài khoản mẫu

Mật khẩu của **cả 8 tài khoản** trong [02_seed.sql](database/02_seed.sql) là **`password`**. Mỗi tài khoản có giá trị băm bcrypt riêng. Đây là tài khoản thử nghiệm, chỉ dùng trong môi trường phát triển.

| Vai trò | Email đăng nhập | Số điện thoại | Hạng hội viên |
| --- | --- | --- | --- |
| Quản lý CSKH | `quanly.cskh@example.com` | `0901000001` | — |
| Nhân viên CSKH Lan | `cskh.lan@example.com` | `0901000002` | — |
| Nhân viên CSKH Mai | `cskh.mai@example.com` | Chưa khai báo | — |
| Shipper | `shipper.nam@example.com` | `0901000003` | — |
| Thu ngân | `thungan.hoa@example.com` | `0901000004` | — |
| Nguyễn Văn An | `nguyen.van.an@example.com` | `0902000001` | Vàng |
| Trần Thị Bình | `tran.thi.binh@example.com` | `0902000002` | Bạc |
| Lê Quang Huy | `le.quang.huy@example.com` | `0902000003` | Tiêu chuẩn |

Có thể đăng nhập bằng email hoặc số điện thoại đã khai báo. Mai đăng nhập bằng email. Mọi vai trò đều có thể đổi mật khẩu trong **Tài khoản → Đổi mật khẩu**.

## 5. Chức năng theo vai trò

| Vai trò | Chức năng chính |
| --- | --- |
| Khách hàng | Tìm sản phẩm, quản lý giỏ hàng, nhận mã ưu đãi, dùng điểm, chọn địa chỉ, thanh toán demo, theo dõi và hủy đơn đủ điều kiện, tạo yêu cầu hỗ trợ và đánh giá |
| Thu ngân | Lập nhiều hóa đơn tạm, tìm hội viên theo số điện thoại, chỉnh số lượng, dùng điểm, tính tiền thừa, in và tra cứu hóa đơn của các thu ngân |
| Nhân viên CSKH | Tra cứu đơn hàng, hội viên, kho sản phẩm, nhận xử lý ticket, trả lời, ủy quyền, xem thông báo chưa đọc và chi tiết đơn liên quan |
| Quản lý CSKH | Báo cáo ngày và tháng, quản lý sản phẩm, khuyến mãi, hội viên, đơn hàng và hoạt động CSKH |
| Shipper | Xem đơn được phân công, thông tin người nhận và sản phẩm, nhận hàng, bắt đầu giao, xác nhận thành công hoặc báo thất bại |

### Quy tắc cần lưu ý

- Đơn online có phí giao hàng mặc định 30.000 đồng. Một điểm giảm 1.000 đồng. Mỗi 10.000 đồng thực trả tích một điểm, làm tròn xuống. Số điểm sử dụng bị giới hạn theo số dư và số tiền còn phải trả.
- Mã ưu đãi được kiểm tra theo thời gian hiệu lực, hạng hội viên, số lượt, giá trị đơn tối thiểu và sản phẩm áp dụng. Đơn đã hủy hoặc giao thất bại không tính vào lượt sử dụng mã. Ba mã mẫu `WELCOME10`, `GOLD50K` và `FREESHIP` có thời hạn trong năm 2026.
- Khách chỉ có thể hủy đơn online đã thanh toán khi đang chuẩn bị giao và shipper chưa xác nhận nhận hàng. Khách phải chọn hoặc nhập lý do. Hệ thống hoàn tiền demo, trả lại hàng vào kho, hoàn điểm đã dùng và thu hồi điểm đã tích trong phạm vi số dư hiện có.
- Socket.IO cập nhật hội thoại, thông báo ticket và trạng thái giao hàng. Khách hàng chỉ thấy tên người gửi là **Bộ phận CSKH**. Nhân viên cần nhận xử lý trước khi trả lời. Khi ticket đã có người phụ trách, nhân viên khác chỉ được xem cho đến khi được ủy quyền.
- Các bộ lọc, nội dung đang soạn và hóa đơn tạm được giữ khi chuyển trang trong phiên. F5 hoặc đăng xuất sẽ xóa trạng thái tạm. Dữ liệu đã ghi vào MySQL vẫn được giữ. Hóa đơn tạm chưa giữ chỗ tồn kho.

## 6. Kiểm tra nhanh sau khi cài

1. **Ủy quyền CSKH.** Đăng nhập Lan ở cửa sổ thường và Mai ở cửa sổ riêng tư để tách phiên. Dùng ticket đang mở `TKT-20260920-0002` trên bộ dữ liệu mới. Lan nhận xử lý rồi ủy quyền cho Mai. Kiểm tra Mai nhận được thông báo và có thể trả lời, còn Lan chỉ có thể xem. Nếu ticket mẫu đã được xử lý, tạo yêu cầu mới bằng tài khoản khách hàng.
2. **Đặt và giao hàng.** Dùng tài khoản An đặt hàng, chọn địa chỉ và xác nhận thanh toán demo. Mở tài khoản shipper được phân công ở phiên khác. Khi shipper nhận hàng, nút hủy bên khách hàng biến mất. Có thể thử hủy một đơn khác trước khi nhận hàng để kiểm tra chiều cập nhật ngược lại.
3. **Bán tại quầy.** Đăng nhập thu ngân, thêm sản phẩm, tìm hội viên bằng `0902000001` rồi mở hóa đơn thứ hai. Quay lại hóa đơn đầu để kiểm tra dữ liệu. Sau khi thanh toán, mở **Lịch sử hóa đơn** và kiểm tra bản in.
4. **Báo cáo.** Đăng nhập quản lý và chọn tháng 09/2026 để xem các đơn mẫu. Báo cáo mặc định mở theo ngày hoặc tháng hiện tại. Doanh thu tính theo thời điểm thanh toán thành công.

Các thao tác thử trên có thể thay đổi tồn kho, điểm và ticket. Dùng cơ sở dữ liệu thử nghiệm khi cần giữ nguyên dữ liệu đang làm việc.

## 7. Xử lý lỗi thường gặp

| Hiện tượng | Cách kiểm tra |
| --- | --- |
| API không kết nối được MySQL | Kiểm tra dịch vụ MySQL, quyền tài khoản, cổng và `backend/.env`. Chạy lệnh backend trong thư mục `backend`. |
| Lỗi `Table already exists` hoặc `Duplicate entry` | Dừng chạy lại lệnh khởi tạo. Kiểm tra cơ sở dữ liệu hiện có và các bước nâng cấp trong mục 3. |
| Không đăng nhập được với `password` | Kiểm tra backend đang dùng đúng cơ sở dữ liệu. Tài khoản trên bản cài cũ hoặc đã đổi mật khẩu có thể khác dữ liệu mẫu. |
| Không thấy cập nhật tức thời | Kiểm tra API đang chạy, địa chỉ `VITE_API_URL`, `CORS_ORIGIN` và hai tài khoản đang dùng hai phiên trình duyệt độc lập. |
| Không thấy mã ưu đãi | Kiểm tra ngày hệ thống, thời hạn mã, hạng thành viên, lượt còn lại và điều kiện của giỏ hàng. |
| Báo cáo hiện số 0 | Chọn kỳ có phát sinh dữ liệu. Các đơn mẫu không tự chuyển sang ngày cài đặt. |

## 8. Trước khi chia sẻ mã nguồn

Tại thư mục dự án, chạy `git rev-parse --show-toplevel` để kiểm tra đúng thư mục gốc của kho. Nếu lệnh trả về thư mục cá nhân hoặc thư mục chứa nhiều dự án, dừng lại trước khi thêm tệp vào Git.

Giữ lại hai tệp `package-lock.json` cùng mã nguồn, SQL và hướng dẫn. Loại trừ `.env`, `node_modules/`, `dist/`, tệp nhật ký và các bản sao lưu chứa dữ liệu thật. Kiểm tra `git status --short` và `git diff --cached --name-only` trước khi commit.
