import Image from "next/image";
import Link from "next/link";

export function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <Link href="/" className="flex items-center gap-2.5">
      <div className="overflow-hidden rounded-2xl shadow-[0_10px_28px_rgba(0,0,0,0.28)] ring-1 ring-white/10">
        <Image
          src="/hanoi-logo-badge.png"
          alt="CityPulse Hanoi logo"
          width={48}
          height={48}
          className="h-12 w-12 object-cover object-center scale-[1.08]"
        />
      </div>
      <div className={compact ? "hidden sm:block leading-none" : "leading-none"}>
        <p className="text-lg font-extrabold tracking-tight text-white">CityPulse</p>
        <p className="mt-1 text-[13px] font-medium text-white/68">Nền tảng báo cáo sự cố đô thị</p>
      </div>
    </Link>
  );
}
