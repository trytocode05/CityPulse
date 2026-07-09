# Mẫu Repo Chuẩn Cho CityPulse

## Cấu trúc mục tiêu

```text
CityPulse/
|-- .github/                 # CI, issue template, PR template
|-- docs/                    # tài liệu kỹ thuật chính thức
|-- tools/                   # script dev nội bộ
|-- backend/                 # Spring Boot API
|-- citypulse-app/           # web Next.js
|-- citypulse-mobile/        # mobile Expo
|-- ai-service/              # FastAPI / YOLO service
|-- models/                  # model local, không push model nặng
|-- .gitignore
|-- CONTRIBUTING.md
|-- README.md
`-- developmnent.md
```

## Root nên có gì

Chỉ giữ ở root những file có vai trò cấp dự án:

- `README.md`
- `CONTRIBUTING.md`
- `developmnent.md`
- `.gitignore`
- `.github/`
- `docs/`
- các thư mục service/app

## Root không nên có gì

- file log
- file tạm
- file ghi chú chat cá nhân
- file PDF không liên quan sản phẩm
- file README trùng lặp
- ảnh test hoặc export tạm

## Cách tổ chức tài liệu

- `docs/architecture.md`: kiến trúc tổng thể
- `docs/repo-structure.md`: cấu trúc repo và quy ước push
- `docs/realtime.md`: realtime map/admin/comment
- `docs/release-checklist.md`: checklist trước khi release

## Cách tổ chức pull request

Một PR chuẩn nên chỉ thuộc một nhóm:

- `web UI`
- `backend API`
- `mobile`
- `AI service`
- `repo/tooling/docs`

Ví dụ tốt:

- 1 PR chỉ sửa map controls
- 1 PR chỉ thêm bộ lọc admin
- 1 PR chỉ thêm quy ước repo

Ví dụ không tốt:

- cùng lúc sửa login web, YOLO service, mobile text và gitignore

## Checklist trước khi merge

- build/test phần liên quan đã chạy
- không còn file rác trong `git status`
- commit message rõ
- không có `node_modules`, upload, log, cache
- mô tả PR nói rõ: đổi gì, ảnh hưởng gì, cách test
