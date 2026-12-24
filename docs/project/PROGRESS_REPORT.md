# 📊 CityPulse — Báo Cáo Tiến Độ & Trạng Thái Sẵn Sàng Vận Hành

**Ngày cập nhật:** 2026-12-24  
**Phạm vi:** Đối chiếu toàn diện trước & sau hoàn thiện trên 4 thành phần (`backend/`, `citypulse-app/`, `citypulse-mobile/`, `ai-service/`) và cơ sở dữ liệu PostgreSQL + PostGIS (`V1`–`V7`).

---

## 📋 TỔNG QUAN TRƯỚC & SAU HOÀN THIỆN

| Thành phần | Trước đây (2026-06-18) | Hiện tại (2026-12-24) | Trạng thái |
|---|---|---|---|
| **Backend (`backend/` — Spring Boot 3.3.5 / Java 21)** | ~85% — thiếu profile, sửa/xóa sự cố, RBAC cho Moderator/Official, priority API, SLA, audit log, CSV export, email/push dispatch, gamification | **Hoàn thiện đồng bộ** — đầy đủ API vận hành, phân quyền chuẩn 4 vai trò, kiểm tra `active` trên JWT filter, V7 migration, 47 unit/WebMvc tests DB-free pass | **Sẵn sàng** |
| **Web App (`citypulse-app/` — Next.js 16 / React 19)** | ~75% — thiếu `/profile`, `/not-found`, nén ảnh, bounding box AI, kiểm tra trùng lặp, offline draft, biểu đồ categories thật, audit log UI; còn sót text tiếng Anh/không dấu | **Hoàn thiện 100% tiếng Việt** — tích hợp đầy đủ SSE realtime, bản đồ + heatmap + switcher lớp nền, bộ lọc nâng cao, SLA/xác minh sửa chữa, `/profile`, `/admin` ops đầy đủ | **Sẵn sàng** |
| **Mobile App (`citypulse-mobile/` — Expo 53 / RN 0.79)** | ~20% — scaffold cơ bản, toàn bộ giao diện tiếng Anh, thiếu màn chi tiết đầy đủ, bản đồ lọc, profile, push token, hàng đợi offline | **Đạt feature parity & 100% tiếng Việt** — `LoginScreen`, `ReportScreen`, `NearbyTab`, `IncidentDetailModal`, `ProfileScreen`, `AsyncStorage` offline queue & auto-sync | **Sẵn sàng** |
| **AI Service (`ai-service/` — FastAPI / Pillow / YOLO)** | ~80% — mock cố định 1 nhãn `pothole`, lỗi 500 khi ảnh hỏng, chưa có `content-type` normalization, chưa có `/detect/batch` hay `pytest` | **Hoàn thiện & ổn định** — chuẩn hóa `image/jpg`, trả `400` cho ảnh hỏng, `POST /detect/batch`, mock đa danh mục thông minh + metadata đầy đủ, 31 `pytest` pass | **Sẵn sàng** |
| **Database (PostgreSQL 16 + PostGIS + Flyway)** | `V1`–`V6` | Bổ sung **`V7__profiles_audit_sla_ai_gamification.sql`** (không sửa `V1`–`V6`) | **Sẵn sàng** |

> **Lưu ý hạ tầng triển khai (Ngoài phạm vi code ứng dụng):** CI/CD (GitHub Actions), Kubernetes/Helm, trọng số YOLO tự huấn luyện trên dữ liệu thực tế Việt Nam (`.pt`), và chứng chỉ/khóa cloud sản xuất (`S3`, `SMTP`, `Expo Push`, OAuth secrets) được cấu hình qua biến môi trường khi triển khai thật. Ở môi trường cục bộ, mọi luồng đều chạy trơn tru bằng cơ chế dự phòng tích hợp sẵn.

---

## ✅ CHI TIẾT CÁC HẠNG MỤC ĐÃ HOÀN THÀNH THEO `developmnent.md`

### 1. Realtime SSE cho Bản đồ, Chi tiết & Admin
- Giữ nguyên `GET /api/realtime/incidents` và bổ sung alias `GET /api/events/stream` với heartbeat `ping` mỗi 25 giây.
- Phát sự kiện realtime: `incident.changed`, `incident.deleted`, `comment.created`, `vote.updated`, `sla.alert`, `notification.created`.
- Tích hợp tự động cập nhật trên Web (`/`, `/incidents/[id]`, `/admin`, `NotificationCenter`).

