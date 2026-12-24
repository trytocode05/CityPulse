"use client";

import Link from "next/link";
import { type ReactNode, useEffect, useState } from "react";
import { Brand } from "@/components/brand";
import { NotificationCenter } from "@/components/notification-center";
import { SessionMenu } from "@/components/session-menu";
import { adminNav, primaryNav } from "@/lib/site-data";

export type AdminShellProps = {
  title: string;
  subtitle: string;
  activeHref: string;
  children: ReactNode;
  actions?: ReactNode;
};

export function AdminShell({
  title,
  subtitle,
  activeHref,
  children,
  actions,
}: AdminShellProps) {
  const [drawerOpen, setDrawerOpen] = useState(false);

  useEffect(() => {
    if (!drawerOpen) {
      return;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setDrawerOpen(false);
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [drawerOpen]);

  const secondaryLinks = primaryNav.filter(
    (item) => !adminNav.some((adminItem) => adminItem.href === item.href),
  );

  return (
    <div className="min-h-screen overflow-x-clip bg-[#06090f] text-slate-50 lg:flex">
      <aside className="hidden w-72 shrink-0 border-r border-white/[0.09] bg-[#0a0f18] p-5 lg:flex lg:flex-col">
        <div className="border-b border-white/[0.08] pb-5">
          <Brand />
          <div className="mt-4 inline-flex items-center gap-2 rounded-full border border-primary/25 bg-primary/10 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.2em] text-primary">
            <span className="h-1.5 w-1.5 rounded-full bg-primary" aria-hidden="true" />
            Trung tâm điều hành
          </div>
        </div>

        <nav aria-label="Điều hướng vận hành" className="mt-6 space-y-1.5">
          <p className="px-3 pb-1 text-[11px] font-bold uppercase tracking-[0.2em] text-text-secondary">
            Điều phối xử lý
          </p>
          {adminNav.map((item) => {
            const active = activeHref === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={
                  active
                    ? "flex items-center justify-between rounded-xl border border-primary/35 bg-primary/15 px-3.5 py-2.5 text-sm font-bold text-primary"
                    : "flex items-center justify-between rounded-xl border border-transparent px-3.5 py-2.5 text-sm font-medium text-text-secondary transition hover:border-white/[0.08] hover:bg-[#151e2c] hover:text-white"
                }
              >
                <span>{item.label}</span>
                {active ? <span className="h-1.5 w-1.5 rounded-full bg-primary" aria-hidden="true" /> : null}
              </Link>
            );
          })}
        </nav>

        <div className="mt-8 border-t border-white/[0.08] pt-5">
          <p className="px-3 pb-2 text-[11px] font-bold uppercase tracking-[0.2em] text-text-secondary">
            Khu vực công dân
          </p>
          <div className="space-y-1.5">
            {secondaryLinks.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="block rounded-xl border border-transparent px-3.5 py-2.5 text-sm font-medium text-text-secondary transition hover:border-white/[0.08] hover:bg-[#151e2c] hover:text-white"
              >
                {item.label}
              </Link>
            ))}
          </div>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 border-b border-white/[0.09] bg-[#06090f]/90 backdrop-blur-xl">
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3.5 sm:px-6 lg:px-8">
            <div className="flex min-w-0 items-center gap-3">
              <button
                type="button"
                onClick={() => setDrawerOpen((current) => !current)}
                aria-expanded={drawerOpen}
                aria-label={drawerOpen ? "Đóng menu vận hành" : "Mở menu vận hành"}
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/[0.09] bg-[#0d131d] text-slate-200 transition hover:border-primary/50 hover:text-white lg:hidden"
              >
                {drawerOpen ? (
                  <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M18 6 6 18M6 6l12 12" />
                  </svg>
                ) : (
                  <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M4 7h16M4 12h16M4 17h16" />
                  </svg>
                )}
              </button>
              <div className="lg:hidden">
                <Brand compact />
              </div>
              <div className="hidden items-center gap-2 rounded-full border border-white/[0.09] bg-[#0d131d] px-3 py-1.5 text-xs font-semibold text-text-secondary lg:inline-flex">
                <span className="h-2 w-2 rounded-full bg-emerald-400" aria-hidden="true" />
                <span>Hệ thống điều phối trực tuyến</span>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2.5">
              <NotificationCenter />
              <SessionMenu />
            </div>
          </div>

          {drawerOpen ? (
            <div className="border-t border-white/[0.09] bg-[#0d131d] px-4 py-3 lg:hidden">
              <p className="mb-2 text-[11px] font-bold uppercase tracking-[0.18em] text-text-secondary">
                Trung tâm vận hành
              </p>
              <nav aria-label="Điều hướng vận hành di động" className="grid grid-cols-1 gap-1.5">
                {[...adminNav, ...secondaryLinks].map((item) => {
                  const active = activeHref === item.href;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => setDrawerOpen(false)}
                      className={
                        active
                          ? "flex items-center justify-between rounded-xl border border-primary/35 bg-primary/15 px-3.5 py-2.5 text-sm font-bold text-primary"
                          : "flex items-center justify-between rounded-xl border border-white/[0.06] bg-[#151e2c]/60 px-3.5 py-2.5 text-sm font-medium text-slate-200 transition hover:border-white/[0.14] hover:text-white"
                      }
                    >
                      <span>{item.label}</span>
                      {active ? <span className="h-2 w-2 rounded-full bg-primary" aria-hidden="true" /> : null}
                    </Link>
                  );
                })}
              </nav>
            </div>
          ) : null}
        </header>

        <main className="mx-auto flex w-full max-w-6xl min-w-0 flex-col gap-7 px-4 py-7 sm:px-6 lg:px-8 lg:py-9">
          <section className="rounded-3xl border border-white/[0.09] bg-[#0d131d] p-5 shadow-[0_18px_45px_rgba(0,0,0,0.35)] sm:p-7">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
              <div className="min-w-0 space-y-2">
                <p className="text-xs font-bold uppercase tracking-[0.22em] text-primary">
                  Điều phối &amp; Giám sát SLA
                </p>
                <h1 className="text-2xl font-extrabold tracking-tight text-white sm:text-4xl">
                  {title}
                </h1>
                <p className="max-w-3xl text-sm leading-6 text-text-secondary sm:text-base sm:leading-7">
                  {subtitle}
                </p>
              </div>
              {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2.5">{actions}</div> : null}
            </div>
          </section>

          <div className="min-w-0">{children}</div>
        </main>
      </div>
    </div>
  );
}
