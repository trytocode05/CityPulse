"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useEffect, useState } from "react";
import { Brand } from "@/components/brand";
import { readAuthSession, register, writeAuthSession } from "@/lib/api";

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
    if (readAuthSession()) {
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
        error: "Vui lòng điền đầy đủ các trường bắt buộc.",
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
      router.push("/");
      router.refresh();
    } catch (error) {
      setState((current) => ({
        ...current,
        loading: false,
        error: error instanceof Error ? error.message : "Không thể tạo tài khoản lúc này.",
      }));
      return;
    }

    setState((current) => ({
      ...current,
      loading: false,
    }));
  }

  return (
    <main className="grid min-h-screen place-items-center p-6">
      <div className="panel w-full max-w-lg rounded-3xl p-6">
        <Brand />
        <h1 className="headline mt-5 text-3xl font-bold">Tạo tài khoản</h1>
        <p className="mt-2 text-sm text-text-secondary">
          Tạo tài khoản để gửi báo cáo, theo dõi tiến độ xử lý và nhận cập nhật sự cố.
        </p>
        <form className="mt-6 grid gap-4 sm:grid-cols-2" onSubmit={handleSubmit}>
          <input
            className="rounded-xl border border-outline-variant/35 bg-surface-high px-3 py-2 sm:col-span-2"
            placeholder="Họ và tên"
            value={state.fullName}
            onChange={(event) =>
              setState((current) => ({
                ...current,
                fullName: event.target.value,
              }))
            }
          />
          <input
            className="rounded-xl border border-outline-variant/35 bg-surface-high px-3 py-2 sm:col-span-2"
            placeholder="Email"
            type="email"
            value={state.email}
            onChange={(event) =>
              setState((current) => ({
                ...current,
                email: event.target.value,
              }))
            }
          />
          <input
            type="password"
            className="rounded-xl border border-outline-variant/35 bg-surface-high px-3 py-2"
            placeholder="Mật khẩu"
            value={state.password}
            onChange={(event) =>
              setState((current) => ({
                ...current,
                password: event.target.value,
              }))
            }
          />
          <input
            type="password"
            className="rounded-xl border border-outline-variant/35 bg-surface-high px-3 py-2"
            placeholder="Nhập lại mật khẩu"
            value={state.confirmPassword}
            onChange={(event) =>
              setState((current) => ({
                ...current,
                confirmPassword: event.target.value,
              }))
            }
          />
          {state.error ? (
            <p className="text-sm text-tertiary sm:col-span-2">{state.error}</p>
          ) : null}
          <button
            className="rounded-xl bg-linear-to-r from-primary to-primary-dim px-4 py-3 font-semibold text-[#00183f] sm:col-span-2"
            type="submit"
            disabled={state.loading}
          >
            {state.loading ? "Đang tạo tài khoản..." : "Tạo tài khoản"}
          </button>
        </form>
        <p className="mt-4 text-sm text-text-secondary">
          Đã có tài khoản?{" "}
          <Link href="/login" className="font-semibold text-primary">
            Đăng nhập
          </Link>
        </p>
      </div>
    </main>
  );
}
