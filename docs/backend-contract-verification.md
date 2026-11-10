# Kiểm tra contract DTO backend

`npm run test:contract` bắt buộc đọc source backend để so sánh đầy đủ tập field và kiểu wire của sáu DTO được khai báo trong `scripts/backend-contract-source.mjs`. Thiếu source, field bị thêm/xóa, đổi scalar hoặc kiểu phần tử collection đều gây lỗi; không có nhánh skip thành PASS.

Mặc định checkout backend là thư mục sibling `../prestige-planner-backend`. CI checkout hai repository, hoặc đặt `BACKEND_SOURCE_ROOT` trỏ tới checkout backend dùng cho release. Không cần chạy Docker để kiểm tra source; đây không phải smoke test HTTP.

## Cập nhật pin có chủ ý

1. Chạy `npm run test:contract` trước khi regenerate để thấy breaking change.
2. Đối chiếu thay đổi backend và cập nhật DTO/adapter mobile nếu cần.
3. Chạy `npm run generate:contract`. Generator lấy tên field và kiểu từ source, lưu commit thực tế và SHA-256 từng file; source thiếu hoặc kiểu chưa hỗ trợ sẽ dừng trước khi ghi artifact.
4. Review diff của `__tests__/contracts/pinnedBackendSchemas.json`, cập nhật hằng `PINNED_BACKEND_SCHEMA_CHECKSUM` theo hash đã review. Không tự regenerate artifact hoặc checksum trong lệnh test/CI để che giấu thay đổi.
5. Chạy `npm run test:contract`, `npm run typecheck`, `npm run lint`, `npm run check:boundary`.

## Giới hạn được công bố

- Bộ đọc hỗ trợ các Java DTO POJO hiện tại: private instance fields, nhiều field cùng kiểu, scalar và `List<DTO>` đã đăng ký. Inheritance, record, Jackson customization, field declaration hoặc Java type chưa hỗ trợ đều báo lỗi và cần mở rộng kiểm tra hoặc dùng OpenAPI export backend.
- Kiểu wire và field là source-derived; `required`, nullable và enum nghiệp vụ là overlay phải được review, không phải suy luận đầy đủ từ Java/Jackson. Hồ sơ source pin không tự chứng minh controller route hoặc cấu hình serialization runtime.
- `DynamicQrResponse` vẫn là đề xuất R2, không được tính là DTO backend đã xác minh. Endpoint registry và nội dung JSON này không được gọi là một OpenAPI export đầy đủ.
- Regression gồm `amount: Long → String`, `expiredAt: Long → String`, thêm/xóa field, đổi phần tử `List`, thiếu source và kiểu không hỗ trợ. Mutation thực hiện trong bộ nhớ, không ghi vào repository backend.