### 2. Mobile App Hoàn Chỉnh & Việt Hóa 100% (`citypulse-mobile/`)
- Việt hóa toàn bộ giao diện, nhãn, thông báo, trạng thái và định dạng ngày/khoảng cách (`src/utils/localization.ts`).
- Tách lưu trữ an toàn: `expo-secure-store` (kèm `localStorage` fallback trên web) dành riêng cho phiên JWT (`src/storage/session.ts`); `@react-native-async-storage/async-storage` dành cho bản nháp và hàng đợi gửi ngoại tuyến `pending_reports` (`src/storage/offlineQueue.ts`) kèm tự động đồng bộ và nút **"Đồng bộ ngay"**.
- `ReportScreen.tsx`: chụp/chọn ảnh, nén ảnh trước khi gửi, hiển thị khung bounding box AI (`DetectionImagePreview.tsx`), kiểm tra sự cố trùng lặp lân cận + xác nhận nhanh (+1 vote).
- `NearbyTab` (`App.tsx`): radar sự cố gần tôi, chip lọc trạng thái/danh mục, nút bình chọn nhanh và ảnh xem trước.
- `IncidentDetailModal.tsx`: hiển thị ảnh trước/sau kèm bounding box AI, bình chọn, danh sách & gửi bình luận, huy hiệu SLA, và nút xác nhận / mở lại kết quả sửa chữa.
- `ProfileScreen.tsx`: cập nhật họ tên/SĐT, đổi mật khẩu, xem Civic XP & huy hiệu, thông tin chẩn đoán kết nối API, đăng xuất.

### 3. Hệ Thống Ưu Tiên Xử Lý, Phân Quyền & Vận Hành Admin (`backend/` & `/admin`)
- **Backend Priority Scoring (`GET /api/admin/priority-areas`)**: tính điểm ưu tiên theo mức độ nghiêm trọng (`CRITICAL`/`HIGH`/`MEDIUM`/`LOW`), số lượt xác nhận, bình luận, quá hạn SLA, số ngày tồn đọng và số sự cố mở theo quận/huyện.
- **Sửa lỗi phân quyền RBAC (`SecurityConfig`)**:
  - `MODERATOR`, `OFFICIAL`, `ADMIN` được phép truy cập các API vận hành (`/api/admin/users/assignable`, `/api/admin/priority-areas`, `/api/admin/incidents/**`, `/api/admin/audit-logs`, `/api/dashboard/**`).
  - `ADMIN` giữ độc quyền quản lý người dùng và nhật ký gửi tin (`GET /api/admin/users`, `PATCH /api/admin/users/*/role`, `PATCH /api/admin/users/*/active`, `GET /api/admin/outbox`).
  - Kiểm tra `user.isActive()` đồng nhất tại `login`, `socialLogin`, `/api/auth/me` và `JwtAuthenticationFilter` để tài khoản bị khóa không thể tiếp tục dùng JWT cũ.
- **Vận hành nâng cao**:
  - Nhật ký kiểm toán `GET /api/admin/audit-logs` (bảng `audit_logs`).
  - Thao tác hàng loạt: `PATCH /api/admin/incidents/bulk-status` và `bulk-assign`.
  - Xuất CSV UTF-8 BOM (`GET /api/admin/incidents/export`) có chống chèn công thức CSV (`=`, `+`, `-`, `@`).
  - Lọc nâng cao trên `GET /api/incidents`: `status`, `district`, `category`, `severity`, `q`, `minVotes`, `minComments`, `minAiConfidence`, `from`, `to`, `assignedToId`.

