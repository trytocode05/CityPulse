"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useEffect, useState } from "react";
import { Brand } from "@/components/brand";
import { readAuthSession, register, writeAuthSession } from "@/lib/api";
import { authHighlights } from "@/lib/site-data";

type RegisterState = {
  fullName: string;
  email: string;
  password: string;
  confirmPassword: string;
  error: string | null;
  loading: boolean;
};

export default function RegisterPage() {
  const router = useRouter();
  const [state, setState] = useState<RegisterState>({
    fullName: "",
    email: "",
    password: "",
    confirmPassword: "",
    error: null,
    loading: false,
  });

  useEffect(() => {
    const existing = readAuthSession();
    if (existing?.token) {
      router.replace("/");
    }
  }, [router]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();

    const fullName = state.fullName.trim();
    const email = state.email.trim().toLowerCase();
    const password = state.password;
    const confirmPassword = state.confirmPassword;

    if (!fullName || !email || !password || !confirmPassword) {
      setState((current) => ({
        ...current,
        error: "Vui lòng điền đầy đủ họ tên, email và mật khẩu.",
      }));
      return;
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setState((current) => ({
        ...current,
        error: "Địa chỉ email không đúng định dạng.",
      }));
      return;
    }

    if (password.length < 8) {
      setState((current) => ({
        ...current,
        error: "Mật khẩu phải có ít nhất 8 ký tự.",
      }));
      return;
    }

    if (password !== confirmPassword) {
      setState((current) => ({
        ...current,
        error: "Xác nhận mật khẩu không khớp.",
      }));
      return;
    }

    try {
      setState((current) => ({
        ...current,
        error: null,
        loading: true,
      }));
      const session = await register({ fullName, email, password });
      writeAuthSession(session);
      router.replace("/");
      router.refresh();
    } catch (error) {
      setState((current) => ({
        ...current,
        loading: false,
        error: error instanceof Error ? error.message : "Không thể tạo tài khoản lúc này.",
      }));
      return;
    }
  }

  return (
    <main className="city-grid-bg min-h-screen overflow-x-clip bg-[#06090f] text-slate-50">
      <div className="mx-auto grid min-h-screen max-w-[1440px] gap-6 px-4 py-5 sm:px-6 lg:grid-cols-[minmax(0,1.08fr)_480px] lg:px-8 lg:py-8">
        <section className="relative flex flex-col justify-between overflow-hidden rounded-3xl border border-white/[0.09] bg-[#0d131d] p-6 shadow-[0_28px_90px_rgba(0,0,0,0.45)] sm:p-8 lg:p-10">
          <div>
            <header className="flex flex-wrap items-center justify-between gap-4">
              <Brand />
              <Link
                href="/"
                className="rounded-xl border border-white/[0.1] bg-[#151e2c] px-4 py-2 text-sm font-semibold text-slate-200 transition hover:border-primary/50 hover:text-white"
              >
                Xem bản đồ công khai
              </Link>
            </header>

            <div className="mt-12 max-w-2xl lg:mt-16">
              <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.2em] text-emerald-300">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" aria-hidden="true" />
                Tham gia mạng lưới công dân số
              </div>
              <h1 className="mt-5 text-3xl font-extrabold leading-tight tracking-tight text-white sm:text-4xl lg:text-[3.1rem]">
                Cùng xây dựng đô thị an toàn và phản hồi nhanh hơn mỗi ngày.
              </h1>
              <p className="mt-4 text-base leading-7 text-text-secondary sm:text-lg sm:leading-8">
                Đăng ký tài khoản miễn phí để gửi báo cáo sự cố kèm ảnh, nhận cảnh báo theo khu vực và nghiệm thu kết quả xử lý thực tế.
              </p>
            </div>
          </div>

          <div className="mt-10 grid gap-3 sm:grid-cols-3">
            {authHighlights.map((item, index) => (
              <div
                key={item}
                className="rounded-2xl border border-white/[0.08] bg-[#151e2c]/75 p-4"
              >
                <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-primary">
                  Quyền lợi {index + 1}
                </p>
                <p className="mt-2 text-xs leading-5 text-text-secondary">{item}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="flex items-center justify-center">
          <div className="w-full rounded-3xl border border-white/[0.09] bg-[#0d131d] p-6 shadow-[0_24px_80px_rgba(0,0,0,0.5)] sm:p-8">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.2em] text-text-secondary">
                  Tài khoản công dân
                </p>
                <h2 className="mt-2 text-3xl font-extrabold tracking-tight text-white">
                  Tạo tài khoản
                </h2>
                <p className="mt-2 text-sm leading-6 text-text-secondary">
                  Hoàn tất thông tin bên dưới để bắt đầu phản ánh và theo dõi sự cố.
                </p>
              </div>
              <span className="shrink-0 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-bold text-emerald-300">
                Miễn phí
              </span>
            </div>

            <form className="mt-6 grid gap-4 sm:grid-cols-2" onSubmit={handleSubmit} noValidate>
              <div className="sm:col-span-2">
                <label htmlFor="register-fullname" className="block text-sm font-semibold text-slate-200">
                  Họ và tên
                </label>
                <input
                  id="register-fullname"
                  name="fullName"
                  autoComplete="name"
                  required
                  className="mt-2 h-12 w-full rounded-xl border border-white/[0.1] bg-[#151e2c] px-4 text-sm text-white outline-none transition placeholder:text-slate-500 focus:border-primary/70"
                  placeholder="Ví dụ: Nguyễn Văn An"
                  value={state.fullName}
                  onChange={(event) =>
                    setState((current) => ({
                      ...current,
                      fullName: event.target.value,
                      error: null,
                    }))
                  }
                />
              </div>

              <div className="sm:col-span-2">
                <label htmlFor="register-email" className="block text-sm font-semibold text-slate-200">
                  Email
                </label>
                <input
                  id="register-email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  required
                  className="mt-2 h-12 w-full rounded-xl border border-white/[0.1] bg-[#151e2c] px-4 text-sm text-white outline-none transition placeholder:text-slate-500 focus:border-primary/70"
                  placeholder="congdan@citypulse.vn"
                  value={state.email}
                  onChange={(event) =>
                    setState((current) => ({
                      ...current,
                      email: event.target.value,
                      error: null,
                    }))
                  }
                />
              </div>

              <div>
                <label htmlFor="register-password" className="block text-sm font-semibold text-slate-200">
                  Mật khẩu
                </label>
                <input
                  id="register-password"
                  name="password"
                  type="password"
                  autoComplete="new-password"
                  required
                  className="mt-2 h-12 w-full rounded-xl border border-white/[0.1] bg-[#151e2c] px-4 text-sm text-white outline-none transition placeholder:text-slate-500 focus:border-primary/70"
                  placeholder="Ít nhất 8 ký tự"
                  value={state.password}
                  onChange={(event) =>
                    setState((current) => ({
                      ...current,
                      password: event.target.value,
                      error: null,
                    }))
                  }
                />
              </div>

              <div>
                <label htmlFor="register-confirm" className="block text-sm font-semibold text-slate-200">
                  Nhập lại mật khẩu
                </label>
                <input
                  id="register-confirm"
                  name="confirmPassword"
                  type="password"
                  autoComplete="new-password"
                  required
                  className="mt-2 h-12 w-full rounded-xl border border-white/[0.1] bg-[#151e2c] px-4 text-sm text-white outline-none transition placeholder:text-slate-500 focus:border-primary/70"
                  placeholder="Xác nhận mật khẩu"
                  value={state.confirmPassword}
                  onChange={(event) =>
                    setState((current) => ({
                      ...current,
                      confirmPassword: event.target.value,
                      error: null,
                    }))
                  }
                />
              </div>

              {state.error ? (
                <div
                  role="alert"
                  className="rounded-xl border border-rose-500/35 bg-rose-500/12 px-4 py-3 text-sm font-medium text-rose-200 sm:col-span-2"
                >
                  {state.error}
                </div>
              ) : null}

              <button
                className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 text-sm font-bold text-[#06090f] shadow-[0_12px_32px_rgba(133,173,255,0.22)] transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-70 sm:col-span-2"
                type="submit"
                disabled={state.loading}
              >
                {state.loading ? (
                  <>
                    <span className="h-4 w-4 animate-spin rounded-full border-2 border-[#06090f]/30 border-t-[#06090f]" />
                    <span>Đang tạo tài khoản...</span>
                  </>
                ) : (
                  "Tạo tài khoản công dân"
                )}
              </button>
            </form>

            <div className="mt-6 border-t border-white/[0.08] pt-5 text-center text-sm text-text-secondary">
              Đã có tài khoản?{" "}
              <Link href="/login" className="font-bold text-primary transition hover:underline">
                Đăng nhập ngay
              </Link>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}
