"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  AUTH_CHANGED_EVENT,
  AUTH_EXPIRED_EVENT,
  getNotifications,
  getNotificationSummary,
  markAllNotificationsRead,
  markNotificationRead,
  readAuthSession,
  subscribeIncidentStream,
  type NotificationItem,
  type NotificationType,
} from "@/lib/api";
import { notificationTypeLabels } from "@/lib/site-data";

type NotificationState = {
  open: boolean;
  loading: boolean;
  markingAll: boolean;
  unreadCount: number;
  items: NotificationItem[];
  error: string | null;
  signedIn: boolean;
};

function getNotificationBadgeTone(type: NotificationType): string {
  switch (type) {
    case "AREA_ALERT":
      return "border-amber-400/35 bg-amber-400/12 text-amber-200";
    case "SLA_ALERT":
    case "INCIDENT_REOPENED":
      return "border-rose-400/35 bg-rose-500/12 text-rose-200";
    case "RESOLUTION_VERIFIED":
      return "border-emerald-400/35 bg-emerald-500/12 text-emerald-200";
    default:
      return "border-primary/35 bg-primary/12 text-primary";
  }
}

export function NotificationCenter() {
  const [state, setState] = useState<NotificationState>({
    open: false,
    loading: false,
    markingAll: false,
    unreadCount: 0,
    items: [],
    error: null,
    signedIn: false,
  });
  const pendingRefreshTimeoutRef = useRef<number | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const loadNotifications = useCallback(async (open?: boolean): Promise<void> => {
    const session = readAuthSession();
    if (!session?.token) {
      setState((current) => ({
        ...current,
        signedIn: false,
        loading: false,
        unreadCount: 0,
        items: [],
        error: null,
        open: false,
      }));
      return;
    }

    try {
      setState((current) => ({
        ...current,
        signedIn: true,
        loading: true,
        error: null,
        open: open ?? current.open,
      }));
      const [summary, items] = await Promise.all([
        getNotificationSummary(session.token),
        getNotifications(session.token, 18),
      ]);
      setState((current) => ({
        ...current,
        signedIn: true,
        loading: false,
        unreadCount: summary.unreadCount,
        items,
        error: null,
        open: open ?? current.open,
      }));
    } catch (error) {
      const stillSignedIn = Boolean(readAuthSession()?.token);
      setState((current) => ({
        ...current,
        signedIn: stillSignedIn,
        loading: false,
        error: error instanceof Error ? error.message : "Không thể tải thông báo.",
        open: stillSignedIn ? (open ?? current.open) : false,
      }));
    }
  }, []);

  useEffect(() => {
    void loadNotifications(false);

    const timer = window.setInterval(() => {
      void loadNotifications();
    }, 30_000);

    const scheduleRefresh = () => {
      if (pendingRefreshTimeoutRef.current !== null) {
        window.clearTimeout(pendingRefreshTimeoutRef.current);
      }
      pendingRefreshTimeoutRef.current = window.setTimeout(() => {
        void loadNotifications();
        pendingRefreshTimeoutRef.current = null;
      }, 600);
    };

    const handleAuthSync = () => {
      void loadNotifications(false);
    };

    const stream = subscribeIncidentStream({
      onIncidentChanged: scheduleRefresh,
      onNotificationCreated: scheduleRefresh,
      onSlaAlert: scheduleRefresh,
    });

    window.addEventListener(AUTH_CHANGED_EVENT, handleAuthSync);
    window.addEventListener(AUTH_EXPIRED_EVENT, handleAuthSync);
    window.addEventListener("storage", handleAuthSync);

    return () => {
      window.clearInterval(timer);
      stream.close();
      window.removeEventListener(AUTH_CHANGED_EVENT, handleAuthSync);
      window.removeEventListener(AUTH_EXPIRED_EVENT, handleAuthSync);
      window.removeEventListener("storage", handleAuthSync);
      if (pendingRefreshTimeoutRef.current !== null) {
        window.clearTimeout(pendingRefreshTimeoutRef.current);
      }
    };
  }, [loadNotifications]);

  useEffect(() => {
    if (!state.open) {
      return;
    }
    const handlePointerDown = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setState((current) => ({ ...current, open: false }));
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setState((current) => ({ ...current, open: false }));
      }
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [state.open]);

  async function handleRead(item: NotificationItem): Promise<void> {
    const token = readAuthSession()?.token;
    if (!token || item.read) {
      return;
    }

    try {
      const updated = await markNotificationRead(item.id, token);
      setState((current) => ({
        ...current,
        unreadCount: Math.max(0, current.unreadCount - 1),
        items: current.items.map((entry) => (entry.id === item.id ? updated : entry)),
      }));
    } catch {
      // Sẽ đồng bộ lại ở chu kỳ tiếp theo
    }
  }

  async function handleMarkAllRead(): Promise<void> {
    const token = readAuthSession()?.token;
    if (!token || state.unreadCount === 0) {
      return;
    }

    try {
      setState((current) => ({ ...current, markingAll: true, error: null }));
      const summary = await markAllNotificationsRead(token);
      setState((current) => ({
        ...current,
        markingAll: false,
        unreadCount: summary.unreadCount,
        items: current.items.map((item) => ({
          ...item,
          read: true,
          readAt: item.readAt ?? new Date().toISOString(),
        })),
      }));
    } catch (error) {
      setState((current) => ({
        ...current,
        markingAll: false,
        error: error instanceof Error ? error.message : "Không thể đánh dấu tất cả đã đọc.",
      }));
    }
  }

  if (!state.signedIn) {
    return null;
  }

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => {
          const nextOpen = !state.open;
          void loadNotifications(nextOpen);
        }}
        aria-expanded={state.open}
        aria-label="Thông báo"
        className="relative inline-flex items-center gap-2 rounded-xl border border-white/[0.1] bg-[#151e2c] px-3 py-2 text-sm font-semibold text-white transition hover:border-primary/60"
      >
        <svg
          viewBox="0 0 24 24"
          className="h-4 w-4 text-primary"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          aria-hidden="true"
        >
          <path d="M15 17h5l-1.4-1.4A2 2 0 0 1 18 14.2V11a6 6 0 1 0-12 0v3.2c0 .5-.2 1-.6 1.4L4 17h5" />
          <path d="M9 17v1a3 3 0 0 0 6 0v-1" />
        </svg>
        <span className="hidden sm:inline">Thông báo</span>
        {state.unreadCount > 0 ? (
          <span className="inline-flex min-w-5 items-center justify-center rounded-full bg-rose-500 px-1.5 py-0.5 text-[10px] font-bold text-white">
            {state.unreadCount > 99 ? "99+" : state.unreadCount}
          </span>
        ) : null}
      </button>

      {state.open ? (
        <div className="absolute right-0 top-12 z-50 w-[min(380px,calc(100vw-1.5rem))] rounded-2xl border border-white/[0.1] bg-[#0d131d] p-3 shadow-[0_24px_60px_rgba(0,0,0,0.65)]">
          <div className="flex items-center justify-between gap-2 border-b border-white/[0.08] pb-3">
            <div>
              <p className="text-sm font-bold text-white">Thông báo hệ thống</p>
              <p className="text-xs text-text-secondary">
                {state.unreadCount > 0 ? `${state.unreadCount} thông báo chưa đọc` : "Đã đọc toàn bộ"}
              </p>
            </div>
            <div className="flex items-center gap-2">
              {state.unreadCount > 0 ? (
                <button
                  type="button"
                  onClick={() => void handleMarkAllRead()}
                  disabled={state.markingAll}
                  className="rounded-lg border border-primary/40 bg-primary/10 px-2.5 py-1 text-xs font-semibold text-primary transition hover:bg-primary/20 disabled:opacity-60"
                >
                  {state.markingAll ? "Đang xử lý..." : "Đọc tất cả"}
                </button>
              ) : null}
            </div>
          </div>

          {state.error ? (
            <div className="mt-3 flex items-center justify-between gap-3 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
              <span>{state.error}</span>
              <button
                type="button"
                onClick={() => void loadNotifications(true)}
                className="shrink-0 font-bold text-white underline underline-offset-2"
              >
                Thử lại
              </button>
            </div>
          ) : null}

          <div className="mt-3 max-h-96 space-y-2 overflow-y-auto pr-0.5">
            {state.loading && state.items.length === 0 ? (
              <div className="space-y-2 py-1" aria-label="Đang tải thông báo">
                <div className="h-16 animate-pulse rounded-xl bg-[#151e2c]" />
                <div className="h-16 animate-pulse rounded-xl bg-[#151e2c]" />
                <div className="h-16 animate-pulse rounded-xl bg-[#151e2c]" />
              </div>
            ) : null}

            {!state.loading && state.items.length === 0 && !state.error ? (
              <div className="rounded-xl border border-white/[0.06] bg-[#151e2c]/50 px-4 py-6 text-center">
                <p className="text-sm font-semibold text-white">Chưa có thông báo nào</p>
                <p className="mt-1 text-xs text-text-secondary">
                  Theo dõi sự cố hoặc thiết lập khu vực quan tâm để nhận cảnh báo tức thì.
                </p>
              </div>
            ) : null}

            {state.items.map((item) => {
              const typeLabel = notificationTypeLabels[item.type] ?? "Thông báo";
              const badgeTone = getNotificationBadgeTone(item.type);
              const isAreaAlert = item.type === "AREA_ALERT";

              const card = (
                <div
                  className={
                    item.read
                      ? "rounded-xl border border-white/[0.07] bg-[#151e2c]/65 px-3 py-2.5 transition hover:border-white/[0.14]"
                      : isAreaAlert
                        ? "rounded-xl border border-amber-400/35 bg-amber-500/10 px-3 py-2.5 transition hover:border-amber-400/60"
                        : "rounded-xl border border-primary/35 bg-primary/10 px-3 py-2.5 transition hover:border-primary/60"
                  }
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.12em] ${badgeTone}`}
                    >
                      {typeLabel}
                    </span>
                    {!item.read ? (
                      <button
                        type="button"
                        onClick={(event) => {
                          event.preventDefault();
                          event.stopPropagation();
                          void handleRead(item);
                        }}
                        className="text-[11px] font-semibold text-primary hover:underline"
                      >
                        Đánh dấu đã đọc
                      </button>
                    ) : null}
                  </div>

                  <p className="mt-1.5 text-sm font-semibold text-white">{item.title}</p>
                  <p className="mt-1 text-xs leading-5 text-text-secondary">{item.message}</p>
                  <p className="mt-2 text-[11px] uppercase tracking-[0.12em] text-slate-400">
                    {new Date(item.createdAt).toLocaleString("vi-VN")}
                  </p>
                </div>
              );

              return item.incidentId ? (
                <Link
                  key={item.id}
                  href={`/incidents/${item.incidentId}`}
                  onClick={() => {
                    void handleRead(item);
                    setState((current) => ({ ...current, open: false }));
                  }}
                  className="block"
                >
                  {card}
                </Link>
              ) : (
                <div
                  key={item.id}
                  onClick={() => {
                    if (!item.read) {
                      void handleRead(item);
                    }
                  }}
                >
                  {card}
                </div>
              );
            })}
          </div>
        </div>
      ) : null}
    </div>
  );
}
