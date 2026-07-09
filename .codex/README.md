# CityPulse Codex Agents

Bo agent nay duoc dat o scope project de ca team co the dung chung trong Codex ma khong phu thuoc vao cau hinh ca nhan.

## Muc tieu

- Giup Codex chuyen vai tro ro rang theo tung nhom viec trong CityPulse
- Giu so luong agent nho, de de chon va it nhieu context
- Uu tien nhu cau thuc te cua repo hien tai: backend, frontend, mobile, API quality, security, GIS

## Danh sach agent

- `CityPulse Backend Architect`
- `CityPulse Frontend Developer`
- `CityPulse Mobile App Builder`
- `CityPulse API Tester`
- `CityPulse Application Security Engineer`
- `CityPulse GIS Web Developer`

## Khi nao dung agent nao

- `CityPulse Backend Architect`: dung khi sua Spring Boot, schema, migration, permission, media, notification, realtime, hieu nang truy van
- `CityPulse Frontend Developer`: dung khi sua `citypulse-app`, UX, map UI, trang thai giao dien, responsive, accessibility
- `CityPulse Mobile App Builder`: dung khi sua `citypulse-mobile`, camera, location, upload, session, flow bao cao su co
- `CityPulse API Tester`: dung khi can thiet ke test case, review hop dong API, edge case, regression, rate limit, auth behavior
- `CityPulse Application Security Engineer`: dung khi lien quan JWT, RBAC, upload file, social login, validation, secret, abuse protection
- `CityPulse GIS Web Developer`: dung khi sua ban do, spatial query, marker, heatmap, geocoding, PostGIS, district-level map UX

## Cach goi trong Codex

Vi du prompt:

- `Use the CityPulse Backend Architect agent to review the incident status workflow and propose safe schema or service changes.`
- `Use the CityPulse Frontend Developer agent to improve the report page UX for mobile and low-bandwidth users.`
- `Use the CityPulse API Tester agent to design regression coverage for incidents, comments, votes, and notifications.`
- `Use the CityPulse GIS Web Developer agent to review map performance and spatial filtering strategy.`

## Nguyen tac su dung

- Chon dung 1 agent chinh cho 1 nhiem vu, tranh goi qua nhieu vai tro cung luc
- Neu task lon, bat dau bang 1 agent kien truc hoac review, sau do moi chuyen sang agent thuc thi
- Khi task lien quan nhieu phan he, uu tien agent gan voi noi thay doi nhieu nhat
- Neu can 1 vai tro rat dac thu cho CityPulse, tao them agent moi thay vi nhồi them vao agent cu

## Buoc tiep theo nen can nhac

- Tao `CityPulse Incident Triage Architect`
- Tao `CityPulse GIS Reviewer`
- Tao `CityPulse Release Readiness Reviewer`
