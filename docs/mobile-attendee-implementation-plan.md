# ĐẶC TẢ KỸ THUẬT & KẾ HOẠCH TRIỂN KHAI PHÂN HỆ DI ĐỘNG (BẢN V3.2)
## PRESTIGE PLANNER - ATTENDEE MOBILE APPLICATION
### ARCHITECTURAL BRIDGE: AS-IS CODEBASE TO WORKSTREAM B TARGET

> **Kế hoạch triển khai; contract đề xuất chỉ được khóa sau khi qua cổng Chặng 0. Không phải bằng chứng hệ thống đã được triển khai hoặc nghiệm thu.**  
> **Module đích**: `prestige-planner-mobile`  
> **Tác nhân áp dụng**: Khách hàng / Người tham dự (`Role: ATTENDEE`)  
> **Căn cứ kế hoạch**: [Workstream B Development Plan](../../docs/prestige-planner-workstream-b-development-plan.md) (§2, §5.2–5.6, §5.8–5.9, §7.1, §11, §14, §16, §17.1–17.3, §18, §19.3, §23). Link tương đối này dành cho bản trong `prestige-planner-mobile/docs/`; nếu thay thế bản ở thư mục docs chung, đổi link thành `./prestige-planner-workstream-b-development-plan.md`.  
> **Nền tảng**: React Native 0.81.5, Expo SDK 54, TypeScript 5.9, Expo Router 6.0  
> **Phiên bản**: 3.2 — sửa contract OTP, state machine hoàn tiền/hết hạn, vòng đời phiên, phục hồi đối soát và cổng E2E theo release. Ngày rà soát: 2026-11-10. Đối chiếu source không thay thế kiểm thử backend đang chạy.

---

