# CityPulse Development Roadmap

## Muc tieu

File nay luu cac huong phat trien tiep theo cho CityPulse de chung ta giai quyet dan theo tung dot. Uu tien la bien du an tu ban demo tot thanh nen tang van hanh do thi co the dung thuc te.

## Uu Tien Cao

1. Realtime cho ban do va admin

   Khi nguoi dan gui bao cao, admin va ban do nen cap nhat ngay ma khong can refresh. Nen them SSE hoac WebSocket cho bao cao moi, doi trang thai, vote, binh luan va phan cong xu ly.

2. Mobile app hoan chinh hon

   Mobile da co chup anh, YOLO auto-fill, gui bao cao va danh sach bao cao ca nhan. Can them ban do gan toi, chi tiet su co, thong bao, theo doi trang thai xu ly va luu nhap khi mat mang.

3. He thong uu tien xu ly chuyen nghiep hon

   Dua logic uu tien xu ly xuong backend thanh API chinh thuc, vi du `/api/admin/priority-areas`. Diem uu tien nen dua tren muc do nghiem trong, so nguoi xac nhan, thoi gian ton dong, mat do su co, loai su co va khu vuc nhay cam.

4. Anh va AI

   Them nen anh truoc khi upload, luu metadata anh, hien thi bounding box YOLO len anh va luu ket qua AI de admin biet AI phat hien gi.

5. Thong bao that

   Phat trien push notification cho mobile va email cho nguoi dan: bao cao da duoc tiep nhan, da phan cong xu ly, da hoan thanh.

## Nen Lam De Du An Trong Chuyen Nghiep

- Them trang profile: doi ten, so dien thoai, avatar, doi mat khau.
- Them audit log: ai doi trang thai, ai phan cong, luc nao, ghi chu gi.
- Them xuat bao cao CSV/PDF cho admin.
- Them bo loc nang cao: khoang ngay, do tin cay AI, so vote, so binh luan, nguoi phu trach.
- Them phan quyen ro hon: `CITIZEN`, `MODERATOR`, `OFFICIAL`, `ADMIN`.
- Viet hoa not app mobile, hien van con vai text tieng Anh o `citypulse-mobile/App.tsx`.
- Sua cac file tai lieu bi loi font nhu `PROGRESS_REPORT.md`.

## Huong Dai Han

- Chuyen luu anh tu local `/uploads` sang S3 hoac Cloudinary.
- Them CI/CD: tu chay test backend, lint frontend, typecheck mobile khi push code.
- Them monitoring: log loi backend, loi frontend, thoi gian xu ly AI.
- Them dashboard SLA: su co nao qua han, quan nao xu ly cham, don vi nao dang qua tai.
- Lam ban do phan cum va heatmap theo thoi gian de thay diem nong do thi.
- Huan luyen YOLO that bang du lieu Viet Nam, roi do accuracy, inference time va confidence threshold.

## 3 Viec Nen Lam Truoc

1. Hoan thien mobile map va man chi tiet.
2. Dua he thong uu tien xu ly xuong backend.
3. Them realtime cho admin va ban do.
