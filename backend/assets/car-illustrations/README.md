# Ảnh minh họa đi kèm mã nguồn

26 ảnh WebP này là ảnh minh họa mẫu xe, tải từ Wikimedia Commons. Tác giả, trang nguồn, giấy phép và thay đổi xử lý từng ảnh nằm trong [car-image-credits.json](../../../shared/car-image-credits.json), được giao diện hiển thị khi sử dụng ảnh.

Các file đã được thu nhỏ, loại metadata và chuyển WebP. Mỗi ảnh giữ điều kiện giấy phép được ghi trong manifest. Đây không phải ảnh do khách hoặc admin upload.

Khi cài backend, script postinstall sao chép ảnh còn thiếu vào uploads/cars. Khi khởi động server và seed, việc kiểm tra cũng được lặp lại; không ghi đè file đã có. Ảnh upload mới vẫn được giữ riêng và bị Git bỏ qua.
