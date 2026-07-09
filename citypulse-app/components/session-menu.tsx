"use client";

import { useEffect, useState } from "react";
import { clearAuthSession, readAuthSession, type AuthSession } from "@/lib/api";

function initials(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean).slice(0, 2);
  return parts.length === 0 ? "CP" : parts.map((part) => part[0]?.toUpperCase() ?? "").join("");
}

export function SessionMenu() {
  const [session, setSession] = useState<AuthSession | null>(null);

  useEffect(() => {
    setSession(readAuthSession());
  }, []);

  const displayName = session?.fullName || "Người dùng CityPulse";
  const role = session?.role ? session.role.toLowerCase().replace("_", " ") : "Đã đăng nhập";

  function handleSignOut(): void {
    clearAuthSession();
    window.location.assign("/");
  }

  return (
    <div className="flex items-center gap-3">
      <div className="hidden text-right sm:block">
        <p className="max-w-40 truncate text-sm font-bold text-foreground">{displayName}</p>
        <p className="text-[10px] uppercase tracking-[0.22em] text-text-secondary">{role}</p>
      </div>
      <button
        type="button"
        onClick={handleSignOut}
        className="flex h-11 w-11 items-center justify-center rounded-full border border-outline-variant/60 bg-surface-low text-sm font-bold text-primary transition hover:border-primary/70"
        title="Đăng xuất"
      >
        {initials(displayName)}
      </button>
    </div>
  );
}