### 4. Hình Ảnh, AI Detection & Metadata (`ai-service/`, `backend/`, Web, Mobile)
- `ai-service`: chuẩn hóa `Content-Type` (`image/jpg` -> `image/jpeg`, bỏ tham số charset), trả `HTTP 400` cho ảnh hỏng/không đọc được, bổ sung `POST /detect/batch` (tối đa 5 ảnh), trả thêm `imageWidth`, `imageHeight`, `modelVersion`, `inferenceMs`, `mockMode`; mock mode phân tích gợi ý tên file & đặc trưng màu/hash để nhận diện đa dạng 7 nhóm sự cố với bounding box chuẩn hóa nằm gọn trong kích thước ảnh.
- `backend`: trích xuất kích thước ảnh qua `ImageIO`, lưu `aiDetectionsJson`, `imageWidth`, `imageHeight`, `aiModelVersion`, `aiLatencyMs`, `imageRole` (`BEFORE_EVIDENCE` | `AFTER_PROOF`) vào `incident_images`.
- Web (`citypulse-app/lib/image-compress.ts`) & Mobile: tự động nén/resize ảnh phía client trước khi upload.

### 5. Thông Báo Đa Kênh & Hồ Sơ Cá Nhân
- **Thông báo (`NotificationDispatchService`)**: lưu DB `notifications` + phát SSE + gửi Email SMTP (khi bật) và Expo Push API (khi bật), hoặc ghi `notification_outbox` ở chế độ giả lập cục bộ. Endpoint `GET /api/admin/outbox` (`ADMIN` only) tự động che (`[REDACTED]`) các token đặt lại mật khẩu. Bổ sung `PATCH /api/notifications/read-all` và `POST /api/notifications/devices`.
- **Hồ sơ & Mật khẩu**: `PUT /api/auth/profile`, `POST /api/auth/profile/avatar`, `POST /api/auth/change-password`, `POST /api/auth/forgot-password` / `reset-password` (chỉ trả `devResetToken` khi tắt mail và bật `app.auth.expose-dev-reset-token=true`), trang Web `/profile` và `/not-found`.

### 6. Dashboard Phân Tích Thực Tế (`/dashboard`)
- Thay thế dữ liệu danh mục tĩnh trước đây bằng `GET /api/dashboard/categories`.
- Bổ sung `GET /api/dashboard/sla` theo dõi tỷ lệ đúng hạn SLA, số sự cố `ON_TRACK` / `AT_RISK` / `BREACHED`, và tồn đọng theo quận/huyện.
- Hỗ trợ chọn khoảng thời gian (`7` / `30` / `90` ngày) và bảng xếp hạng công dân/khu vực.

---

## 💡 TÍNH NĂNG SÁNG TẠO ĐƯỢC THIẾT KẾ BỔ SUNG (R2)

| Tính năng sáng tạo | Cảm hứng & Lý do | Tích hợp đồng bộ |
|---|---|---|
| **SLA Countdown, Ảnh Trước/Sau & Công Dân Xác Minh Sửa Chữa** | Lấy cảm hứng từ các luồng civic accountability / `#urbanism` "Before & After" trên TikTok và nền tảng 311 hiện đại nhằm minh bạch hóa cam kết thời gian xử lý (`12h`–`168h` theo mức độ) và kiểm chứng chất lượng sửa chữa thực tế. | Backend (`slaDueAt`, `reopenCount`, `citizenVerified`, `POST /resolution-proof`, `POST /verify-resolution` giới hạn mở lại tối đa 3 lần trước khi yêu cầu duyệt tay) + Web (`/incidents/[id]`, `/admin`) + Mobile (`IncidentDetailModal`). |
| **Chống Trùng Lặp Thông Minh & Xác Nhận 1 Chạm** | Lấy cảm hứng từ cơ chế gom cụm sự cố kiểu Waze / 311 giúp tránh tạo nhiều vé trùng cho cùng một ổ gà hay điểm ngập, đồng thời đẩy nhanh ngưỡng 5 phiếu tự động xác nhận (`CONFIRMED`). | `GET /api/incidents/duplicates` (bán kính mặc định `150m`, ưu tiên cùng danh mục) + thẻ cảnh báo kèm nút **"+1 xác nhận sự cố có sẵn"** trên Web (`/report`) và Mobile (`ReportScreen`). |
| **Điểm Đóng Góp Đô Thị (Civic XP), Huy Hiệu & Bảng Xếp Hạng** | Gamification khích lệ người dân báo cáo chính xác và tham gia xác minh sau sửa chữa. | `civic_xp` + `civic_xp_events`, `GET /api/gamification/me`, `/leaderboard`, 4 huy hiệu tiếng Việt (*Người Gác Phố*, *Thợ Săn Ổ Gà*, *Kiểm Chứng Viên*, *Chiến Binh Đô Thị*) hiển thị trên `/profile`, `/my-reports`, `/dashboard`, và Mobile `ProfileScreen`. |
| **Hiển Thị Khung Nhận Diện AI (AI Bounding Box Overlay)** | Giúp người báo cáo và cán bộ điều phối quan sát trực quan lý do AI đề xuất phân loại và độ tin cậy. | `AiBoundingBoxImage` (Web) & `DetectionImagePreview` (Mobile) đọc `aiDetectionsJson` + kích thước ảnh gốc để vẽ lớp phủ bật/tắt trên ảnh sự cố. |

