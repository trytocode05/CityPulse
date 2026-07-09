import type { Metadata } from "next";
import { Be_Vietnam_Pro } from "next/font/google";
import "./globals.css";

const beVietnamPro = Be_Vietnam_Pro({
  subsets: ["latin", "vietnamese"],
  weight: ["400", "500", "600", "700", "800"],
});

export const metadata: Metadata = {
  title: "CityPulse | Nền tảng báo cáo sự cố đô thị",
  description:
    "Báo cáo, theo dõi và phối hợp xử lý sự cố đô thị trên một bản đồ chung dành cho người dân và đội vận hành.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="vi" className="h-full scroll-smooth" data-scroll-behavior="smooth">
      <body className={`${beVietnamPro.className} min-h-full bg-black text-white`}>{children}</body>
    </html>
  );
}
