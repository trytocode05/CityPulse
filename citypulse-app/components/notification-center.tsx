"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  getNotifications,
  getNotificationSummary,
  markNotificationRead,
  readAuthSession,
  subscribeIncidentEvents,
  type NotificationItem,
} from "@/lib/api";

type NotificationState = {
  open: boolean;
  loading: boolean;
  unreadCount: number;
  items: NotificationItem[];
  error: string | null;
};

export function NotificationCenter() {
  const [state, setState] = useState<NotificationState>({
    open: false,
    loading: false,
    unreadCount: 0,
    items: [],
    error: null,
  });
  const pendingRefreshTimeoutRef = useRef<number | null>(null);

  const loadNotifications = useCallback(async (open = false): Promise<void> => {
    const session = readAuthSession();
    if (!session?.token) {
      return;
    }

    try {
      setState((current) => ({ ...current, loading: true, error: null, open }));
      const [summary, items] = await Promise.all([
        getNotificationSummary(session.token),
        getNotifications(session.token, 12),
      ]);
      setState((current) => ({
        ...current,
        loading: false,
        unreadCount: summary.unreadCount,
        items,
        error: null,
        open,
      }));
    } catch (error) {
      setState((current) => ({
        ...current,
        loading: false,
        error: error instanceof Error ? error.message : "Không thể tải thông báo.",
        open,
      }));
    }
  }, []);

  useEffect(() => {
    void loadNotifications(false);

    const timer = window.setInterval(() => {
      void loadNotifications(false);
    }, 30_000);

    const stream = subscribeIncidentEvents(() => {
      if (pendingRefreshTimeoutRef.current !== null) {
        window.clearTimeout(pendingRefreshTimeoutRef.current);
      }

      pendingRefreshTimeoutRef.current = window.setTimeout(() => {
        void loadNotifications(state.open);
        pendingRefreshTimeoutRef.current = null;
      }, 800);
    });

    return () => {
      window.clearInterval(timer);
      stream.close();
      if (pendingRefreshTimeoutRef.current !== null) {
        window.clearTimeout(pendingRefreshTimeoutRef.current);
      }
    };
  }, [loadNotifications, state.open]);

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
      // The next sync cycle will reconcile state.
    }
  }

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => {
          const nextOpen = !state.open;
          void loadNotifications(nextOpen);
        }}
        className="relative rounded-xl border border-outline-variant/40 bg-surface-high px-3 py-2 text-sm font-semibold text-foreground transition hover:border-primary/70"
        aria-label="Thông báo"
      >
        Thông báo
        {state.unreadCount > 0 ? (
          <span className="absolute -right-2 -top-2 rounded-full bg-tertiary px-1.5 py-0.5 text-[10px] font-bold text-white">
            {state.unreadCount}
          </span>
        ) : null}
      </button>

      {state.open ? (
        <div className="absolute right-0 top-12 z-50 w-[min(360px,calc(100vw-2rem))] rounded-2xl border border-outline-variant/40 bg-surface-card p-3 shadow-2xl">
          <div className="flex items-center justify-between gap-3 border-b border-outline-variant/25 pb-3">
            <div>
              <p className="text-sm font-bold">Thông báo</p>
              <p className="text-xs text-text-secondary">{state.unreadCount} chưa đọc</p>
            </div>
            {state.loading ? <p className="text-xs text-text-secondary">Đang đồng bộ...</p> : null}
          </div>

          {state.error ? (
            <p className="mt-3 rounded-xl bg-[rgba(255,113,98,0.12)] px-3 py-2 text-xs text-tertiary">
              {state.error}
            </p>
          ) : null}

          <div className="mt-3 max-h-96 space-y-2 overflow-y-auto">
            {state.items.length === 0 && !state.loading ? (
              <p className="px-2 py-4 text-sm text-text-secondary">Chưa có thông báo nào.</p>
            ) : null}

            {state.items.map((item) => {
              const content = (
                <div
                  className={
                    item.read
                      ? "rounded-xl border border-outline-variant/25 bg-surface-high px-3 py-2"
                      : "rounded-xl border border-primary/35 bg-[rgba(133,173,255,0.12)] px-3 py-2"
                  }
                  onMouseEnter={() => {
                    void handleRead(item);
                  }}
                >
                  <p className="text-sm font-semibold text-foreground">{item.title}</p>
                  <p className="mt-1 text-xs leading-5 text-text-secondary">{item.message}</p>
                  <p className="mt-2 text-[11px] uppercase tracking-[0.14em] text-text-secondary">
                    {new Date(item.createdAt).toLocaleString("vi-VN")}
                  </p>
                </div>
              );

              return item.incidentId ? (
                <Link key={item.id} href={`/incidents/${item.incidentId}`}>
                  {content}
                </Link>
              ) : (
                <div key={item.id}>{content}</div>
              );
            })}
          </div>
        </div>
      ) : null}
    </div>
  );
}
