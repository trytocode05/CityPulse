import type { ReactNode } from "react";

export type StatusPillTone = "reported" | "confirmed" | "in_progress" | "resolved" | "rejected";

export function StatusPill({
  children,
  tone = "reported",
  className = "",
}: {
  children: ReactNode;
  tone?: StatusPillTone;
  className?: string;
}) {
  const styles: Record<StatusPillTone, { badge: string; dot: string }> = {
    reported: {
      badge: "border border-rose-500/30 bg-rose-500/12 text-rose-300",
      dot: "bg-rose-400",
    },
    confirmed: {
      badge: "border border-amber-400/30 bg-amber-400/12 text-amber-200",
      dot: "bg-amber-400",
    },
    in_progress: {
      badge: "border border-primary/35 bg-primary/15 text-primary",
      dot: "bg-primary",
    },
    resolved: {
      badge: "border border-emerald-500/35 bg-emerald-500/12 text-emerald-300",
      dot: "bg-emerald-400",
    },
    rejected: {
      badge: "border border-white/10 bg-white/[0.06] text-text-secondary",
      dot: "bg-slate-400",
    },
  };

  const current = styles[tone] ?? styles.reported;

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold uppercase tracking-[0.14em] ${current.badge} ${className}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${current.dot}`} aria-hidden="true" />
      <span>{children}</span>
    </span>
  );
}