---

## 🛡️ KIẾN TRÚC VẬN HÀNH CỤC BỘ & DỰ PHÒNG KHÔNG CẦN CLOUD KEY (R3)

| Năng lực | Mặc định cục bộ (Zero Cloud Keys) | Cấu hình Production (Env Override) |
|---|---|---|
| **Kiểm thử Backend** | 100% DB-free (`@WebMvcTest` + Mockito + `MockRestServiceServer` + ephemeral `HttpServer`) | Kết nối PostgreSQL 16 + PostGIS (`backend/compose.yaml`) khi chạy `spring-boot:run` |
| **Lưu trữ ảnh (`MediaStorageProvider`)** | `LocalMediaStorageProvider` ghi vào `MEDIA_UPLOAD_DIR=uploads` phục vụ tại `/uploads/**` | `MEDIA_STORAGE_PROVIDER=s3` + `S3_BUCKET`, `S3_ENDPOINT`, `S3_ACCESS_KEY`, `S3_SECRET_KEY`, `S3_PUBLIC_BASE_URL` |
| **Nhận diện AI** | `ai-service` chạy `AI_MOCK_MODE=true` (chỉ cần Pillow + FastAPI) **và** backend bật `AI_DETECTION_FALLBACK_TO_MOCK=true` dự phòng nội bộ nếu AI service tạm ngưng | `AI_MOCK_MODE=false`, `YOLO_MODEL_PATH`, `INSTALL_YOLO=true` |
| **Geocoding** | Gọi OpenStreetMap Nominatim kèm cache TTL, tự động chuyển sang **`VietnamGazetteer`** nội bộ khi `429`/timeout/offline | `GEOCODING_BASE_URL` |
| **Thông báo Email & Push** | Ghi DB in-app + SSE + lưu nhật ký `notification_outbox` (`SIMULATED`) với token được che khi xem outbox | `MAIL_ENABLED=true` + `SPRING_MAIL_*`, `EXPO_PUSH_ENABLED=true` |

---

## 🧪 KẾT QUẢ KIỂM THỬ XÁC NHẬN HIỆN TẠI (2026-12-24)

- **Backend (`backend/`)**: `mvn test` — **47/47 tests pass** (0 failures, 0 errors, 0 skipped; bao gồm RBAC `@WebMvcTest`, inactive-user security, profile/password reset, incident edit/delete/duplicates/proof/verify-resolution, priority areas, CSV UTF-8 BOM, outbox redaction, dashboard SLA/categories, gamification, geocoding fallback, AI fallback) và `mvn package -DskipTests` thành công.
- **Web (`citypulse-app/`)**: `npx tsc --noEmit`, `npm run lint`, và `npm run build` đều pass với **0 lỗi**; giao diện 100% tiếng Việt nhất quán.
- **Mobile (`citypulse-mobile/`)**: `npx tsc --noEmit`, `npx expo config --type public`, và `npx expo export --platform android` pass với **0 lỗi**.
- **AI Service (`ai-service/`)**: `pytest -v -W error` — **31/31 tests pass**; kiểm tra HTTP thực tế với `uvicorn` (`/health`, `/detect`, `/detect/batch`) hoạt động chính xác.

---

## 📚 Tài liệu liên quan

- [Kế hoạch phát triển (`developmnent.md`)](../../developmnent.md)
- [Backend README](../../backend/README.md)
- [Frontend README](../../citypulse-app/README.md)
- [Mobile README](../../citypulse-mobile/README.md)
- [AI Service README](../../ai-service/README.md)
