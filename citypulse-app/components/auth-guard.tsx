"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ApiError,
  AUTH_CHANGED_EVENT,
  AUTH_EXPIRED_EVENT,
  clearAuthSession,
  getCurrentSession,
  readAuthSession,
  writeAuthSession,
  type AuthSession,
  type UserRole,
} from "@/lib/api";
import { roleLabels } from "@/lib/site-data";

export type AuthGuardProps = {
  allowedRoles?: UserRole[];
  children: ReactNode;
  loadingLabel?: string;
};

type GuardStatus = "checking" | "authorized" | "forbidden" | "unauthenticated" | "error";

export function AuthGuard({
  allowedRoles,
  children,
  loadingLabel = "Đang xác thực phiên đăng nhập và phân quyền...",
}: AuthGuardProps) {
  const router = useRouter();
  const pathname = usePathname();
  const [status, setStatus] = useState<GuardStatus>("checking");
  const [session, setSession] = useState<AuthSession | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const redirectingRef = useRef(false);

  const rolesKey = useMemo(() => (allowedRoles ? [...allowedRoles].sort().join(",") : ""), [allowedRoles]);
  const allowedRoleList = useMemo(
    () => (rolesKey ? (rolesKey.split(",") as UserRole[]) : undefined),
    [rolesKey],
  );

  const buildLoginRedirectUrl = useCallback((): string => {
    const search = typeof window !== "undefined" ? window.location.search : "";
    const currentPath = `${pathname || "/"}${search}`;
    return `/login?next=${encodeURIComponent(currentPath)}`;
  }, [pathname]);

  const redirectToLogin = useCallback(() => {
    if (redirectingRef.current) {
      return;
    }
    redirectingRef.current = true;
    clearAuthSession();
    setSession(null);
    setStatus("unauthenticated");
    router.replace(buildLoginRedirectUrl());
  }, [buildLoginRedirectUrl, router]);

  const performValidation = useCallback(
    async (cancelledRef?: { current: boolean }) => {
      await Promise.resolve();
      if (cancelledRef?.current) {
        return;
      }

      redirectingRef.current = false;
      const stored = readAuthSession();

      if (!stored?.token) {
        redirectToLogin();
        return;
      }

      setStatus("checking");
      setErrorMessage(null);

      try {
        const freshSession = await getCurrentSession(stored.token);
        if (cancelledRef?.current) {
          return;
        }
        writeAuthSession(freshSession);
        setSession(freshSession);

        if (allowedRoleList && allowedRoleList.length > 0 && !allowedRoleList.includes(freshSession.role)) {
          setStatus("forbidden");
          return;
        }

        setStatus("authorized");
      } catch (error) {
        if (cancelledRef?.current) {
          return;
        }
        if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
          redirectToLogin();
          return;
        }
        setErrorMessage(
          error instanceof Error
            ? error.message
            : "Không thể xác minh phiên đăng nhập với máy chủ.",
        );
        setStatus("error");
      }
    },
    [allowedRoleList, redirectToLogin],
  );

  useEffect(() => {
    const cancelledRef = { current: false };
    const initTimer = window.setTimeout(() => {
      void performValidation(cancelledRef);
    }, 0);

    const handleExpired = () => {
      if (!cancelledRef.current) {
        redirectToLogin();
      }
    };

    const handleAuthChanged = () => {
      if (cancelledRef.current) {
        return;
      }
      const current = readAuthSession();
      if (!current?.token) {
        redirectToLogin();
      }
    };

    const handleStorage = (event: StorageEvent) => {
      if (cancelledRef.current) {
        return;
      }
      if (event.key !== null && event.key !== "citypulse_auth") {
        return;
      }
      const current = readAuthSession();
      if (!current?.token) {
        redirectToLogin();
      } else {
        void performValidation(cancelledRef);
      }
    };

    window.addEventListener(AUTH_EXPIRED_EVENT, handleExpired);
    window.addEventListener(AUTH_CHANGED_EVENT, handleAuthChanged);
    window.addEventListener("storage", handleStorage);

    return () => {
      cancelledRef.current = true;
      window.clearTimeout(initTimer);
      window.removeEventListener(AUTH_EXPIRED_EVENT, handleExpired);
      window.removeEventListener(AUTH_CHANGED_EVENT, handleAuthChanged);
      window.removeEventListener("storage", handleStorage);
    };
  }, [performValidation, redirectToLogin]);

  if (status === "authorized") {
    return <>{children}</>;
  }

  if (status === "forbidden") {
    const currentRoleLabel = session?.role ? roleLabels[session.role] ?? session.role : "Không xác định";
    const requiredRoleLabels = (allowedRoleList ?? [])
      .map((role) => roleLabels[role] ?? role)
      .join(", ");

    return (
      <div className="flex min-h-screen items-center justify-center bg-[#06090f] px-4 py-12 text-white">
        <div className="w-full max-w-lg rounded-3xl border border-white/[0.09] bg-[#0d131d] p-7 shadow-2xl">
          <div className="inline-flex items-center gap-2 rounded-full border border-rose-500/30 bg-rose-500/10 px-3 py-1 text-xs font-bold uppercase tracking-[0.18em] text-rose-300">
            <span className="h-2 w-2 rounded-full bg-rose-400" />
            Truy cập bị từ chối
          </div>
          <h1 className="mt-4 text-2xl font-extrabold tracking-tight text-white">
            403 — Không có quyền truy cập
          </h1>
          <p className="mt-2 text-sm leading-6 text-text-secondary">
            Tài khoản hiện tại của bạn đang ở vai trò{" "}
            <span className="font-semibold text-white">{currentRoleLabel}</span> nên không được phép mở trang
            này.
          </p>
          {requiredRoleLabels ? (
            <div className="mt-4 rounded-2xl border border-white/[0.08] bg-[#151e2c] px-4 py-3 text-xs leading-5 text-text-secondary">
              Quyền yêu cầu: <span className="font-semibold text-primary">{requiredRoleLabels}</span>
            </div>
          ) : null}
          <div className="mt-6 flex flex-wrap items-center gap-3">
            <Link
              href="/"
              className="inline-flex items-center justify-center rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-[#06090f] transition hover:brightness-110"
            >
              Quay về bản đồ chính
            </Link>
            <Link
              href="/profile"
              className="inline-flex items-center justify-center rounded-xl border border-white/[0.12] bg-[#151e2c] px-4 py-2.5 text-sm font-semibold text-white transition hover:border-primary/50"
            >
              Xem hồ sơ cá nhân
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (status === "error") {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#06090f] px-4 py-12 text-white">
        <div className="w-full max-w-md rounded-3xl border border-white/[0.09] bg-[#0d131d] p-7 shadow-2xl">
          <p className="text-xs font-bold uppercase tracking-[0.22em] text-amber-300">
            Lỗi xác thực phiên
          </p>
          <h1 className="mt-2 text-xl font-bold text-white">Không thể kiểm tra trạng thái đăng nhập</h1>
          <p className="mt-2 text-sm leading-6 text-text-secondary">
            {errorMessage ?? "Máy chủ tạm thời không phản hồi. Vui lòng thử lại."}
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => void performValidation()}
              className="rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-[#06090f] transition hover:brightness-110"
            >
              Thử lại
            </button>
            <button
              type="button"
              onClick={redirectToLogin}
              className="rounded-xl border border-white/[0.12] bg-[#151e2c] px-4 py-2.5 text-sm font-semibold text-white transition hover:border-primary/50"
            >
              Đăng nhập lại
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className="flex min-h-screen items-center justify-center bg-[#06090f] px-4 py-12 text-white"
      aria-busy="true"
      aria-live="polite"
    >
      <div className="w-full max-w-md rounded-3xl border border-white/[0.09] bg-[#0d131d] p-7 shadow-2xl">
        <div className="flex items-center gap-3">
          <span className="h-5 w-5 animate-spin rounded-full border-2 border-primary/30 border-t-primary" />
          <p className="text-sm font-semibold text-white">
            {status === "unauthenticated" ? "Đang chuyển tới trang đăng nhập..." : loadingLabel}
          </p>
        </div>
        <div className="mt-6 space-y-3">
          <div className="h-4 w-3/4 animate-pulse rounded-lg bg-[#151e2c]" />
          <div className="h-4 w-full animate-pulse rounded-lg bg-[#151e2c]" />
          <div className="h-24 w-full animate-pulse rounded-2xl bg-[#151e2c]" />
        </div>
      </div>
    </div>
  );
}
