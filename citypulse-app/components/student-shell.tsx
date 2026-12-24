"use client";

import Link from "next/link";
import { type ReactNode, useEffect, useState } from "react";
import { Brand } from "@/components/brand";
import { NotificationCenter } from "@/components/notification-center";
import { SessionMenu } from "@/components/session-menu";
import { primaryNav } from "@/lib/site-data";

export type StudentShellProps = {
  title: string;
  subtitle: string;
  activeHref: string;
  children: ReactNode;
  actions?: ReactNode;
};

export function StudentShell({
  title,
  subtitle,
  activeHref,
  children,
  actions,
}: StudentShellProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    if (!mobileMenuOpen) {
      return;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMobileMenuOpen(false);
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [mobileMenuOpen]);

  return (
    <div className="min-h-screen overflow-x-clip bg-[#06090f] text-slate-50">
      <header className="sticky top-0 z-40 border-b border-white/[0.09] bg-[#06090f]/90 backdrop-blur-xl">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3.5 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen((current) => !current)}
              aria-expanded={mobileMenuOpen}
              aria-label={mobileMenuOpen ? "Đóng điều hướng" : "Mở điều hướng"}
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/[0.09] bg-[#0d131d] text-slate-200 transition hover:border-primary/50 hover:text-white md:hidden"
            >
              {mobileMenuOpen ? (
                <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M18 6 6 18M6 6l12 12" />
                </svg>
              ) : (
                <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M4 7h16M4 12h16M4 17h16" />
                </svg>
              )}
            </button>
            <Brand compact />
          </div>

          <nav aria-label="Điều hướng chính" className="hidden items-center gap-1.5 md:flex">
            {primaryNav.map((item) => {
              const active = activeHref === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={
                    active
                      ? "rounded-xl border border-primary/35 bg-primary/15 px-3.5 py-2 text-sm font-bold text-primary transition"
                      : "rounded-xl border border-transparent px-3.5 py-2 text-sm font-medium text-text-secondary transition hover:border-white/[0.09] hover:bg-[#0d131d] hover:text-white"
                  }
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>

          <div className="flex shrink-0 items-center gap-2.5">
            <NotificationCenter />
            <SessionMenu />
          </div>
        </div>

        {mobileMenuOpen ? (
          <div className="border-t border-white/[0.09] bg-[#0d131d] px-4 py-3 md:hidden">
            <nav aria-label="Điều hướng di động" className="grid grid-cols-1 gap-1.5">
              {primaryNav.map((item) => {
                const active = activeHref === item.href;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMobileMenuOpen(false)}
                    className={
                      active
                        ? "flex items-center justify-between rounded-xl border border-primary/35 bg-primary/15 px-3.5 py-2.5 text-sm font-bold text-primary"
                        : "flex items-center justify-between rounded-xl border border-white/[0.06] bg-[#151e2c]/60 px-3.5 py-2.5 text-sm font-medium text-slate-200 transition hover:border-white/[0.14] hover:text-white"
                    }
                  >
                    <span>{item.label}</span>
                    {active ? (
                      <span className="h-2 w-2 rounded-full bg-primary" aria-hidden="true" />
                    ) : null}
                  </Link>
                );
              })}
            </nav>
          </div>
        ) : null}
      </header>

      <main className="mx-auto flex w-full max-w-7xl min-w-0 flex-col gap-7 px-4 py-7 sm:px-6 lg:px-8 lg:py-9">
        <section className="rounded-3xl border border-white/[0.09] bg-[#0d131d] p-5 shadow-[0_18px_45px_rgba(0,0,0,0.35)] sm:p-7">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
            <div className="min-w-0 space-y-2">
              <div className="inline-flex items-center gap-2 rounded-full border border-white/[0.09] bg-[#151e2c] px-3 py-1 text-[11px] font-bold uppercase tracking-[0.2em] text-primary">
                <span className="h-1.5 w-1.5 rounded-full bg-primary" aria-hidden="true" />
                Không gian công dân đô thị
              </div>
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
  );
}
