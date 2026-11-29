# Chạy dự án sau khi tải từ GitHub

Yêu cầu Node.js 24.14 trở lên trong nhánh 24 và MongoDB đang chạy.

```powershell
npm install
npm --prefix backend install
Copy-Item backend/.env.example backend/.env
# Mở backend/.env, điền khóa và cấu hình của riêng bạn.
npm run seed
```

Chỉ sao chép file mẫu khi chưa có .env; không ghi đè cấu hình đang dùng. Seed chỉ thêm dữ liệu còn thiếu. Tài khoản khởi tạo được ghi vào backend/.recars-accounts.txt trên máy, không đưa file này lên GitHub.

Mở hai terminal tại thư mục dự án:

```powershell
# Terminal 1
npm run dev:backend
```

```powershell
# Terminal 2
npm run dev
```

Web: http://localhost:5173. Thư viện, khóa riêng, mật khẩu admin, ảnh upload riêng và dữ liệu MongoDB không được xuất vào repo. 26 ảnh minh họa có giấy phép đi kèm trong backend/assets/car-illustrations, tự chuẩn bị khi cài backend. Nguồn ảnh được ghi trong shared/car-image-credits.json và hiển thị ở trang chi tiết xe.

SePay Sandbox, SMTP, Geoapify và Gemini cần cấu hình riêng. Chưa điền khóa thì các chức năng phụ thuộc phải báo lỗi cấu hình, không tạo giao dịch hay trả kết quả giả. Không gửi khóa lên GitHub hoặc đặt trong frontend.
