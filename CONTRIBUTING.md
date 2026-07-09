# Quy Ước Làm Việc Với Repo CityPulse

## 1. Mô hình repo

CityPulse nên được giữ như một `monorepo` có ranh giới rõ:

- `backend/`: Spring Boot API
- `citypulse-app/`: web Next.js
- `citypulse-mobile/`: mobile Expo
- `ai-service/`: service AI FastAPI
- `tools/`: script/dev tooling dùng nội bộ
- `docs/`: tài liệu kỹ thuật và quy ước làm việc

## 2. Nguyên tắc push

Chỉ push những gì là mã nguồn hoặc tài liệu chính thức:

- code trong `backend/`, `citypulse-app/`, `citypulse-mobile/`, `ai-service/`
- script trong `tools/`
- tài liệu chính trong `README.md`, `developmnent.md`, `docs/`
- config cần cho team: `package.json`, `pom.xml`, `compose.yaml`, `tsconfig.json`, `Dockerfile`

Không push:

- `node_modules/`
- `.next/`, `target/`, `dist/`
- `backend/uploads/`
- file log, file crash JVM
- file tạm trong `tmp/`
- ghi chú chat/session cá nhân
- file trùng lặp hoặc file lỡ tay sinh ra

## 3. Cách chia branch

Nên dùng quy ước đơn giản:

- `main`: nhánh ổn định, có thể demo
- `feat/<ten-tinh-nang>`: tính năng mới
- `fix/<ten-loi>`: sửa lỗi
- `chore/<ten-cong-viec>`: dọn repo, tooling, docs
- `docs/<ten-tai-lieu>`: chỉ sửa tài liệu

Ví dụ:

- `feat/realtime-incident-sidebar`
- `fix/map-controls-icon-only`
- `chore/repo-standardization`

## 4. Cách commit

Nên commit theo nhóm thay đổi nhỏ, dễ review:

- `feat(web): thêm sidebar sự cố realtime trên bản đồ`
- `fix(map): đổi cụm nút điều khiển sang icon-only`
- `chore(repo): chuẩn hóa gitignore và quy ước push`
- `docs(repo): thêm hướng dẫn cấu trúc monorepo`

Mẫu:

`<type>(<scope>): <mô tả ngắn bằng tiếng Việt>`

Type nên dùng:

- `feat`
- `fix`
- `chore`
- `docs`
- `refactor`
- `test`

## 5. Trước khi push

Web:

```powershell
cd D:\CityPulse\citypulse-app
cmd /c npm run build
```

Backend:

```powershell
cd D:\CityPulse\backend
D:\CityPulse\tools\apache-maven-3.9.9\bin\mvn.cmd test
```

Kiểm tra trạng thái Git:

```powershell
cd D:\CityPulse
git status --short
```

## 6. Cách push an toàn

Quy trình đề xuất:

1. Làm xong 1 cụm việc nhỏ.
2. Chạy build/test phần liên quan.
3. Xem `git status`.
4. Chỉ `git add` đúng file thuộc scope.
5. Commit với message rõ ràng.
6. Push lên branch riêng.
7. Tạo PR hoặc gộp sau khi review.

Ví dụ:

```powershell
cd D:\CityPulse
git checkout -b feat/map-controls-icon-only
git add citypulse-app/components/incident-map-surface.tsx
git commit -m "fix(map): đổi nút điều khiển bản đồ sang icon-only"
git push -u origin feat/map-controls-icon-only
```

## 7. Quy tắc để repo không loạn lại

- Không để tài liệu tạm ở root nếu chưa xác định sẽ giữ lâu dài.
- Tài liệu kỹ thuật dài đưa vào `docs/`.
- Mỗi thay đổi nên chạm ít thư mục nhất có thể.
- Không trộn sửa giao diện, backend và mobile vào cùng một commit nếu không bắt buộc.
- Nếu một thay đổi lớn kéo dài nhiều ngày, tách ra nhiều commit nhỏ theo từng bước hoàn chỉnh.
