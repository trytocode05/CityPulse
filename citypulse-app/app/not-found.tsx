import Link from "next/link";
import { Brand } from "@/components/brand";

export default function NotFoundPage() {
  return (
    <main className="city-grid-bg grid min-h-screen place-items-center px-6 py-12 text-white">
      <div className="panel max-w-lg rounded-[32px] p-8 text-center">
        <div className="flex justify-center">
          <Brand />
        </div>
        <p className="mt-8 text-xs font-bold uppercase tracking-[0.24em] text-primary">Lỗi 404</p>
        <h1 className="headline mt-3 text-3xl font-extrabold">Không tìm thấy trang này</h1>
        <p className="mt-3 text-sm leading-6 text-text-secondary">
          Đường dẫn bạn truy cập không tồn tại hoặc sự cố đã bị gỡ khỏi hệ thống.
        </p>
        <div className="mt-7 flex flex-wrap justify-center gap-3">
          <Link
            href="/"
            className="rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-[#04152d] transition hover:brightness-110"
          >
            Quay về bản đồ
          </Link>
          <Link
            href="/report"
            className="rounded-xl border border-outline-variant/40 bg-surface-high px-5 py-2.5 text-sm font-semibold text-foreground transition hover:border-primary/60"
          >
            Gửi báo cáo mới
          </Link>
        </div>
      </div>
    </main>
  );
}