## MỤC LỤC
1. [I. MA TRẬN PHÂN KỲ TÍNH NĂNG: RELEASE 1 (HIỆN TRẠNG) VS RELEASE 2 (WORKSTREAM B)](#i-ma-trận-phân-kỳ-tính-năng-release-1-hiện-trạng-vs-release-2-workstream-b)
2. [II. MÁY TRẠNG THÁI ĐƠN HÀNG & BẢNG ÁNH XẠ HỢP ĐỒNG (ORDER STATE MACHINE)](#ii-máy-trạng-thái-đơn-hàng--bảng-ánh-xạ-hợp-đồng-order-state-machine)
3. [III. QUẢN LÝ PHIÊN MOBILE & CHIẾN LƯỢC BẢO TOÀN DỮ LIỆU NGOẠI TUYẾN](#iii-quản-lý-phiên-mobile--chiến-lược-bảo-toàn-dữ-liệu-ngoại-tuyến)
4. [IV. CHÍNH SÁCH SAFE OFFLINE PASS & RANH GIỚI DYNAMIC QR](#iv-chính-sách-safe-offline-pass--ranh-giới-dynamic-qr)
5. [V. LUỒNG THANH TOÁN, POLLING CÓ KIỂM SOÁT & XỬ LÝ ĐỐI SOÁT CHƯA KẾT LUẬN](#v-luồng-thanh-toán-polling-có-kiểm-soát--xử-lý-đối-soát-chưa-kết-luận)
6. [VI. BẢNG DANH MỤC API ENDPOINTS, VERSION & CONTRACT DEPENDENCY](#vi-bảng-danh-mục-api-endpoints-version--contract-dependency)
7. [VII. RANH GIỚI PHẠM VI & BẢNG CÔNG BỐ CÁC PHẦN HOÃN (DEFERRED SCOPE)](#vii-ranh-giới-phạm-vi--bảng-công-bố-các-phần-hoãn-deferred-scope)
8. [VIII. HỢP ĐỒNG DỮ LIỆU & TYPESCRIPT INTERFACES CHUẨN HOÁ](#viii-hợp-đồng-dữ-liệu--typescript-interfaces-chuẩn-hoá)
9. [IX. LỘ TRÌNH 7 CHẶNG TRIỂN KHAI CHI TIẾT (MILESTONES 0 - 6)](#ix-lộ-trình-7-chặng-triển-khai-chi-tiết-milestones-0---6)
10. [X. MA TRẬN 22 MÀN HÌNH ĐẶC TẢ CHI TIẾT (SCREEN SPECIFICATIONS)](#x-ma-trận-22-màn-hình-đặc-tả-chi-tiết-screen-specifications)
11. [XI. MA TRẬN XỬ LÝ NGOẠI LỆ & KỊCH BẢN BIÊN (EDGE CASES)](#xi-ma-trận-xử-lý-ngoại-lệ--kịch-bản-biên-edge-cases)
12. [XII. KIỂM THỬ HỢP ĐỒNG THỰC TẾ, E2E TEST SUITE & CI/CD PIPELINE (§18, §19.3, §23)](#xii-kiểm-thử-hợp-đồng-thực-tế-e2e-test-suite--cicd-pipeline-18-193-23)

---

## I. MA TRẬN PHÂN KỲ TÍNH NĂNG: RELEASE 1 (HIỆN TRẠNG) VS RELEASE 2 (WORKSTREAM B)

Để kế hoạch có tính khả thi tuyệt đối và không bị "kẹt nghiệm thu" bởi những tính năng mà Backend chưa phát triển, mọi tính năng được phân định rõ giữa **Release 1 (Chạy ngay với Backend hiện tại)** và **Release 2 (Tích hợp khi Backend hoàn thành Workstream B 6B & Group C)**:

| STT | Tính năng / Nghiệp vụ | Phạm vi Release 1 (As-Is Backend) | Phạm vi Release 2 (Workstream B Target) | Backend Dependency & Endpoint | Điều kiện kích hoạt tính năng | Tiêu chí nghiệm thu (DoD) tương ứng |
|:---:|---|---|---|---|---|---|
| **1** | **Xác thực phiên & Session** | Email/mật khẩu, đăng ký, OTP, reset mật khẩu; gửi `X-Client-Platform: mobile`, lưu JWT trong SecureStore | Google Native sau khi chốt OAuth contract; sinh trắc học là tùy chọn mở rộng, không phải DoD bắt buộc của Workstream B | `auth-service` qua Gateway | Email/OTP qua cổng tích hợp Chặng 1; Google tắt nếu chưa cấu hình | Nhận đủ token; refresh hữu hạn; logout không hồi sinh phiên |
| **2** | **Khám phá sự kiện** | Feed, tìm kiếm, chi tiết, `event.ticketTypes`; hiển thị ngày giờ theo timezone sự kiện từ R1 | Gợi ý AI cá nhân hóa khi backend sẵn sàng | `event-service` qua Gateway | Chặng 2; chốt phân trang/filter/schedule tại Chặng 0 | Không gọi API Organizer; thời gian hiển thị nhất quán |
| **3** | **Kiểm tra trần vé (Quota)** | Chỉ kiểm tra giới hạn `maxPerOrder` của từng hạng vé | Bổ sung kiểm tra trần cá nhân `maxPerAttendee` (§5.8) | Group C: `ticket-service` bổ sung trường `maxPerAttendee` & API lịch sử mua | Khi Backend Group C deploy | R1: Không chọn quá `maxPerOrder`. R2: Không chọn quá `maxPerAttendee - alreadyBought` |
| **4** | **Tạo đơn hàng & Giữ chỗ** | Gọi `POST .../registrations/register`, gửi header `Idempotency-Key` | Chuyển sang mô hình Reservation 6B (§5.2): `POST /api/v1/ticket-reservations` | Phase 1: `order-service`<br>Phase 2: 6B Reservation API | Phase 1: Sẵn sàng<br>Phase 2: 6B Backend hoàn tất | Tạo đơn thành công có header chống trùng; vé 0đ bypass thanh toán sang xác nhận vé |
| **5** | **Thanh toán VietQR PayOS** | Gọi `POST .../payment-link`, render VietQR PayOS, Polling 2.5s cập nhật | Tích hợp webhook thông báo thời gian thực qua WebSocket | Phase 1: `order-service` `/payment-link`<br>Phase 2: `payment-service` WebSocket | Sẵn sàng ngay từ Chặng 3 | Render đúng mã QR PayOS thật; chuyển khoản sandbox tự động xác nhận sau 3-5s |
| **6** | **Ví vé & Check-in QR** | Hiển thị cuống vé với mã QR tĩnh (`qrCodeToken`) được sinh lúc cấp vé | Mã Dynamic QR xoay vòng TOTP với TTL lấy từ server (§5.5) | Phase 1: `order-service` items<br>Phase 2: `GET /api/v1/tickets/{id}/dynamic-qr` | Phase 1: Sẵn sàng<br>Phase 2: 6B Ticket Service deploy | R1: Quét QR tĩnh check-in thành công. R2: QR xoay vòng đúng TTL, quét 1 lần vô hiệu |
| **7** | **Chế độ Ngoại tuyến (Offline)** | Xem thông tin cuống vé đã cache, hiển thị nhãn *"Chưa xác minh trực tuyến"* | Xem cuống vé đã cache; cấm check-in bằng receipt offline | Caching cục bộ `AsyncStorage` | Sẵn sàng ngay từ Chặng 4 | Ngắt Internet mở app vẫn xem được danh sách vé và thông tin cuống vé an toàn |
| **8** | **Kênh Chat & Trợ lý AI** | Chỉ đưa vào R1 khi có contract, backend conversation/authorization và Gateway route được kiểm thử | RAG tra cứu vé, đa ngôn ngữ khi dependency sẵn sàng | `chat-service`, `ai-service`; transport và URL cụ thể phải khóa tại Chặng 0 | Route Gateway riêng lẻ không đủ điều kiện mở tính năng | Gửi nhận thật, lịch sử chuẩn ở Chat Service, không rò dữ liệu vé; nếu chưa đạt, hoãn công khai |

### Cổng release và trách nhiệm tích hợp

- Chỉ bắt đầu tính năng Workstream B sau khi xác nhận điều kiện migration tại §2. Chặng 0 ghi bằng chứng, commit backend và người chịu trách nhiệm tích hợp; không suy luận hoàn tất migration từ việc có skeleton.
- R1 gồm Chặng 0–5 theo contract hiện tại. Push, VIP, Human Chat và AI trong Chặng 6 có cổng riêng: owner Mobile + service owner xác nhận contract, quyền truy cập, dependency và E2E. Chưa đạt thì đánh dấu deferred, ẩn entry chưa dùng được và công bố trong release notes; không dùng mock để nghiệm thu.
- R2 mở reservation/order mới, quota cá nhân và Dynamic QR khi các contract tương ứng được backend triển khai và kiểm thử. Quản lý capability theo bản build/config công khai đã kiểm chứng; không chọn release bằng cách đoán field từ một response lỗi.
- Owner chức năng: Mobile chịu UI/cache/adapter; Auth chịu session; Event chịu catalog/lịch trình/invitation/review; Ticket chịu inventory/reservation/QR/check-in; Order điều phối mua vé; Payment chịu trạng thái tiền; Notification chịu push; Chat/AI chịu hội thoại và truy xuất có quyền. Chặng 0 gán người phụ trách thực tế cho từng owner trước khi triển khai.
- Trần cá nhân R2 đếm theo hạng vé/người/sự kiện và policy backend, không cộng đơn PENDING. Quota UI chỉ là giới hạn mềm; backend quyết định cuối cùng, kể cả khi mua đồng thời hoặc tồn kho projection bị trễ.

---

## II. MÁY TRẠNG THÁI ĐƠN HÀNG & BẢNG ÁNH XẠ HỢP ĐỒNG (ORDER STATE MACHINE)

Thay vì cam kết mù quáng "giữ nguyên 100% UI", hệ thống áp dụng **Máy trạng thái Đơn hàng UI (`UIOrderStatus`)** toàn diện. Lớp Adapter tại Chặng 0 chịu trách nhiệm ánh xạ trạng thái của cả Backend Release 1 (Registration) và Backend Release 2 (Order 6B) sang máy trạng thái này:

```text
               ┌───────────────────────┐
               │    PENDING_PAYMENT    │ ◄─── Đơn có phí đang chờ chuyển khoản
               └───────────┬───────────┘
                           │
       ┌───────────────────┼───────────────────┐
       ▼                   ▼                   ▼
┌──────────────┐   ┌───────────────┐   ┌───────────────────────────┐
│  CANCELLED   │   │    EXPIRED    │   │  AWAITING_RECONCILIATION  │
│ (Người hủy)  │   │(Hết 30p giữ vé│   │(Timeout/Nghi vấn lệch tiền│
└──────────────┘   │đã đối soát SV)│   │  chờ hệ thống hậu kiểm)   │
                   └───────────────┘   └─────────────┬─────────────┘
                                                     │
                                       (Xác nhận đủ) │
                                                     ▼
                                       ┌───────────────────────────┐
                                       │      ISSUING_TICKETS      │ ◄── Vé 0đ hoặc
                                       │ (Đã nhận tiền, đang cấp vé)│     đã thanh toán
                                       └─────────────┬─────────────┘
                                                     │
                                                     ▼
                                       ┌───────────────────────────┐
                                       │           PAID            │
                                       │  (Vé sẵn sàng trong ví)   │
                                       └───────────────────────────┘
```

### Bảng Ánh xạ Trạng thái (Backend Status $\rightarrow$ UI State):

| Trạng thái UI (`UIOrderStatus`) | Ý nghĩa trên Giao diện Mobile | Mapping Backend Release 1 (Registration) | Mapping Backend Release 2 (Order 6B §5.3) | Hành vi UI tương ứng |
|---|---|---|---|---|
| **`CREATING_ORDER`** | Đơn đang được chuẩn bị | Chỉ là trạng thái thao tác cục bộ, không khẳng định đã tạo đơn | Order `PENDING`; `RESERVED` chỉ chuyển sang chờ tiền khi đã có payment intent hợp lệ | Không tự hiện QR hoặc khuyến khích thanh toán khi chưa có paymentInfo hợp lệ. |
| **`PENDING_PAYMENT`** | Đang chờ thanh toán | `PENDING` và payment link còn dùng được | `PAYMENT_PENDING`, hoặc `RESERVED` kèm payment intent hợp lệ theo contract đã khóa | Hiện paymentInfo nếu đủ trường; polling hữu hạn; lỗi lấy link có nút thử lại cùng đơn. |
| **`ISSUING_TICKETS`** | Đã nhận thanh toán — đang khởi tạo vé | `status === 'CONFIRMED'` nhưng mảng `tickets` chưa có mã vé hợp lệ | `status === 'PAID'` nhưng Ticket Service chưa hoàn tất phát hành vé (§17.1) | Hiển thị biểu tượng loading với nhãn *"Đã nhận thanh toán — đang khởi tạo vé điện tử..."*, polling 2s/lần với giới hạn tối đa. |
| **`PAID`** | Đơn đã xác nhận và vé đã được cấp | `CONFIRMED` và đã nhận đủ vé theo số lượng đặt | `PAID` và fulfillment hoàn tất | Chỉ vé ACTIVE được mở QR check-in; USED/CANCELLED/REFUNDED không mở credential. Mã vé tồn tại một mình không đủ chứng minh sẵn sàng. |
| **`CANCELLED`** | Đơn đã hủy chủ động | `status === 'CANCELLED'` | `status === 'CANCELLED'` | Ẩn mã thanh toán, hiển thị lý do hủy, nút quay về khám phá sự kiện. |
| **`EXPIRED`** | Đơn đã hết hạn giữ chỗ | Chỉ khi server cung cấp lý do hết hạn rõ ràng; CANCELLED không có lý do vẫn map CANCELLED | Order `EXPIRED` | Khóa paymentInfo cũ; không tự suy luận từ đồng hồ client. |
| **`REFUNDED`** | Đơn đã hoàn tiền | Registration `REFUNDED` | Order `REFUNDED` | Hiện thông tin hoàn tiền theo dữ liệu server; không hiển thị QR check-in. |
| **`AWAITING_RECONCILIATION`** | Chưa xác định được kết quả thanh toán | Hết hạn link nhưng đơn còn PENDING, hoặc người dùng báo đã trả tiền mà chưa có xác nhận | Payment `UNKNOWN/PENDING_RECONCILIATION` theo §7.1 nếu contract Gateway có trả trường này; không tự thêm trạng thái vào Order | Hiện "Chưa có xác nhận thanh toán. Không chuyển lại nếu bạn đã trả tiền. Bấm Kiểm tra lại hoặc mở lại ứng dụng để cập nhật." Không khẳng định server đã mở hồ sơ tra soát. |

**Quy tắc mapper bắt buộc:** trạng thái terminal từ server ưu tiên hơn countdown hoặc trạng thái cục bộ. REFUNDED/CANCELLED/EXPIRED không được ghi đè bởi response polling cũ. Lỗi mạng là trạng thái tải dữ liệu, không tự đổi Order sang đã trả tiền hoặc hết hạn. Enum chưa biết phải hiện "Chưa xác định trạng thái", khóa thao tác thanh toán/QR và lưu correlation ID đã bỏ dữ liệu nhạy cảm để hỗ trợ, không crash hoặc mặc định thành công. Sơ đồ phía trên chỉ minh họa, bảng mapping và quy tắc này là đặc tả đầy đủ. R2 chốt thêm Ticket ISSUED/TRANSFERRED/EXPIRED; không coi mọi Ticket trong đơn PAID đều check-in được. Vé miễn phí vẫn kiểm tra xác nhận/fulfillment từ server trước khi hiển thị vé sẵn sàng.

---

## III. QUẢN LÝ PHIÊN MOBILE & CHIẾN LƯỢC BẢO TOÀN DỮ LIỆU NGOẠI TUYẾN

Để giải quyết triệt để rủi ro mất quyền xem vé offline khi mạng chập chờn tại cổng sự kiện, hệ thống phân định rõ **3 cơ chế xử lý lỗi phiên (Session Handling Policies)**:

### 1. Phân loại Lỗi & Nguyên tắc Xử lý Phiên
1. **Refresh endpoint từ chối token đã xác minh (401, hoặc mã lỗi chuyên biệt đã khóa trong contract)**:
   * **Nguyên nhân**: Refresh token đã bị thu hồi trên server hoặc đã hết hạn vĩnh viễn.
   * **Hành vi**: Kết thúc phiên làm việc ngay lập tức. Xóa sạch `accessToken` và `refreshToken` trong `SecureStore`. Điều hướng người dùng về màn hình Đăng nhập kèm thông báo *"Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại"*.
2. **Lỗi Mạng hoặc Server Tạm thời (Network Error / Timeout / HTTP 5xx Gateway Unavailable)**:
   * **Nguyên nhân**: Thiết bị rớt mạng, sóng yếu tại concert, hoặc Gateway quá tải tạm thời.
   * **Hành vi**: **TUYỆT ĐỐI KHÔNG HỦY PHIÊN, KHÔNG XÓA DỮ LIỆU CỤC BỘ**. App tự động chuyển sang chế độ Ngoại tuyến (Offline Mode), giữ nguyên session và cho phép người dùng mở xem danh sách vé đã lưu an toàn trong `AsyncStorage`.
3. **Đăng xuất Chủ động (User Logout)**:
   * **Hành vi**:
      - Đánh dấu phiên đang đóng, tăng `sessionGeneration`, ngăn request mới và hủy request đang chạy bằng AbortController. Mọi callback trước khi ghi token/cache phải kiểm tra generation và accountId; abort một mình không ngăn callback đã hoàn tất.
      - Gửi `POST /api/v1/auth/logout` bằng access token còn hợp lệ qua request riêng không dùng signal vừa hủy. Nếu access token hết hạn và còn online, refresh có giới hạn để revoke; nếu không thể, chỉ xác nhận đã logout cục bộ, không tuyên bố đã revoke server.
     - Dọn sạch `SecureStore` (tokens) VÀ dọn sạch `AsyncStorage` (cache vé, profile) **kể cả khi cuộc gọi API logout thất bại**.

### 2. Nguyên tắc An toàn cho Network Interceptor (`apiClient.ts`)
* **Loại trừ vòng lặp vô tận (Exclusion List)**: Dùng allowlist request nghiệp vụ được refresh. Login, Google login, register, refresh, verify-otp, resend-otp và reset/forgot password không tự refresh khi lỗi 401. Đường dẫn OTP hiện tại là `/api/v1/auth/verify-otp` và `/api/v1/auth/resend-otp`, không phải `/auth/otp/*`.
* **Giới hạn số lần phát lại (Max Retry Bound)**: Mỗi request nghiệp vụ sau khi được làm mới token chỉ được phép phát lại (replay) **duy nhất 1 lần** (`_retryCount <= 1`). Nếu request phát lại vẫn thất bại, trả lỗi trực tiếp về UI, tuyệt đối không lặp lại chu kỳ refresh để chống bão request (Request Storming).
* **Single-Flight Refresh Mutex**: Áp dụng cờ khóa `isRefreshing` và hàng đợi `failedQueue` để đảm bảo 10 request đồng thời hết hạn token chỉ kích hoạt duy nhất 1 cuộc gọi refresh token lên server.

* HTTP 403 từ API nghiệp vụ là lỗi quyền, không tự logout. Với 429, tôn trọng Retry-After và giữ phiên; 5xx/timeout chỉ đánh dấu tạm không đồng bộ. Refresh body có thể không có user; không ghi đè profile đã biết bằng null.
* Cache được phân vùng theo accountId, schemaVersion và lastSyncedAt. Token chỉ ở SecureStore; snapshot có credential QR tĩnh R1 phải mã hóa bằng khóa thiết bị lưu trong SecureStore hoặc chỉ cache thông tin không có credential. AsyncStorage tự nó không phải kho mã hóa. Không lưu dynamic credential/secret vào snapshot R2. Đổi tài khoản/logout xóa cache và khóa tương ứng; không được hiện cache tài khoản trước.

---

## IV. CHÍNH SÁCH SAFE OFFLINE PASS & RANH GIỚI DYNAMIC QR

Căn cứ nghiêm ngặt theo Workstream B §5.5, chính sách xem vé ngoại tuyến được chuẩn hóa như sau:

### 1. Nhãn Cảnh báo & Hiển thị Giao diện Offline
* Tuyệt đối **không hiển thị nhãn "Vé hợp lệ"** khi thiết bị đang ở chế độ ngoại tuyến, vì bản sao lưu cục bộ không thể chứng minh trạng thái thời gian thực (vé có thể đã bị ban tổ chức hủy, hoàn tiền hoặc check-in trên thiết bị khác).
* Giao diện Offline bắt buộc hiển thị thanh thông báo màu vàng:
  > **"Thông tin vé đã lưu — Chưa xác minh trạng thái trực tuyến"**
* Người dùng vẫn xem được đầy đủ: Tên sự kiện, thời gian, địa điểm, hạng vé, tên người tham dự và mã số vé (Ticket Code).

### 2. Ranh giới Check-in: Release 1 vs. Release 2
* **Trong Release 1 (Mô hình QR Tĩnh As-Is)**:
  * Vé được cấp đi kèm một chuỗi mã tĩnh (`qrCodeToken`) sinh từ server.
  * Khi offline: App hiển thị mã QR tĩnh này làm cuống vé dự phòng (Fallback Receipt). Máy quét tại cổng có thể quét mã này nếu ban tổ chức chấp nhận kiểm tra cơ chế tĩnh.
* **Trong Release 2 (Mô hình Dynamic QR To-Be theo Workstream B §5.5)**:
  * Khi Online: App gọi `GET /api/v1/tickets/{id}/dynamic-qr` để nhận mã Dynamic QR. **Thời hạn refresh mã được lấy trực tiếp từ thuộc tính `ttlSeconds` hoặc `expiresAt` do API trả về**, tự động refresh trước khi hết hạn 5 giây (tuyệt đối không hardcode cứng 30 giây).
  * Khi Offline: App **chỉ hiển thị cuống vé dạng thông tin chứng nhận mua vé (Receipt Snapshot), KHÔNG hiển thị Dynamic QR credential**. Mã này không được chấp nhận làm mã check-in hợp lệ nếu không có kết nối trực tuyến hoặc không có giải pháp chữ ký offline bất đối xứng chuyên dụng được thống nhất với Ticket Service.

---

## V. LUỒNG THANH TOÁN, POLLING CÓ KIỂM SOÁT & XỬ LÝ ĐỐI SOÁT CHƯA KẾT LUẬN

### 1. Thuật toán Polling có Kiểm soát (Bounded Exponential Polling)
Để tránh làm kiệt quệ tài nguyên server và pin điện thoại khi người dùng mở màn hình thanh toán hoặc chờ cấp vé:
* **Tần số**: Thành công nhưng chưa terminal: 2.5 giây/lần. Timeout/5xx: backoff 2.5 → 5 → 10 → tối đa 30 giây, có jitter; 429 theo Retry-After. Không tạo request chồng lên request chưa kết thúc; dừng khi rời màn hình.
* **Giới hạn**: Mỗi phiên màn hình tối đa 120 request và tối đa 5 phút elapsed, dừng khi chạm giới hạn nào trước. Không khẳng định 120 request luôn bằng 5 phút khi có backoff. Hiện nút "Kiểm tra lại trạng thái"; nút này không tạo đơn/payment mới. Chờ cấp vé dùng cùng giới hạn và endpoint trạng thái của release tương ứng.
* **Phản ứng theo vòng đời ứng dụng (AppState Lifecycle)**:
  - Khi người dùng gập app xuống background (`AppState === 'background'`): Tạm dừng ngay lập tức việc polling để tiết kiệm pin.
  - Khi người dùng mở lại app (`AppState === 'active'`): Kích hoạt ngay 1 request kiểm tra trạng thái tức thì và khôi phục chu kỳ polling nếu đơn vẫn đang chờ.

### 2. Xử lý Đồng hồ Đếm ngược 30 Phút & Hết hạn Đơn hàng
* Đồng hồ countdown trên Mobile là **Advisory UX**, hiển thị dựa trên giá trị Unix timestamp `expiredAt` nhận từ `PaymentAuthorizationResponse`.
* Khi đồng hồ chạm mốc `00:00`:
  1. Tạm dừng polling.
  2. Gửi request đối soát chốt: `GET /api/v1/attendee/registrations/{id}`.
  3. Nếu server trả `CONFIRMED` (R1) hoặc `PAID` (R2), chuyển ISSUING_TICKETS hoặc PAID theo fulfillment. REFUNDED/CANCELLED/EXPIRED map đúng trạng thái/lý do server; không gộp CANCELLED thành EXPIRED. Lỗi đối soát giữ kết quả chưa xác định, không kết luận hết hạn.
  4. Nếu server vẫn đang trả về `PENDING` (ví dụ do sai lệch đồng hồ thiết bị hoặc hệ thống đang chờ webhook) $\rightarrow$ Chuyển UI sang trạng thái **`AWAITING_RECONCILIATION`**:
     > *"Chưa nhận được xác nhận thanh toán. Nếu đã chuyển khoản, không thanh toán lại. Bấm Kiểm tra lại hoặc mở lại ứng dụng để cập nhật; liên hệ hỗ trợ nếu trạng thái chưa thay đổi."*

* AWAITING_RECONCILIATION không polling liên tục ở R1: cung cấp kiểm tra thủ công và kiểm tra một lần khi app resume/mở lại đơn. Nếu push đã qua cổng riêng, nhận thông báo sẽ kích hoạt một request xác minh; payload push không tự đánh dấu PAID. Lưu orderId cùng accountId để phục hồi sau khi tắt app. R2 chỉ hứa cập nhật realtime sau khi kênh tương ứng được nghiệm thu.
* Payment link expiredAt và thời hạn Order/reservation là hai dữ kiện khác nhau; không coi link hết hạn là server đã nhả kho. R2 dùng expiresAt của Order/reservation để hiển thị giữ chỗ, expiredAt payment chỉ điều khiển link. Resume phải kiểm tra trạng thái đơn trước khi lấy lại link; không render lại link cũ khi đơn đã terminal. Không tự tạo đơn mới để lấy QR.

### 3. Hợp đồng Luồng Chuyển thiếu tiền (Underpaid / Amount Mismatch)
* **Hiện trạng Backend**: Khi người dùng chuyển thiếu tiền, cổng PayOS ghi nhận giao dịch không đủ định mức, backend hiện tại giữ đơn ở trạng thái `PENDING` hoặc chuyển sang đối soát nội bộ.
* **Quy tắc hiển thị của Mobile**:
  - Không tự ý phán đoán người dùng chuyển thiếu tiền nếu endpoint Gateway chưa trả về mã lỗi hoặc trạng thái chuyên biệt.
  - Nếu link hết hạn mà đơn còn PENDING, hướng dẫn kiểm tra lại hoặc liên hệ hỗ trợ kèm orderNumber và mã PayOS nếu có; không tự kết luận thiếu tiền hoặc hướng dẫn chuyển bổ sung.

---

## VI. BẢNG DANH MỤC API ENDPOINTS, VERSION & CONTRACT DEPENDENCY

Bảng dưới đây thống nhất toàn bộ các API Endpoints đi qua API Gateway (`/api/v1/*`), đối chiếu chính xác theo hiện trạng mã nguồn Backend và tài liệu Workstream B §5.6:

| # | Endpoint qua API Gateway | Method | Service sở hữu | Vai trò nghiệp vụ | Áp dụng | Trạng thái Contract | Điều kiện sẵn sàng của Backend |
|:---:|---|:---:|---|---|:---:|:---:|---|
| **1** | `/api/v1/auth/login` | POST | `auth-service` | Đăng nhập hệ thống (nhận `X-Client-Platform: mobile`) | Release 1 & 2 | **Cần pin schema và smoke test** | Cần smoke test tại Chặng 0 |
| **2** | `/api/v1/auth/refresh` | POST | `auth-service` | Xoay vòng Access/Refresh Token (nhận body `{ refreshToken }`) | Release 1 & 2 | **Cần pin schema và smoke test** | Cần smoke test tại Chặng 0 |
| **3** | `/api/v1/auth/logout` | POST | `auth-service` | Thu hồi session trên Redis/Database | Release 1 & 2 | **Cần pin schema và smoke test** | Cần smoke test tại Chặng 0 |
| **4** | `/api/v1/auth/register` | POST | `auth-service` | Đăng ký tài khoản (ép cứng `role: ATTENDEE`) | Release 1 & 2 | **Cần pin schema và smoke test** | Cần smoke test tại Chặng 0 |
| **5** | `/api/v1/auth/verify-otp` | POST | `auth-service` | Xác thực OTP kích hoạt tài khoản | Release 1 & 2 | Source-confirmed | Phải qua smoke test Gateway và schema pin ở Chặng 0 |
| **6** | `/api/v1/events` | GET | `event-service` | Danh sách sự kiện mở bán (Feed/Search) | Release 1 & 2 | **Cần pin schema và smoke test** | Cần smoke test tại Chặng 0 |
| **7** | `/api/v1/events/{id}` | GET | `event-service` | Chi tiết sự kiện & danh sách hạng vé (`event.ticketTypes`) | Release 1 & 2 | **Cần pin schema và smoke test** | Cần smoke test tại Chặng 0 |
| **8** | `/api/v1/events/{id}/registrations/register` | POST | `order-service` | Tạo đơn đăng ký vé As-Is (gửi header `Idempotency-Key`) | **Release 1** | **Cần pin schema và smoke test** | Cần smoke test tại Chặng 0 |
| **9** | `/api/v1/attendee/registrations/{id}/payment-link` | POST | `order-service` | Lấy link thanh toán VietQR PayOS thật | **Release 1** | **Cần pin schema và smoke test** | Cần smoke test tại Chặng 0 |
| **10**| `/api/v1/attendee/registrations` | GET | `order-service` | Danh sách vé/đơn hàng của tôi (Ví vé) | **Release 1** | **Cần pin schema và smoke test** | Cần smoke test tại Chặng 0 |
| **11**| `/api/v1/attendee/registrations/{id}` | GET | `order-service` | Chi tiết đơn hàng & trạng thái polling thanh toán | **Release 1** | **Cần pin schema và smoke test** | Cần smoke test tại Chặng 0 |
| **12**| `/api/v1/ticket-reservations` | POST | `ticket-service` | Sở hữu reservation/inventory; Order chỉ điều phối | **Release 2** | *Proposed - Workstream B* | Backend triển khai Nhóm 6B (§5.2) |
| **13**| `/api/v1/ticket-reservations/{id}` | DELETE | `ticket-service` | Hủy reservation qua service sở hữu inventory | **Release 2** | *Proposed - Workstream B* | Backend triển khai Nhóm 6B (§5.2) |
| **14**| `/api/v1/orders` | POST | `order-service` | Chuyển đổi Reservation thành Order (§5.6) | **Release 2** | *Proposed - Workstream B* | Backend triển khai Nhóm 6B (§5.3) |
| **15**| `/api/v1/orders/{id}/pay` | POST | `order-service` | Yêu cầu thanh toán đơn hàng (§5.6) | **Release 2** | *Proposed - Workstream B* | Backend triển khai Nhóm 6B (§5.6) |
| **16**| `/api/v1/tickets/{id}/dynamic-qr` | GET | `ticket-service`| Lấy Dynamic QR token xoay vòng kèm TTL (§5.5, §5.6) | **Release 2** | *Proposed - Workstream B* | Backend triển khai Nhóm 6B (§5.5) |
| **17**| `/api/v1/notifications` | GET | `notification-service` | Danh sách thông báo đẩy của người dùng | Release 1 & 2 | **Cần pin schema và smoke test** | Cần smoke test tại Chặng 0 |
| **18**| `/api/v1/attendee/reviews` | POST | `event-service` | Gửi đánh giá sao & nhận xét sau sự kiện | Release 1 & 2 | **Cần pin schema và smoke test** | Cần smoke test tại Chặng 0 |
| **19**| `/ws/chat` | WS | `chat-service` | Kênh WebSocket chat thời gian thực với BTC (§11) | Release 1 & 2 | Cần route Gateway | Gateway cấu hình định tuyến WebSocket |

**Quy tắc freeze:** trạng thái Frozen là mục tiêu sau kiểm chứng, không phải bằng chứng runtime. Chặng 0 phải pin commit/OpenAPI hash và lưu smoke/contract test qua Gateway trước khi ghi Frozen; chưa có bằng chứng ghi Source-confirmed hoặc Proposed. Không tự chọn endpoint chỉ vì được viết trong tài liệu. `/ws/chat` là đề xuất transport, phải xác nhận path, protocol, handshake auth và conversation authorization; route không thay thế backend chat hoạt động.

**Các contract phải bổ sung vào registry trước khi mở tính năng:** resend OTP (POST `/api/v1/auth/resend-otp?email=...` theo source hiện tại), forgot/reset password, profile/change-password, Google OAuth R2, favorites, featured/search/filter/pagination, schedule/timeline, reviewable, notification read/device token/preference, invitation preview/accept. Owner service tương ứng cung cấp URL/schema/error/role; không tự đặt endpoint rồi gắn Frozen. R1 cancel dùng POST `/api/v1/events/{eventId}/registrations/{registrationId}/cancel`; R2 bổ sung GET `/api/v1/orders/{id}`, POST `/api/v1/orders/{id}/cancel`, GET `/api/v1/users/me/tickets`, GET `/api/v1/tickets/{id}` theo §5.6, hiện Proposed. Request và response DTO R2 khác R1, adapter không được gửi ngược UIOrder thành command DTO.

R2 Chặng 0 chốt Order tạo trước rồi reserve nội bộ hay client tạo reservation trước; phải có sequence và compensation khi reserve/pay thất bại. Không để client và Order cùng giữ kho hai lần. Tiền, phí/discount và giá cuối lấy từ snapshot server; coupon R1 chưa hỗ trợ thì không có ô nhập/không gửi mã dù DTO có field.

---

## VII. RANH GIỚI PHẠM VI & BẢNG CÔNG BỐ CÁC PHẦN HOÃN (DEFERRED SCOPE)

Căn cứ nghiêm ngặt theo Workstream B §16 và §23:

### 1. Phân định Vai trò: Mobile App vs. Scanner Check-in (§16)
* **Attendee Mobile App (`prestige-planner-mobile`)**: Phục vụ độc quyền người tham dự (`Role: ATTENDEE`). Cung cấp ví vé cá nhân, xuất mã QR check-in, nhận thông báo đẩy và hỏi đáp trợ lý AI.
* **Organizer / Staff QR Scanner**: Chức năng máy quét soát vé tại cửa thuộc về **Ứng dụng Web / App chuyên dụng của Ban tổ chức và Nhân viên (Staff)**. Attendee Mobile từ chối đăng nhập với các tài khoản có role `ORGANIZER` và `ADMIN`.

### 2. Bảng Công bố các Tính năng Hoãn (Deferred Scope Matrix)

| STT | Tính năng hoãn (Deferred Feature) | Lý do kiến trúc & Phạm vi Workstream B | Kế hoạch dự kiến |
|:---:|---|---|---|
| **1** | Chọn ghế ngồi trực quan trên Sơ đồ SVG phức tạp | Theo Workstream B, module Sơ đồ địa điểm & Ghế ngồi thuộc trách nhiệm của **Event Service** (không cần lập Venue Service mới). Tuy nhiên trong Release 1, hệ thống tập trung bán vé theo Hạng vé (Tiered Quota). | Release 3 (Khi Event Service hoàn thành sơ đồ ghế) |
| **2** | Livestream Video trực tiếp trong App (Online/Hybrid) | Yêu cầu hạ tầng WebRTC/RTMP media server chuyên biệt nằm ngoài phạm vi khóa luận Workstream B. | Tích hợp Deep-link mở ứng dụng ngoài (Zoom/YouTube/Meet) |
| **3** | Sang nhượng vé chợ đen / Chuyển nhượng vé P2P | Nghiệp vụ chuyển nhượng vé thứ cấp yêu cầu định danh eKYC và Escrow phức tạp để chống vé giả. | Giai đoạn mở rộng sau tốt nghiệp |
| **4** | Đăng ký theo nhóm số lượng lớn (Group Corporate Booking) | Cần quy trình phê duyệt công nợ B2B và ký duyệt hợp đồng điện tử của Ban tổ chức. | Thực hiện trên Web Portal |

---

## VIII. HỢP ĐỒNG DỮ LIỆU & TYPESCRIPT INTERFACES CHUẨN HOÁ

```typescript
// ==========================================
// 1. BACKEND AS-IS DTO CONTRACTS (RELEASE 1)
// ==========================================

export interface TicketSelectionRequest {
  ticketTypeId: string;
  quantity: number;
}

export interface RegisterEventRequest {
  tickets: TicketSelectionRequest[];
  couponCode?: string;
  notes?: string;
}

export interface OrderTicketItemResponse {
  id: string;
  ticketCode: string;
  ticketTypeName: string;
  ticketPrice: number;
  status: 'ACTIVE' | 'USED' | 'CANCELLED' | 'REFUNDED' | 'PENDING';
  qrCodeToken?: string;
  qrImageUrl?: string;
  checkedInAt?: string;
}

export interface RegistrationDetailResponse {
  id: string;
  orderNumber?: string;
  eventId: string;
  eventTitle: string;
  eventStartDate: string;
  eventEndDate: string;
  eventVenue: string;
  eventCategory: string;
  eventBannerUrl?: string;
  attendeeId: string;
  attendeeName: string;
  attendeeEmail: string;
  status: 'PENDING' | 'CONFIRMED' | 'CANCELLED' | 'REFUNDED';
  totalAmount: number;
  discountAmount?: number;
  finalAmount: number;
  couponCode?: string;
  notes?: string;
  confirmedAt?: string;
  cancelledAt?: string;
  createdAt: string;
  tickets: OrderTicketItemResponse[];
  paymentUrl?: string;
  eventSlug?: string;
}

export interface PaymentAuthorizationResponse {
  paymentId?: string;
  status: string;
  paymentUrl?: string;
  message?: string;
  qrCode?: string;         // Chuỗi mã QR VietQR từ PayOS
  accountNumber?: string;  // Số tài khoản ngân hàng thụ hưởng
  accountName?: string;    // Tên chủ tài khoản thụ hưởng
  bin?: string;            // Mã định danh ngân hàng (BIN)
  amount?: number;         // Số tiền cần thanh toán
  description?: string;    // Nội dung chuyển khoản
  orderCode?: number;      // Mã đơn hàng PayOS
  expiredAt?: number;      // Unix timestamp tính bằng giây (PayOS TTL)
}

// ==========================================
// 2. BACKEND TARGET CONTRACTS (RELEASE 2 - §5.5, §5.6)
// ==========================================

export interface DynamicQrResponse {
  ticketId: string;
  qrToken: string;
  ttlSeconds: number;       // Thời hạn hiệu lực của token tính bằng giây (ví dụ: 30)
  expiresAt: string;        // Thời điểm hết hạn ISO 8601
}

// ==========================================
// 3. MOBILE UI DOMAIN MODEL (CLEAN ARCHITECTURE)
// ==========================================

export type UIOrderStatus = 
  | 'CREATING_ORDER'
  | 'PENDING_PAYMENT' 
  | 'ISSUING_TICKETS' 
  | 'PAID' 
  | 'CANCELLED' 
  | 'EXPIRED' 
  | 'REFUNDED'
  | 'AWAITING_RECONCILIATION';

export interface UIOrder {
  id: string;
  orderNumber?: string; // Mã hỗ trợ tra cứu đơn từ Order Service
  paymentOrderCode?: string; // Mã tham chiếu PayOS, chỉ có nếu provider trả
  eventId: string;
  eventTitle: string;
  eventDate: string;
  eventVenue: string;
  eventBanner?: string;
  status: UIOrderStatus;
  totalAmount: number;
  isFree: boolean;
  tickets: UITicket[];
  paymentInfo?: {
    accountNumber: string;
    accountName: string;
    bin: string;
    amount: number;
    description: string;
    qrPayload: string;
    expiresAtTimestamp: number; // Đã quy đổi ra mili-giây
  };
}

export interface UITicket {
  id: string;
  code: string;
  typeName: string;
  price: number;
  status: 'ACTIVE' | 'USED' | 'CANCELLED' | 'REFUNDED' | 'PENDING';
  qrToken?: string;
  isDynamic: boolean;
  ttlSeconds?: number;
  expiresAt?: string; // Expiry credential động, chỉ giữ trong memory khi online
  checkedInTime?: string;
}
```

---

## IX. LỘ TRÌNH 7 CHẶNG TRIỂN KHAI CHI TIẾT (MILESTONES 0 - 6)

```text
[CHẶNG 0] Khóa Hợp đồng API (Contract Freeze), Adapter Layer & Mock Suite
    ↓
[CHẶNG 1] Nền tảng Kỹ thuật, Secure Storage & Phân hệ Xác thực (Auth Stack)
    ↓
[CHẶNG 2] Bottom Navigation, Trang chủ Khám phá & Chi tiết Sự kiện
    ↓
[CHẶNG 3] Luồng Đặt vé & Thanh toán VietQR PayOS Đích thực
    ↓
[CHẶNG 4] Ví vé Cá nhân & Check-in QR (Phân định Online / Offline)
    ↓
[CHẶNG 5] Sự kiện Yêu thích, Đánh giá (Reviews) & Hồ sơ Cá nhân
    ↓
[CHẶNG 6] Push Notification, Thư mời VIP (Deep-link) & Trợ lý Chat AI
```

---

### CHẶNG 0: KHÓA HỢP ĐỒNG API (CONTRACT FREEZE), ADAPTER LAYER & MOCK SUITE

#### 1. Mục tiêu
Thống nhất 100% hợp đồng API giữa Mobile và Backend Gateway; triển khai Lớp Chuyển đổi Hợp đồng (Adapter Layer) để cô lập mã nguồn UI khỏi sự thay đổi Schema giữa Giai đoạn 6A và 6B; thiết lập bộ Mock Test Server phục vụ Unit Test tự động.

#### 2. Công việc thực hiện
- [x] Thiết lập bảng danh mục Endpoints, Headers và DTO Models độc lập trong thư mục `src/types/`.
- [x] Xây dựng mapper response DTO → UI model và command builder riêng cho từng release; không đảo ngược UIOrder để gửi command. Kiểm tra nullability/enum/runtime payload; phân biệt mã đơn Order và mã giao dịch PayOS.
- [x] Thiết lập bộ kiểm thử Contract Testing đối chiếu trực tiếp với file OpenAPI Schema chính thức của Backend.
- [x] Cấu hình biến môi trường `EXPO_PUBLIC_GATEWAY_URL` và cập nhật script bảo vệ `scripts/verify-boundary.mjs`.

#### 3. Cổng nghiệm thu (Definition of Done)
- [x] Lệnh `npm run typecheck` đạt 0 lỗi với hệ thống interface mới.
- [x] Bộ Mapper functions chuyển đổi chính xác mọi trạng thái, bao gồm cả `ISSUING_TICKETS` và `AWAITING_RECONCILIATION`.
- [x] Script kiểm tra rào chắn `scripts/verify-boundary.mjs` chạy PASS.

---

### CHẶNG 1: NỀN TẢNG KỸ THUẬT, SECURE STORAGE & PHÂN HỆ XÁC THỰC (AUTH STACK)

#### 1. Mục tiêu
Thiết lập toàn bộ hạ tầng bảo mật di động với `expo-secure-store`, quản lý phiên làm việc thông minh hỗ trợ bảo toàn dữ liệu ngoại tuyến, và hoàn chỉnh luồng định danh người dùng Attendee.

#### 2. Công việc thực hiện
- [x] Cài đặt các thư viện: `expo-secure-store`, `@react-native-async-storage/async-storage`, `react-native-svg`, `react-native-qrcode-svg`, `lucide-react-native`.
- [x] Xây dựng `src/services/apiClient.ts` tích hợp:
  - Tự động gắn header `X-Client-Platform: mobile`.
  - Header truy vết `X-Correlation-Id`.
  - Cơ chế **Single-Flight Refresh Mutex** bắt lỗi 401: Phân biệt rõ lỗi rớt mạng/timeout (giữ session) với lỗi server từ chối token (kết thúc phiên).
  - Giới hạn phát lại request tối đa 1 lần (`_retryCount <= 1`) để chống request storming.
  - Loại trừ các endpoint `/auth/*` khỏi chu kỳ tự động refresh.
- [x] Xây dựng `AuthContext`: Quản lý trạng thái xác thực, lưu token trong `SecureStore`, hỗ trợ `AbortController` hủy network requests khi người dùng ấn Đăng xuất.
- [x] Xây dựng 4 màn hình:
   - `app/(auth)/login.tsx`: R1 email/mật khẩu; Google 1-chạm chỉ R2 sau cổng OAuth, không hiện nút chưa hoạt động.
  - `app/(auth)/register.tsx`: Đăng ký tài khoản (ép cứng `role: ATTENDEE`).
  - `app/(auth)/verify-otp.tsx`: Nhập 6 số OTP với countdown 60s.
  - `app/(auth)/forgot-password.tsx`: Gửi OTP đặt lại mật khẩu mới.

#### 3. Cổng nghiệm thu (Definition of Done)
- [x] Đăng ký tài khoản $\rightarrow$ nhận email OTP $\rightarrow$ kích hoạt tài khoản thành công.
- [x] Đăng nhập nhận đủ `accessToken` và `refreshToken` trong JSON body.
- [x] Giả lập ngắt mạng khi refresh token: Ứng dụng không hủy phiên, không xóa cache vé, người dùng vẫn vào được ví vé offline.
- [x] Đăng xuất: Hủy toàn bộ request đang chạy, xóa sạch `SecureStore` và cache dữ liệu cục bộ.

---

### CHẶNG 2: BOTTOM NAVIGATION, TRANG CHỦ KHÁM PHÁ & CHI TIẾT SỰ KIỆN

#### 1. Mục tiêu
Xây dựng thanh điều hướng 4 Tab dưới đáy màn hình, Trang chủ Khám phá với các widget thông minh và Trang Chi tiết Sự kiện kết xuất trực tiếp hạng vé mở bán mà không gọi endpoint của Organizer.

#### 2. Công việc thực hiện
- [x] Cấu hình Bottom Tabs Navigator (`app/(tabs)/_layout.tsx`) với 4 Tab: Khám phá, Vé của tôi, Yêu thích, Tài khoản.
- [x] Xây dựng Trang chủ Khám phá (`app/(tabs)/index.tsx`):
  - Top bar định vị, chuông thông báo.
  - Ô tìm kiếm tức thời có debounce 300ms.
  - Banner lướt ngang sự kiện hot (`GET /api/v1/events/featured`).
  - Hàng icon danh mục sự kiện (Âm nhạc, Công nghệ, Thể thao...).
  - Thẻ nhắc nhở vé gần nhất (Quick Ticket Widget) nếu có sự kiện sắp bắt đầu trong 3 ngày.
  - Feed danh sách sự kiện mở bán hỗ trợ phân trang và Kéo để làm mới (Pull-to-refresh).
- [x] Xây dựng Màn hình Tìm kiếm nâng cao (`app/search.tsx`): Lọc theo ngày (`startDateFrom`/`startDateTo`), thành phố, thể loại (lọc theo giá vé công bố hoãn sang Release 3 do backend Event Service chưa hỗ trợ query param giá).
- [x] Xây dựng Màn hình Chi tiết Sự kiện (`app/events/[id].tsx`):
  - Banner khổ lớn, nút mở bản đồ dẫn đường ngoài.
  - Tab Lịch trình (Timeline & Diễn giả) định dạng chuẩn theo timezone sự kiện (`event.timezone`).
  - Bảng hiển thị hạng vé: Lấy trực tiếp từ thuộc tính `event.ticketTypes` của `GET /api/v1/events/{id}` (**tuyệt đối không gọi endpoint của Organizer**).
  - Nút Mua vé ngay ở thanh Sticky Bottom Bar kiểm tra toàn diện khả năng mua vé (deadline, kho vé) và nối vào route hợp lệ `app/booking/select-ticket.tsx`.

#### 3. Cổng nghiệm thu (Definition of Done)
- [x] Chuyển đổi tab mượt mà, phân trang tải trang kế tiếp (load more) kèm cơ chế chống race condition (AbortController + sequence tracking).
- [x] Chi tiết sự kiện hiển thị đúng dữ liệu thật từ Backend Docker qua Gateway; hiển thị "Xem giá vé" khi response chưa có giá và chỉ hiển thị "Miễn phí" khi giá thực tế là 0đ.
- [x] Thẻ nhắc vé (Quick Ticket Widget) chỉ hiển thị vé ACTIVE diễn ra trong vòng 3 ngày tới, sắp xếp sự kiện gần nhất trước, reset null khi không có vé phù hợp.
- [x] Bấm địa điểm mở đúng ứng dụng bản đồ của thiết bị (iOS `maps://`, Android `geo:`, fallback web Google Maps).

---

### CHẶNG 3: LUỒNG ĐẶT VÉ & THANH TOÁN VIETQR PAYOS ĐÍCH THỰC

#### 1. Mục tiêu
Hiện thực hóa chu trình mua vé an toàn tuyệt đối: Kiểm tra trần vé $\rightarrow$ Tạo đơn có `Idempotency-Key` $\rightarrow$ Lấy VietQR PayOS $\rightarrow$ Polling có kiểm soát $\rightarrow$ Xử lý chính xác vé miễn phí (0đ).

#### 2. Công việc thực hiện
- [x] Xây dựng Modal Chọn vé (`app/booking/select-ticket.tsx`):
  - Kiểm tra tồn kho thực tế và ràng buộc trần `maxPerOrder`.
  - Tích hợp điều kiện mở trần cá nhân `maxPerAttendee` khi Backend Group C sẵn sàng (Release 2).
  - Sinh UUID v4 làm `Idempotency-Key` gửi trong header của `POST /api/v1/events/{eventId}/registrations/register`.
  - Quy tắc Idempotency: Giữ nguyên key khi mạng lỗi retry lại; tạo key mới khi đổi số lượng/hạng vé.
- [x] Xử lý phân nhánh Thanh toán trong Service (`src/services/bookingService.ts`):
  - Gửi request `POST /api/v1/events/{eventId}/registrations/register` với payload `{ tickets: [{ ticketTypeId, quantity }] }`.
  - **Vé miễn phí (`finalAmount === 0`)**: Không gọi payment-link. Chỉ mở vé sẵn sàng sau xác nhận và fulfillment đủ; nếu chưa đủ, hiển thị ISSUING_TICKETS.
  - **Nếu `finalAmount > 0`**: Gọi `POST /api/v1/attendee/registrations/{id}/payment-link` để nhận thông tin PayOS thật (`expiredAt` dạng Unix timestamp tính bằng giây).
- [x] Xây dựng Màn hình Thanh toán VietQR (`app/booking/checkout.tsx`):
  - Render mã VietQR SVG sắc nét từ trường `qrCode` của PayOS.
  - Nút Copy 1-chạm (STK, Số tiền, Nội dung).
  - Nút Deep-link mở ứng dụng ngân hàng có sẵn trên máy.
  - Đồng hồ đếm ngược thời gian giữ chỗ (Advisory Timer dựa trên `expiredAt` Unix timestamp).
  - **Cơ chế Polling có kiểm soát**: Chu kỳ 2.5s, tạm dừng khi app xuống background, resume khi active, tối đa 120 lần. Ngay khi đơn chuyển `CONFIRMED` $\rightarrow$ chuyển sang trang kết quả.
  - Xử lý hết hạn 30 phút: Gọi server đối soát chốt; nếu server vẫn PENDING $\rightarrow$ chuyển trạng thái `AWAITING_RECONCILIATION`.
- [x] Xây dựng Màn hình Kết quả Đặt vé (`app/booking/result.tsx`):
  - Xử lý trường hợp trễ cấp vé (§17.1): Hiển thị trạng thái `ISSUING_TICKETS` (*"Đã nhận thanh toán — đang khởi tạo vé..."*) và polling ngắn trước khi mở cuống vé.

#### 3. Cổng nghiệm thu (Definition of Done)
- [x] Đặt vé gửi đúng header `Idempotency-Key` và cấu trúc body `tickets: [...]`.
- [x] Vé miễn phí không gọi payment-link; cấp vé chậm dùng ISSUING_TICKETS, không giả đã sẵn sàng.
- [x] Quét/chuyển khoản VietQR trong Sandbox $\rightarrow$ Màn hình tự động hoàn tất trong 3-5 giây.
- [x] App chuyển xuống background khi đang thanh toán: Không tiêu tốn tài nguyên polling; mở lại app tự động đối soát trạng thái tức thì.

---

### CHẶNG 4: VÍ VÉ CÁ NHÂN & CHECK-IN QR (PHÂN ĐỊNH ONLINE / OFFLINE)

#### 1. Mục tiêu
Xây dựng ví vé điện tử dạng cuống vé nghệ thuật (Ticket Stub), màn hình xuất mã QR check-in, và phân định minh bạch chế độ xem vé an toàn khi mất sóng mạng (Safe Offline Pass).

#### 2. Công việc thực hiện
- [x] Xây dựng Màn hình Vé của tôi (`app/(tabs)/tickets.tsx`):
  - Phân tách 2 Tab: *Sắp tới* & *Lịch sử*.
  - Thẻ cuống vé điện tử (Ticket Stub): Mã vé, tên sự kiện, thời gian, cửa vào.
  - Badge trạng thái: `ACTIVE`, `USED`, `PENDING`, `CANCELLED`.
  - Bộ lướt vé Carousel hỗ trợ các đơn hàng có nhiều vé.
  - Nút "Tiếp tục thanh toán" cho các đơn hàng đang ở trạng thái `PENDING_PAYMENT`.
- [x] Xây dựng Màn hình Check-in QR (`app/tickets/[id]/qr.tsx`):
  - **Release 1 (As-Is)**: Render mã QR tĩnh từ `qrCodeToken` do backend cấp.
  - **Release 2 (Dynamic QR §5.5)**: Gọi `GET /api/v1/tickets/{id}/dynamic-qr`, lấy `ttlSeconds` từ response làm chu kỳ tự động refresh mã QR (tự refresh trước 5 giây).
  - Tự động tăng sáng màn hình tối đa hỗ trợ máy quét cổng.
  - Vé đã quét (`USED`): Làm mờ mã QR, đóng dấu chìm lớn *"ĐÃ CHECK-IN"*.
- [x] Xây dựng Cơ chế Safe Offline Ticket Pass:
  - Tự động lưu snapshot danh sách vé hợp lệ vào `AsyncStorage` khi có mạng.
  - Khi mất sóng hoàn toàn (Offline / Flight Mode): Mở màn hình cuống vé kèm thanh thông báo màu vàng: **"Thông tin vé đã lưu — Chưa xác minh trạng thái trực tuyến"** (tuyệt đối không kết luận "Vé hợp lệ" khi offline).

#### 3. Cổng nghiệm thu (Definition of Done)
- [x] Vé hợp lệ hiển thị rõ ràng mã QR và thông tin sự kiện.
- [x] Vé đã quét chuyển trạng thái `USED` ngay lập tức khi load lại danh sách.
- [x] Bật chế độ máy bay ngắt mạng: Mở app vẫn xem được danh sách vé và thông tin cuống vé đã cache kèm nhãn cảnh báo offline chuẩn xác.

---

### CHẶNG 5: SỰ KIỆN YÊU THÍCH, ĐÁNH GIÁ (REVIEWS) & HỒ SƠ CÁ NHÂN

#### 1. Mục tiêu
Hoàn thiện các tính năng tương tác người dùng: Lưu sự kiện yêu thích, đánh giá trải nghiệm sau sự kiện, chỉnh sửa hồ sơ và đổi mật khẩu.

#### 2. Công việc thực hiện
- [x] Màn hình Sự kiện yêu thích (`app/(tabs)/favorites.tsx`): Danh sách sự kiện đã lưu, tìm kiếm nhanh, nút đặt vé ngay.
- [x] Màn hình Đánh giá Sự kiện (`app/reviews/[eventId].tsx`):
  - Lấy danh sách sự kiện đủ điều kiện đánh giá từ `GET /api/v1/attendee/reviews/reviewable`.
  - Bộ chấm sao trải nghiệm (1 đến 5 sao).
  - Ô nhập: *Điểm thích nhất* & *Góp ý cải thiện*.
  - Gửi đánh giá lên server qua `POST /api/v1/attendee/reviews`.
- [x] Phân hệ Quản lý Tài khoản (`app/(tabs)/profile.tsx`):
  - `app/profile/edit.tsx`: Cập nhật họ tên, số điện thoại, địa chỉ (hỗ trợ xóa trường bằng chuỗi rỗng và bảo vệ phiên khi logout).
  - `app/profile/change-password.tsx`: Đổi mật khẩu qua chuẩn OTP backend (`/auth/forgot-password` & `/auth/reset-password`).
  - `app/profile/support.tsx`: Trung tâm trợ giúp, chính sách hoàn vé & FAQ.
  - Nút Đăng xuất: Thu hồi phiên trên backend và dọn sạch dữ liệu cục bộ.

#### 3. Cổng nghiệm thu (Definition of Done)
- [x] Đánh giá gửi thành công và lưu vào database.
- [x] Đổi mật khẩu thành công và cập nhật phiên an toàn.

---

### CHẶNG 6: PUSH NOTIFICATION, THƯ MỜI VIP (DEEP-LINK) & TRỢ LÝ CHAT AI

#### 1. Mục tiêu
Hoàn tất các kênh giao tiếp thời gian thực: Quản lý vòng đời thông báo đẩy Push Notifications, tiếp nhận thư mời VIP qua liên kết sâu và tích hợp Trợ lý Trò chuyện AI giải đáp thông tin sự kiện.

#### 2. Công việc thực hiện
- [ ] Triển khai Vòng đời Push Notifications thiết bị (`expo-notifications`):
  - [ ] *(Deferred: Chờ backend notification-service bổ sung hạ tầng đăng ký device token FCM/APNS)*.
  - [x] Màn hình Hộp thư Thông báo in-app (`app/notifications.tsx`): Phân loại nhắc lịch sự kiện, cập nhật địa điểm, xác nhận vé; bảo vệ vòng đời phiên và rollback khi lỗi mạng.
- [x] Triển khai Deep-link Thư mời VIP (`app/invitations/[token].tsx`):
  - [x] Cấu hình URL scheme `prestigeplanner://invitations/{token}` và Universal Links HTTPS trong `app.json`.
  - [x] Xử lý Cold Start & giữ đích điều hướng `redirect` qua màn hình Đăng nhập.
  - [x] Tách biệt Xem trước (Preview qua `GET /api/v1/invitations/{token}`) và Xác nhận tham dự (chỉ gọi `accept` khi người dùng bấm nút).
  - [x] Phản ánh đúng trạng thái hệ thống: ghi nhận xác nhận lời mời thành công, không khẳng định sai là đã cấp vé vào ví vé.
- [x] Triển khai Kênh Trò chuyện với Ban tổ chức (`app/chat/[eventId].tsx`):
  - [x] Kết nối trực tiếp với backend `chat-service` qua Gateway (`/api/v1/chat`), phân loại theo chủ đề (`TICKET_INFO`, `EVENT_PROGRAM`, `REFUND_SUPPORT`, `OTHER`).
  - [x] Gửi nhận tin nhắn người thật giữa Người tham dự và Ban tổ chức, đồng bộ lịch sử hội thoại theo sequence.
  - [ ] *(Deferred: Trợ lý Ảo AI/LLM tự động trả lời hoãn sang Release 2 khi có backend ai-service thực tế; ẩn riêng entry AI)*.

#### 3. Cổng nghiệm thu (Definition of Done)
- [x] Bấm vào link thư mời VIP mở app, hiển thị xem trước thiệp mời danh dự và xác nhận tham dự thành công trên hệ thống.
- [x] Khung chat với Ban tổ chức kết nối qua `chat-service` Gateway, gửi nhận tin nhắn thật và hiển thị lịch sử hội thoại.
- [x] Hộp thư thông báo in-app phân loại đúng 4 type (`approval`, `reminder`, `update`, `location`), bảo vệ phiên và rollback khi mất mạng.
- [ ] *(Deferred) Nhận được Push Notification trên thiết bị thật khi backend phát thông báo (chờ hạ tầng FCM/APNS backend).*
- [ ] *(Deferred) Trợ lý AI trả lời tự động bằng LLM (hoãn sang Release 2).*

---

## X. MA TRẬN 22 MÀN HÌNH ĐẶC TẢ CHI TIẾT (SCREEN SPECIFICATIONS)

| STT | Tên màn hình | File Expo Router | Loại Screen | Chặng | Chức năng & Thành phần UI chi tiết |
|:---:|---|---|:---:|:---:|---|
| **1** | **Đăng nhập** | `app/(auth)/login.tsx` | Stack | Chặng 1 | Header mobile; R1 Email/Mật khẩu; Google chỉ R2 khi qua cổng OAuth; chính sách lưu phiên rõ ràng. |
| **2** | **Đăng ký** | `app/(auth)/register.tsx` | Stack | Chặng 1 | Form Họ tên, Email, Mật khẩu; **Cố định role = ATTENDEE**; Checkbox điều khoản. |
| **3** | **Xác thực OTP** | `app/(auth)/verify-otp.tsx` | Stack | Chặng 1 | 6 ô nhập mã OTP tự động focus; Đếm ngược cooldown 60s; Nút gửi lại mã OTP. |
| **4** | **Quên mật khẩu** | `app/(auth)/forgot-password.tsx` | Stack | Chặng 1 | Nhập email nhận OTP; Nhập mật khẩu mới và xác nhận mật khẩu mới. |
| **5** | **Khám phá (Trang chủ)** | `app/(tabs)/index.tsx` | Bottom Tab 1 | Chặng 2 | Header định vị & chuông thông báo; Search bar; Banner sự kiện hot; Category chips; Thẻ nhắc vé sắp tới; Feed sự kiện. |
| **6** | **Vé của tôi** | `app/(tabs)/tickets.tsx` | Bottom Tab 2 | Chặng 4 | 2 Tab: *Sắp tới* & *Lịch sử*; Thẻ cuống vé điện tử; Nút mở QR Check-in; Nút thanh toán vé pending; Nút hủy đơn. |
| **7** | **Sự kiện yêu thích** | `app/(tabs)/favorites.tsx` | Bottom Tab 3 | Chặng 5 | Danh sách các sự kiện đã thả tim; Tìm kiếm nhanh; Nút bỏ thích hoặc đặt vé ngay. |
| **8** | **Tài khoản cá nhân** | `app/(tabs)/profile.tsx` | Bottom Tab 4 | Chặng 5 | Thẻ tóm tắt hồ sơ (Avatar, tên, email); Menu chuyển tiếp: Hồ sơ, Đánh giá, Trợ lý AI & FAQ, Đổi mật khẩu, Đăng xuất. |
| **9** | **Chi tiết sự kiện** | `app/events/[id].tsx` | Stack | Chặng 2 | Banner khổ lớn; Ngày giờ; Địa điểm (bản đồ); Tab Giới thiệu; Tab Lịch trình (Timeline); Bảng giá vé preview từ `event.ticketTypes`. |
| **10**| **Tìm kiếm nâng cao** | `app/search.tsx` | Stack / Modal | Chặng 2 | Tìm kiếm theo từ khóa; Lọc khoảng ngày (Hôm nay, Tuần này); Lọc giá vé; Lọc Tỉnh/Thành phố. |
| **11**| **Chọn hạng vé** | `app/booking/select-ticket.tsx` | Stack / Sheet | Chặng 3 | Danh sách hạng vé; Tăng giảm số lượng; Ràng buộc trần `maxPerOrder` & `maxPerAttendee`; Gửi header `Idempotency-Key`. |
| **12**| **Thanh toán VietQR** | `app/booking/checkout.tsx` | Stack | Chặng 3 | Gọi endpoint `/payment-link`; Render mã VietQR SVG; Nút copy 1-chạm; Deep-link ngân hàng; Đếm ngược 30p; Polling có kiểm soát. |
| **13**| **Kết quả đặt vé** | `app/booking/result.tsx` | Stack | Chặng 3 | Thông báo thanh toán thành công; Xử lý trạng thái `ISSUING_TICKETS` và `AWAITING_RECONCILIATION`; Nút "Xem vé" hoặc "Về trang chủ". |
| **14**| **Chi tiết vé** | `app/tickets/[id]/index.tsx` | Stack | Chặng 4 | Chi tiết cuống vé (mã vé, hạng vé, người giữ, quy định vào cổng); Nút chia sẻ vé; Nút yêu cầu hoàn tiền. |
| **15**| **Màn hình Check-in QR** | `app/tickets/[id]/qr.tsx` | Modal / Stack | Chặng 4 | Dynamic QR (Online) tự refresh theo TTL; Tăng sáng tối đa; Safe Offline Pass có nhãn *"Chưa xác minh trực tuyến"*. |
| **16**| **Thông báo hệ thống** | `app/notifications.tsx` | Stack | Chặng 6 | Danh sách thông báo: Nhắc lịch 24h/2h trước sự kiện, Cập nhật đổi địa điểm, Thông báo vé sẵn sàng; Đánh dấu đã đọc. |
| **17**| **Thư mời VIP** | `app/invitations/[token].tsx` | Stack | Chặng 6 | Xử lý Deep-link `prestigeplanner://invitations/{token}`; Hiển thị thư mời danh dự; Nút "Xác nhận tham dự". |
| **18**| **Đánh giá sự kiện** | `app/reviews/[eventId].tsx` | Stack / Modal | Chặng 5 | Danh sách sự kiện đã tham gia; Đánh giá sao (1-5 sao); Ô nhập "Điểm thích nhất" & "Góp ý cải thiện"; Lịch sử đánh giá. |
| **19**| **Chat & Trợ lý AI** | `app/chat/[eventId].tsx` | Stack | Chặng 6 | Chat WebSocket với BTC hoặc hỏi đáp Trợ lý AI (sơ đồ bãi xe, giờ diễn, quy định hoàn vé) theo Plan §11, §16. |
| **20**| **Chỉnh sửa hồ sơ** | `app/profile/edit.tsx` | Stack | Chặng 5 | Form cập nhật thông tin cá nhân: Họ tên, Số điện thoại, Địa chỉ, Danh mục sự kiện yêu thích. |
| **21**| **Đổi mật khẩu** | `app/profile/change-password.tsx` | Stack | Chặng 5 | Form đổi mật khẩu: Mật khẩu hiện tại, Mật khẩu mới, Xác nhận mật khẩu mới. |
| **22**| **Trợ giúp & FAQ** | `app/profile/support.tsx` | Stack | Chặng 5 | Danh sách câu hỏi thường gặp (FAQ) cho người mua vé: Hướng dẫn thanh toán VietQR, chính sách hoàn vé, cách check-in. |

---

## XI. MA TRẬN XỬ LÝ NGOẠI LỆ & KỊCH BẢN BIÊN (EDGE CASES)

| Tình huống biên (Edge Case) | Nguyên nhân phát sinh | Giải pháp xử lý kỹ thuật trên Mobile App |
|---|---|---|
| **Mất kết nối mạng tại cổng** | Nghẽn mạng hoặc airplane mode. | Receipt có nhãn chưa xác minh; chỉ R1 hiện credential tĩnh đã cache an toàn. R2 không hiện credential offline. |
| **Thanh toán xong nhưng chưa cấp đủ vé** | Fulfillment bất đồng bộ. | ISSUING_TICKETS, polling theo giới hạn mục V; hết budget có kiểm tra lại và resume, không lặp vô hạn. |
| **Hết hạn thời gian giữ vé 30 phút trên màn hình Checkout** | Người dùng mở trang thanh toán nhưng quên không chuyển khoản. | Đồng hồ đếm ngược chạm mốc `00:00` $\rightarrow$ Dừng polling, gọi server đối soát trạng thái chốt; nếu server xác nhận hết hạn $\rightarrow$ chuyển trạng thái `EXPIRED`; nếu server vẫn PENDING $\rightarrow$ chuyển trạng thái `AWAITING_RECONCILIATION`. |
| **Access Token hết hạn đúng lúc đang thao tác thanh toán** | Phiên đăng nhập 15 phút vừa hết hạn giữa chừng. | Cơ chế **Single-Flight Refresh Interceptor**: Tự động giữ request thanh toán lại, gửi request lấy cặp token mới từ Refresh Token trong SecureStore, rồi phát lại request ban đầu trong suốt với người dùng (tối đa 1 lần). |
| **Rớt mạng khi đang refresh token** | Mạng chập chờn khi token vừa hết hạn. | Phân loại lỗi mạng: **Không hủy phiên, không xóa cache**, chuyển sang chế độ Ngoại tuyến, bảo toàn toàn bộ vé đã lưu trong máy. |
| **Người dùng click liên tục vào nút Mua vé** | Mạng chập chờn, người dùng bấm nút nhiều lần liên tiếp. | Gửi kèm header **`Idempotency-Key`** (UUID sinh từ lúc mở modal). Backend phát hiện request trùng lặp sẽ trả về đơn hàng hiện hữu mà không tạo đơn thứ hai. |
| **Mở ứng dụng từ liên kết ngoài (Deep Link Cold Start)** | Ứng dụng đang tắt hoàn toàn khi người dùng bấm vào link thư mời VIP hoặc link sự kiện. | Tích hợp `expo-linking`: Tạm dừng điều hướng đến khi `AuthContext` hoàn tất việc khôi phục session, sau đó mới đẩy màn hình mục tiêu vào Navigation Stack. |

---

## XII. KIỂM THỬ HỢP ĐỒNG THỰC TẾ, E2E TEST SUITE & CI/CD PIPELINE (§18, §19.3, §23)

Để tránh rủi ro "mock tự viết tự sai tự pass", hệ thống kiểm thử và CI/CD được thiết kế bám sát các tiêu chuẩn khắt khe tại Workstream B §18, §19.3 và §23:

### 1. Kiểm thử Hợp đồng Thực tế (Authoritative Contract Testing)
* **Kiểm tra Schema Tự động (Automated OpenAPI Spec Check)**:
  - Sử dụng công cụ `openapi-typescript` liên kết trực tiếp với file đặc tả OpenAPI JSON của Backend Microservices.
  - Script kiểm tra CI tự động so sánh TypeScript Interfaces trong `src/types/` với OpenAPI Schema của Backend; nếu Backend đổi tên trường hoặc kiểu dữ liệu mà Mobile chưa cập nhật, build sẽ bị chặn ngay lập tức.

### 2. Bộ 8 Kịch bản Kiểm thử Đầu cuối (E2E Test Suite - Maestro / Detox)
Theo Workstream B §18 và §23, R1 chạy Flow 1–7, R2 thêm Flow 8; regression theo release ở mục 5 là bắt buộc. Mọi flow dùng đúng adapter và endpoint của release:
1. **Flow 1: Xác thực & Tự động Xoay vòng Phiên**: Đăng nhập $\rightarrow$ Chờ token hết hạn $\rightarrow$ Gửi request nghiệp vụ $\rightarrow$ Interceptor tự động refresh thành công trong suốt.
2. **Flow 2: Vé miễn phí**: Tạo đơn, không gọi payment-link; chỉ hiện sẵn sàng sau xác nhận/fulfillment đủ. Kiểm tra thêm cấp vé chậm.
3. **Flow 3: Vé trả phí**: Idempotency-Key, payment-link, VietQR, webhook test có xác thực và polling hội tụ. Mục tiêu 3–5 giây tính từ backend xác nhận khi mạng khỏe; không assert cứng thời gian chuyển khoản provider.
4. **Flow 4: Mở lại Đơn hàng Đang chờ (Resume Checkout)**: Tạo đơn có phí $\rightarrow$ Thoát app $\rightarrow$ Mở lại tab "Vé của tôi" $\rightarrow$ Bấm "Tiếp tục thanh toán" $\rightarrow$ Khôi phục đúng mã QR và đồng hồ đếm ngược.
5. **Flow 5: Countdown hết giờ**: Đối soát server; phân biệt EXPIRED/CANCELLED/REFUNDED, thanh toán vừa thành công, còn PENDING và lỗi mạng. Không kết luận từ clock client.
6. **Flow 6: Cấp vé Bất đồng bộ (Async Fulfillment)**: Nhận thanh toán thành công nhưng mảng vé rỗng $\rightarrow$ Hiển thị `ISSUING_TICKETS` $\rightarrow$ Polling ngầm đến khi nhận đủ mã vé.
7. **Flow 7: Xem Vé Ngoại tuyến (Offline Mode)**: Nạp vé vào ví $\rightarrow$ Bật chế độ máy bay $\rightarrow$ Khởi động lại app $\rightarrow$ Mở cuống vé thành công với nhãn cảnh báo *"Chưa xác minh trực tuyến"*.
8. **Flow 8: Dynamic QR & Kiểm tra Quyền sở hữu (Release 2)**: Nhận Dynamic QR token $\rightarrow$ Đếm ngược TTL $\rightarrow$ Tự động refresh mã mới trước khi hết hạn $\rightarrow$ Quét thử nghiệm kiểm tra tính duy nhất.

### 3. Cấu hình Mobile CI/CD Pipeline (GitHub Actions / EAS)
* **Stage 1: Code Quality & Security Boundaries**:
  - `npm run lint`: 0 warnings, 0 errors.
  - `npm run typecheck`: TypeScript biên dịch 100% nghiêm ngặt (Strict mode).
  - `npm run check:boundary`: 100% request trỏ vào Gateway, cấm gọi port lẻ microservice, cấm lộ credentials/secrets.
* **Stage 2: Contract Validation & Test Matrix**:
  - Chạy `npm run test:contract`: Xác thực tính tương thích với OpenAPI của Backend.
  - Chạy `npm run test:unit`: Kiểm thử logic Mutex Refresh Token, State Mapper, Ticket Limiters.
* **Stage 3: Multi-Platform Build Matrix**:
  - Android: Tạo bản build APK / AAB thông qua EAS Build.
  - iOS: Tạo bản build Archive thông qua EAS Build.
  - Signing Secrets: 100% Keystore, Provisioning Profiles và API Keys được nạp từ Secret Store của CI (GitHub/EAS Secrets).
* **Stage 4: Internal Distribution & Versioning**:
  - Tự động đẩy bản build thử nghiệm lên **Firebase App Distribution** (Android) và **TestFlight** (iOS) cho nhóm tester.
   - App version dùng SemVer; native build number riêng theo nền tảng, có artifact ID và commit truy xuất được.

**Cổng CI bắt buộc giữa Stage 3 và Stage 4: E2E trên artifact vừa build.** R1 chạy Flow 1–7 cùng các regression bên dưới; R2 thêm Flow 8 và regression quota/reservation. Upload báo cáo, screenshot/video lỗi, commit SHA và artifact ID. Không phân phối/promote bản chưa qua kiểm tra; lỗi dependency là BLOCKED, không tự bỏ qua thành PASS. PR có thể chạy development build; staging tích hợp dùng cấu hình staging, không dùng production cho mọi test.

Build number phải theo nền tảng: Android versionCode tăng đơn điệu dạng số; iOS buildNumber theo định dạng nền tảng chấp nhận; app version riêng dạng SemVer. `v1.0.0+build.1` chỉ là nhãn release tổng hợp, không đưa nguyên chuỗi vào mọi trường native. Store release sau internal testing có checklist signing, privacy/permission, release notes, version và phương án quay về bản tương thích. Thay API origin public phải tạo đúng build/config và chạy lại kiểm thử; không giả một binary cấu hình development có thể thành production mà không kiểm chứng.

### 4. Tiêu chí Nghiệm thu Tổng thể của Phân hệ Mobile (Master Definition of Done)
Toàn bộ checkbox ở trạng thái chuẩn bị bắt đầu triển khai:

- [ ] Toàn bộ mã nguồn tuân thủ TypeScript strict, 0 lỗi typecheck và lint.
- [ ] 100% HTTP/WebSocket requests đi qua Gateway duy nhất (`EXPO_PUBLIC_GATEWAY_URL`).
- [ ] Header `X-Client-Platform: mobile` được gửi trong toàn bộ luồng xác thực; SecureStore lưu trữ an toàn JWT.
- [ ] Rớt mạng khi refresh token không hủy phiên đăng nhập, bảo toàn trọn vẹn dữ liệu ví vé ngoại tuyến.
- [ ] Header `Idempotency-Key` được tạo và gửi đúng quy chuẩn trong luồng đặt vé.
- [ ] Luồng VietQR PayOS hiển thị đúng thông tin tài khoản thật, QR code và tự động polling có kiểm soát theo vòng đời AppState.
- [ ] Luồng vé miễn phí 0đ được xử lý mượt mà, bypass hoàn toàn payment-link.
- [ ] Phân định rõ Dynamic QR (Online) và Safe Offline Pass có nhãn *"Chưa xác minh trực tuyến"*; không ngụy tạo tính năng chống replay khi mất mạng.
- [ ] R1 vượt Flow 1–7 và kiểm thử bổ sung R1 dưới đây; R2 vượt toàn bộ flow áp dụng gồm Flow 8, quota và reservation. Tính năng deferred được ghi rõ, không giả là PASS.
- [ ] Bản build phân phối nội bộ thành công qua Firebase App Distribution / TestFlight.

### 5. Kiểm thử hồi quy và bằng chứng hoàn thành

| Phạm vi | Ca kiểm thử bắt buộc | Kết quả mong đợi |
|---|---|---|
| R1/R2 Auth | 10 request đồng thời 401; replay vẫn 401; login sai mật khẩu; refresh network/429/5xx; business 403 | Một refresh; replay tối đa một lần; không refresh login; giữ phiên khi lỗi tạm; business 403 không logout |
| R1/R2 Logout/cache | Logout khi request/refresh vừa hoàn tất; đổi A → B; cold start offline | Không ghi lại token/cache cũ; B không thấy vé A; thông tin offline có account/lastSyncedAt; không giả xác minh online |
| R1/R2 Idempotency | Double tap; timeout sau server commit; đóng/mở app trước khi nhận response | Lưu booking attempt theo accountId/eventId/payload hash/key trước khi POST; retry cùng payload dùng key cũ; đổi payload tạo attempt mới; không tạo đơn trùng |
| R1/R2 Order mapping | Mọi enum hợp lệ, REFUNDED, enum lạ, response trễ, cấp một phần vé, vé đã USED | Không crash/mặc định PAID; terminal không hồi sinh; không mở QR của vé không ACTIVE; đủ số lượng và fulfillment mới sẵn sàng |
| R1/R2 Countdown | Request cuối trả CONFIRMED/PAID, CANCELLED, REFUNDED, còn PENDING hoặc lỗi mạng | Map đúng server; không gộp mọi hủy thành hết hạn; có kiểm tra lại khi chưa xác định |
| R1/R2 Fulfillment | Miễn phí hoặc đã nhận tiền nhưng chưa có đủ vé; polling đạt giới hạn | ISSUING_TICKETS; dừng hữu hạn, giữ orderId và cung cấp kiểm tra lại; không khẳng định vé miễn phí luôn cấp ngay lập tức |
| R2 QR | Ticket người khác; token hết hạn; vé hủy; replay; hai scanner đồng thời | Owner sai bị từ chối; không dùng mã hết hạn; check-in atomic tối đa một lần; UI không tự làm nguồn sự thật |
| R2 Inventory | Giữ/hủy/hết hạn reservation; thiếu kho; hai lần mua đồng thời vượt trần cá nhân | Inventory do Ticket sở hữu; không overselling; server chặn quota, UI phân biệt lỗi cá nhân với sức chứa event |
| Feature-gated | Notification từ foreground/background/cold start; VIP cần login; Chat reconnect và account đổi | Xác minh entity/ownership qua Gateway sau mở link; giữ intended destination qua login; không lộ hội thoại/notification tài khoản khác |

- E2E timeout dùng fixture clock/TTL dành riêng môi trường test; không sửa thời hạn production chỉ để test nhanh. Test thanh toán tự động dùng simulator/webhook test có xác thực, cùng contract và consumer path thật; tách khỏi bằng chứng một giao dịch provider tích hợp đã đối soát. Không coi mock webhook là chứng minh đã chuyển tiền thật.
- Flow thanh toán đo độ trễ từ backend xác nhận đến UI hội tụ; mục tiêu 3–5 giây khi đường truyền khỏe, không bảo đảm thời gian từ lúc người dùng chuyển khoản. Với polling/backoff, dùng timeout test phù hợp, không assert cứng 3 giây trong mọi điều kiện.
- Chặng 0 pin spec vào commit/version, sinh DTO từ nguồn đó, kiểm tra generated diff trong CI và test adapter/runtime payload. `openapi-typescript` sinh type không tự kiểm tra JSON lúc chạy; cần validator/contract assertions tương ứng. Spec thiếu endpoint là dependency cần owner hoàn thiện; không dựng schema tự viết rồi gọi authoritative.
- Không đánh dấu Frozen hoặc DoD PASS nếu chỉ đọc source. Hồ sơ nghiệm thu gồm release/capability, owner, backend/mobile commit, schema hash, test report và artifact; mọi checkbox chỉ đổi sang [x] sau khi có bằng chứng.
