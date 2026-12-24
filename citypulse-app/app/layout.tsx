import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "CityPulse | Hệ thống phản ánh & điều phối sự cố đô thị",
  description:
    "Nền tảng bản đồ trực quan giúp người dân phản ánh sự cố, theo dõi khu vực quan tâm, chỉ đường tới hiện trường và phối hợp xử lý cùng cơ quan chức năng.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="vi" className="h-full scroll-smooth" data-scroll-behavior="smooth">
      <body className="min-h-full bg-[#06090f] font-sans text-slate-50 antialiased selection:bg-primary/30 selection:text-white">
        {children}
      </body>
    </html>
  );
}
