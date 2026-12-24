import Image from "next/image";
import Link from "next/link";

export function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <Link href="/" className="group flex shrink-0 items-center gap-3">
      <div className="relative overflow-hidden rounded-2xl border border-white/10 bg-[#0d131d] shadow-[0_10px_28px_rgba(0,0,0,0.4)] transition group-hover:border-primary/40">
        <Image
          src="/hanoi-logo-badge.png"
          alt="Biểu trưng CityPulse"
          width={44}
          height={44}
          className="h-11 w-11 scale-[1.08] object-cover object-center"
        />
      </div>
      <div className={compact ? "hidden leading-none sm:block" : "leading-none"}>
        <div className="flex items-center gap-2">
          <p className="text-base font-extrabold tracking-tight text-white">CityPulse</p>
          <span className="rounded-md border border-primary/30 bg-primary/10 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-[0.18em] text-primary">
            Trực tuyến
          </span>
        </div>
        <p className="mt-1 text-xs font-medium text-text-secondary">
          Phản ánh &amp; Điều phối Đô thị
        </p>
      </div>
    </Link>
  );
}
