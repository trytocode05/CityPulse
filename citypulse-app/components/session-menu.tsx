"use client";

import Link from "next/link";
import { useMemo, useState, useSyncExternalStore } from "react";
import { clearAuthSession, getMediaUrl, type AuthSession } from "@/lib/api";
import { roleLabels } from "@/lib/site-data";

function initials(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean).slice(0, 2);
  return parts.length === 0 ? "CP" : parts.map((part) => part[0]?.toUpperCase() ?? "").join("");
}

function subscribeStorage(callback: () => void): () => void {
  if (typeof window === "undefined") {
    return () => {};
  }
  window.addEventListener("storage", callback);
  return () => window.removeEventListener("storage", callback);
}

function getAuthSnapshot(): string | null {
  if (typeof window === "undefined") {
    return null;
  }
  return window.localStorage.getItem("citypulse_auth");
}

export function SessionMenu() {
  const rawSession = useSyncExternalStore(subscribeStorage, getAuthSnapshot, () => null);
  const [open, setOpen] = useState(false);

  const session = useMemo<AuthSession | null>(() => {
    if (!rawSession) {
      return null;
    }
    try {
      return JSON.parse(rawSession) as AuthSession;
    } catch {
      return null;
    }
  }, [rawSession]);

  const displayName = session?.fullName || "Người dùng CityPulse";
  const roleLabel = session?.role ? roleLabels[session.role] ?? session.role : "Khách";

  function handleSignOut(): void {
    clearAuthSession();
    window.location.assign("/");
  }

  if (!session) {
    return (
      <div className="flex items-center gap-2">
        <Link
          href="/login"
          className="rounded-xl border border-primary/50 bg-primary/15 px-3.5 py-2 text-sm font-semibold text-primary transition hover:bg-primary/25"
        >
          Đăng nhập
        </Link>
      </div>
    );
  }

  return (
    <div className="relative flex items-center gap-3">
      <div className="hidden text-right sm:block">
        <p className="max-w-40 truncate text-sm font-bold text-foreground">{displayName}</p>
        <p className="text-[10px] uppercase tracking-[0.18em] text-text-secondary">
          {roleLabel}
          {typeof session.civicXp === "number" ? ` · ${session.civicXp} XP` : ""}
        </p>
      </div>

      <button
        type="button"
        onClick={() => setOpen((current) => !current)}
        className="flex h-11 w-11 items-center justify-center overflow-hidden rounded-full border border-outline-variant/60 bg-surface-low text-sm font-bold text-primary transition hover:border-primary/70"
        title="Tài khoản cá nhân"
        aria-label="Mở menu tài khoản"
      >
        {session.avatarUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={getMediaUrl(session.avatarUrl)} alt={displayName} className="h-full w-full object-cover" />
        ) : (
          initials(displayName)
        )}
      </button>

      {open ? (
        <div className="absolute right-0 top-13 z-50 w-56 rounded-2xl border border-outline-variant/40 bg-surface-card p-2 shadow-2xl">
          <div className="border-b border-outline-variant/25 px-3 py-2">
            <p className="truncate text-sm font-semibold text-foreground">{displayName}</p>
            <p className="truncate text-xs text-text-secondary">{session.email}</p>
          </div>
          <div className="mt-1 space-y-1">
            <Link
              href="/profile"
              onClick={() => setOpen(false)}
              className="block rounded-xl px-3 py-2 text-sm text-foreground transition hover:bg-surface-high"
            >
              Hồ sơ & Điểm công dân
            </Link>
            <Link
              href="/my-reports"
              onClick={() => setOpen(false)}
              className="block rounded-xl px-3 py-2 text-sm text-foreground transition hover:bg-surface-high"
            >
              Báo cáo của tôi
            </Link>
            {(session.role === "ADMIN" || session.role === "MODERATOR" || session.role === "OFFICIAL") && (
              <Link
                href="/admin"
                onClick={() => setOpen(false)}
                className="block rounded-xl px-3 py-2 text-sm text-primary transition hover:bg-surface-high"
              >
                Khu vực vận hành
              </Link>
            )}
            <button
              type="button"
              onClick={handleSignOut}
              className="block w-full rounded-xl px-3 py-2 text-left text-sm font-medium text-tertiary transition hover:bg-[rgba(255,113,98,0.12)]"
            >
              Đăng xuất
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
