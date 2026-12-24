"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import {
  AUTH_CHANGED_EVENT,
  AUTH_EXPIRED_EVENT,
  clearAuthSession,
  getMediaUrl,
  logoutAllSessions,
  logoutSession,
  type AuthSession,
} from "@/lib/api";
import { roleLabels } from "@/lib/site-data";

function initials(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean).slice(0, 2);
  return parts.length === 0 ? "CP" : parts.map((part) => part[0]?.toUpperCase() ?? "").join("");
}

function subscribeSession(callback: () => void): () => void {
  if (typeof window === "undefined") {
    return () => {};
  }
  window.addEventListener("storage", callback);
  window.addEventListener(AUTH_CHANGED_EVENT, callback);
  window.addEventListener(AUTH_EXPIRED_EVENT, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(AUTH_CHANGED_EVENT, callback);
    window.removeEventListener(AUTH_EXPIRED_EVENT, callback);
  };
}

function getAuthSnapshot(): string | null {
  if (typeof window === "undefined") {
    return null;
  }
  return window.localStorage.getItem("citypulse_auth");
}

export function SessionMenu() {
  const rawSession = useSyncExternalStore(subscribeSession, getAuthSnapshot, () => null);
  const [open, setOpen] = useState(false);
  const [busyAction, setBusyAction] = useState<"single" | "all" | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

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

  useEffect(() => {
    if (!open) {
      return;
    }
    const handlePointerDown = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  const displayName = session?.fullName || "Người dùng CityPulse";
  const roleLabel = session?.role ? roleLabels[session.role] ?? session.role : "Khách";
  const isOps =
    session?.role === "ADMIN" || session?.role === "MODERATOR" || session?.role === "OFFICIAL";

  async function handleSignOut(): Promise<void> {
    if (busyAction) {
      return;
    }
    setBusyAction("single");
    try {
      await logoutSession(session?.token);
    } finally {
      clearAuthSession();
      setOpen(false);
      setBusyAction(null);
      window.location.assign("/");
    }
  }

  async function handleSignOutAll(): Promise<void> {
    if (busyAction) {
      return;
    }
    setBusyAction("all");
    try {
      await logoutAllSessions(session?.token);
    } catch {
      // Best-effort clear local session even if server request fails
    } finally {
      clearAuthSession();
      setOpen(false);
      setBusyAction(null);
      window.location.assign("/");
    }
  }

  if (!session?.token) {
    return (
      <div className="flex items-center gap-2">
        <Link
          href="/login"
          className="inline-flex items-center justify-center rounded-xl border border-primary/40 bg-primary/15 px-3.5 py-2 text-sm font-semibold text-primary transition hover:border-primary/70 hover:bg-primary/25"
        >
          Đăng nhập
        </Link>
      </div>
    );
  }

  return (
    <div ref={containerRef} className="relative flex items-center gap-3">
      <div className="hidden text-right sm:block">
        <p className="max-w-40 truncate text-sm font-bold text-white">{displayName}</p>
        <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-text-secondary">
          {roleLabel}
          {typeof session.civicXp === "number" ? ` · ${session.civicXp} XP` : ""}
        </p>
      </div>

      <button
        type="button"
        onClick={() => setOpen((current) => !current)}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label="Mở menu tài khoản"
        title="Tài khoản cá nhân"
        className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full border border-white/[0.14] bg-[#151e2c] text-xs font-bold text-primary transition hover:border-primary/70"
      >
        {session.avatarUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={getMediaUrl(session.avatarUrl)}
            alt={displayName}
            className="h-full w-full object-cover"
          />
        ) : (
          initials(displayName)
        )}
      </button>

      {open ? (
        <div
          role="menu"
          className="absolute right-0 top-12 z-50 w-64 rounded-2xl border border-white/[0.1] bg-[#0d131d] p-2 shadow-[0_24px_60px_rgba(0,0,0,0.65)]"
        >
          <div className="border-b border-white/[0.08] px-3 py-2.5">
            <p className="truncate text-sm font-bold text-white">{displayName}</p>
            <p className="mt-0.5 truncate text-xs text-text-secondary">{session.email}</p>
            <div className="mt-2 flex items-center justify-between gap-2 text-[11px]">
              <span className="rounded-md border border-white/[0.08] bg-[#151e2c] px-2 py-0.5 font-semibold text-primary">
                {roleLabel}
              </span>
              {typeof session.civicXp === "number" ? (
                <span className="font-semibold text-amber-300">{session.civicXp} XP</span>
              ) : null}
            </div>
          </div>

          <div className="mt-1.5 space-y-1">
            <Link
              href="/profile"
              role="menuitem"
              onClick={() => setOpen(false)}
              className="block rounded-xl px-3 py-2 text-sm text-slate-200 transition hover:bg-[#151e2c] hover:text-white"
            >
              Hồ sơ &amp; Khu vực theo dõi
            </Link>
            <Link
              href="/my-reports"
              role="menuitem"
              onClick={() => setOpen(false)}
              className="block rounded-xl px-3 py-2 text-sm text-slate-200 transition hover:bg-[#151e2c] hover:text-white"
            >
              Báo cáo &amp; Đang theo dõi
            </Link>
            {isOps ? (
              <>
                <Link
                  href="/admin"
                  role="menuitem"
                  onClick={() => setOpen(false)}
                  className="block rounded-xl px-3 py-2 text-sm font-medium text-primary transition hover:bg-[#151e2c]"
                >
                  Trung tâm vận hành
                </Link>
                <Link
                  href="/dashboard"
                  role="menuitem"
                  onClick={() => setOpen(false)}
                  className="block rounded-xl px-3 py-2 text-sm font-medium text-slate-200 transition hover:bg-[#151e2c] hover:text-white"
                >
                  Phân tích điều phối
                </Link>
              </>
            ) : null}
          </div>

          <div className="mt-2 space-y-1 border-t border-white/[0.08] pt-2">
            <button
              type="button"
              role="menuitem"
              disabled={busyAction !== null}
              onClick={() => void handleSignOut()}
              className="block w-full rounded-xl px-3 py-2 text-left text-sm font-semibold text-rose-300 transition hover:bg-rose-500/12 disabled:opacity-60"
            >
              {busyAction === "single" ? "Đang đăng xuất..." : "Đăng xuất"}
            </button>
            <button
              type="button"
              role="menuitem"
              disabled={busyAction !== null}
              onClick={() => void handleSignOutAll()}
              className="block w-full rounded-xl px-3 py-2 text-left text-xs font-medium text-amber-300 transition hover:bg-amber-500/10 disabled:opacity-60"
            >
              {busyAction === "all" ? "Đang thu hồi mọi phiên..." : "Đăng xuất mọi thiết bị"}
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
