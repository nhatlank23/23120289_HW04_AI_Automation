# HW04-AI · Automation Testing

**Nguyễn Nhật Lân · MSSV 23120289 · 14/12/2026**

Lịch sử chỉ giữ mã, cấu hình và dữ liệu kiểm thử. Original-commit đối chiếu với Git gốc.

## Test summary

3 tính năng Web, 36 ca tự động, 36 ca đã chạy trên cả 3 trình duyệt. 9 tổ hợp cuối với **108 lượt, 30 PASS, 78 FAIL, 0 BLOCKED**. Trong 36 ca riêng biệt, 10 đạt và 26 thất bại trên cả ba trình duyệt. Tỷ lệ đạt 27,78%. Tổng 156 lượt gồm 48 lượt chạy lại. Không cộng lại tổ hợp cũ, smoke hay ca thăm dò.

Mỗi ô trình duyệt mở một HTML Playwright sau khi giải nén. Các số theo thứ tự PASS / FAIL / BLOCKED.

| Feature | Chromium | Firefox | WebKit | Tổng |
| --- | --- | --- | --- | --- |
| FR-04 | [6/6/0](HTML_Reports/FR-04/chromium/index.html) | [6/6/0](HTML_Reports/FR-04/firefox/index.html) | [6/6/0](HTML_Reports/FR-04/webkit/index.html) | 18/18/0 |
| FR-07 | [0/12/0](HTML_Reports/FR-07/chromium/index.html) | [0/12/0](HTML_Reports/FR-07/firefox/index.html) | [0/12/0](HTML_Reports/FR-07/webkit/index.html) | 0/36/0 |
| FR-16 | [4/8/0](HTML_Reports/FR-16/chromium/index.html) | [4/8/0](HTML_Reports/FR-16/firefox/index.html) | [4/8/0](HTML_Reports/FR-16/webkit/index.html) | 12/24/0 |
| **Tổng** | **10/26/0** | **10/26/0** | **10/26/0** | **30/78/0** |

Chín HTML là bản rút gọn từ các lượt chạy thật. Giữ ID, tiêu đề, MSSV, thời gian ISO, trạng thái, thời lượng và thống kê. Đã bỏ bước chi tiết, dữ liệu phiên, trace và tệp đính kèm có nguy cơ lộ đăng nhập. 23 ảnh đã chọn nằm trong Bug_Reports/screenshots. Mở index.html bằng trình duyệt có JavaScript, không xem trước ngay trong ZIP.

## Chạy lại

Dùng Node.js 22.18.0 và npm 10.9.3. Mở terminal ở thư mục gốc. Kiểm tra phụ thuộc hiện có, dùng npm ci cho bản giải nén mới và cài riêng trình duyệt còn thiếu. Chuẩn bị [EShop 85af3ba](https://github.com/ttbhanh/eshop-sut/tree/85af3ba875c88283615e22cb108f13e2fccaf0e9) trong môi trường thử nghiệm tách biệt với Web localhost:5173, Admin localhost:5174, API localhost:3000. Không dùng DB thật hoặc khởi động lại bằng seed trên dữ liệu cần giữ. Giỏ hàng cần sản phẩm và giá theo data/fr-07.json.

Cung cấp USER_EMAIL, USER_PASSWORD, ADMIN_EMAIL, ADMIN_PASSWORD qua biến môi trường cục bộ. Admin thử cần quyền dọn tài khoản và sản phẩm thử. Chạy một bộ tại một thời điểm. Nếu có khóa pending.json trong evidence/fr16-local, kiểm tra thao tác import và ID trước khi tiếp tục.

~~~sh
npm ls --depth=0
npm ci
npx playwright install --list
npm run typecheck
npm test
~~~

Có thể dùng npm run test:fr-04 -- chromium để chạy riêng. Runner tiếp tục sau FAIL, trả mã thoát 1 khi có lỗi. Kiểm tra annotation BLOCKED ở nhóm skipped. Không chia sẻ log hoặc report thô có thông tin phiên.

## GitHub Issues · KTPM2026/HW04

10 Issue mới và 2 bình luận bổ sung bằng chứng. FR16-03 chờ làm rõ quy định header.

| Mã | GitHub | Nội dung |
| --- | --- | --- |
| FR04-01 + FR04-02 | [#39](https://github.com/KTPM2026/HW04/issues/39) | Sai regex điện thoại chặn số hợp lệ và lưu số thiếu tiền tố 0 |
| FR07-01 | [#1](https://github.com/KTPM2026/HW04/issues/1#issuecomment-7686311950) (bổ sung) | Lần bấm đầu trên trang chi tiết không thêm hàng |
| FR07-02 | [#40](https://github.com/KTPM2026/HW04/issues/40) | Tiêu đề cột đơn giá sai đặc tả |
| FR07-03 | [#3](https://github.com/KTPM2026/HW04/issues/3#issuecomment-7686314840) (bổ sung) | Thêm trùng thành công tạo dòng mới |
| FR07-04 | [#41](https://github.com/KTPM2026/HW04/issues/41) | Không có nút tăng và giảm số lượng |
| FR07-05 | [#42](https://github.com/KTPM2026/HW04/issues/42) | Nhãn tổng tiền không đúng |
| FR07-06 | [#43](https://github.com/KTPM2026/HW04/issues/43) | Xóa ngay khi chưa xác nhận |
| FR07-07 | [#44](https://github.com/KTPM2026/HW04/issues/44) | Giỏ trống thiếu hình minh họa |
| FR16-01 | [#45](https://github.com/KTPM2026/HW04/issues/45) | Sai cột khi mô tả có dấu phẩy trong nháy kép |
| FR16-02 | [#46](https://github.com/KTPM2026/HW04/issues/46) | Backend lưu giá 0, âm và không phải số |
| FR16-04 | [#47](https://github.com/KTPM2026/HW04/issues/47) | Cho phép import file .txt |
| FR16-05 | [#48](https://github.com/KTPM2026/HW04/issues/48) | Không rollback batch khi một dòng thiếu tên |
