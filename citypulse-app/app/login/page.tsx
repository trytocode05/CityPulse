"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { FormEvent, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { Brand } from "@/components/brand";
import {
  forgotPassword,
  login,
  loginWithSocial,
  readAuthSession,
  resetPassword,
  writeAuthSession,
} from "@/lib/api";
import { authHighlights } from "@/lib/site-data";

type LoginState = {
  email: string;
  password: string;
  error: string | null;
  loading: boolean;
};

type SocialProvider = "GOOGLE" | "FACEBOOK";

type SocialState = {
  activeProvider: SocialProvider | null;
  googleReady: boolean;
  facebookReady: boolean;
};

type GoogleTokenResponse = {
  access_token?: string;
};

type GoogleTokenClient = {
  requestAccessToken: () => void;
};

declare global {
  interface Window {
    google?: {
      accounts: {
        oauth2: {
          initTokenClient: (config: {
            client_id: string;
            scope: string;
            callback: (response: GoogleTokenResponse) => void;
          }) => GoogleTokenClient;
        };
      };
    };
    FB?: {
      init: (config: {
        appId: string;
        cookie: boolean;
        xfbml: boolean;
        version: string;
      }) => void;
      login: (
        callback: (response: { authResponse?: { accessToken?: string } }) => void,
        options?: { scope?: string },
      ) => void;
    };
    fbAsyncInit?: () => void;
  }
}

const GOOGLE_CLIENT_ID = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID?.trim() ?? "";
const FACEBOOK_APP_ID = process.env.NEXT_PUBLIC_FACEBOOK_APP_ID?.trim() ?? "";

function resolveSafeNextPath(rawNext: string | null): string {
  if (!rawNext) {
    return "/";
  }
  const trimmed = rawNext.trim();
  if (
    !trimmed.startsWith("/") ||
    trimmed.startsWith("//") ||
    /[\u0000-\u001f\u007f\\]/.test(trimmed)
  ) {
    return "/";
  }
  try {
    const parsed = new URL(trimmed, "https://citypulse.local");
    if (
      parsed.origin !== "https://citypulse.local" ||
      !parsed.pathname.startsWith("/") ||
      parsed.pathname.startsWith("//")
    ) {
      return "/";
    }
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return "/";
  }
}

function loadExternalScript(id: string, src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const existing = document.getElementById(id) as HTMLScriptElement | null;
    if (existing) {
      if (existing.dataset.loaded === "true") {
        resolve();
        return;
      }

      existing.addEventListener("load", () => resolve(), { once: true });
      existing.addEventListener("error", () => reject(new Error(`Không thể tải ${src}`)), { once: true });
      return;
    }

    const script = document.createElement("script");
    script.id = id;
    script.src = src;
    script.async = true;
    script.defer = true;
    script.addEventListener(
      "load",
      () => {
        script.dataset.loaded = "true";
        resolve();
      },
      { once: true },
    );
    script.addEventListener("error", () => reject(new Error(`Không thể tải ${src}`)), { once: true });
    document.head.appendChild(script);
  });
}

function LoginPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const safeNextPath = resolveSafeNextPath(searchParams.get("next"));
  const googleClientRef = useRef<GoogleTokenClient | null>(null);

  const [state, setState] = useState<LoginState>({
    email: "",
    password: "",
    error: null,
    loading: false,
  });
  const [social, setSocial] = useState<SocialState>({
    activeProvider: null,
    googleReady: false,
    facebookReady: false,
  });
  const [forgotOpen, setForgotOpen] = useState(false);
  const [forgotStep, setForgotStep] = useState<"request" | "reset">("request");
  const [forgotEmail, setForgotEmail] = useState("");
  const [resetToken, setResetToken] = useState("");
  const [resetNewPassword, setResetNewPassword] = useState("");
  const [forgotLoading, setForgotLoading] = useState(false);
  const [forgotError, setForgotError] = useState<string | null>(null);
  const [forgotMessage, setForgotMessage] = useState<string | null>(null);
  const socialConfigured = GOOGLE_CLIENT_ID.length > 0 || FACEBOOK_APP_ID.length > 0;

  useEffect(() => {
    const existing = readAuthSession();
    if (existing?.token) {
      router.replace(safeNextPath);
    }
  }, [router, safeNextPath]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();

    const email = state.email.trim().toLowerCase();
    const password = state.password;

    if (!email || !password) {
      setState((current) => ({
        ...current,
        error: "Vui lòng nhập đầy đủ email và mật khẩu.",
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

    try {
      setState((current) => ({
        ...current,
        loading: true,
        error: null,
      }));
      const session = await login({ email, password });
      writeAuthSession(session);
      router.replace(safeNextPath);
      router.refresh();
    } catch (error) {
      setState((current) => ({
        ...current,
        loading: false,
        error: error instanceof Error ? error.message : "Email hoặc mật khẩu không chính xác.",
      }));
      return;
    }
  }

  const handleSocialLogin = useCallback(
    async (provider: SocialProvider, accessToken: string): Promise<void> => {
      try {
        setState((current) => ({
          ...current,
          error: null,
          loading: true,
        }));
        setSocial((current) => ({
          ...current,
          activeProvider: provider,
        }));

        const session = await loginWithSocial({ provider, accessToken });
        writeAuthSession(session);
        router.replace(safeNextPath);
        router.refresh();
      } catch (error) {
        setState((current) => ({
          ...current,
          error: error instanceof Error ? error.message : "Không thể đăng nhập bằng tài khoản mạng xã hội.",
          loading: false,
        }));
        setSocial((current) => ({
          ...current,
          activeProvider: null,
        }));
        return;
      }

      setState((current) => ({
        ...current,
        loading: false,
      }));
      setSocial((current) => ({
        ...current,
        activeProvider: null,
      }));
    },
    [router, safeNextPath],
  );

  useEffect(() => {
    let cancelled = false;

    async function setupGoogle(): Promise<void> {
      if (!GOOGLE_CLIENT_ID) {
        return;
      }

      try {
        await loadExternalScript("citypulse-google-sdk", "https://accounts.google.com/gsi/client");
        if (cancelled || !window.google) {
          return;
        }

        googleClientRef.current = window.google.accounts.oauth2.initTokenClient({
          client_id: GOOGLE_CLIENT_ID,
          scope: "openid email profile",
          callback: (response) => {
            if (!response.access_token) {
              setState((current) => ({
                ...current,
                error: "Đăng nhập Google không thành công. Vui lòng thử lại.",
              }));
              setSocial((current) => ({ ...current, activeProvider: null }));
              return;
            }

            void handleSocialLogin("GOOGLE", response.access_token);
          },
        });

        setSocial((current) => ({ ...current, googleReady: true }));
      } catch {
        if (!cancelled) {
          setState((current) => ({
            ...current,
            error: "Không thể tải Google Sign-In trên trình duyệt này.",
          }));
        }
      }
    }

    async function setupFacebook(): Promise<void> {
      if (!FACEBOOK_APP_ID) {
        return;
      }

      window.fbAsyncInit = () => {
        window.FB?.init({
          appId: FACEBOOK_APP_ID,
          cookie: false,
          xfbml: false,
          version: "v23.0",
        });
        if (!cancelled) {
          setSocial((current) => ({ ...current, facebookReady: true }));
        }
      };

      try {
        await loadExternalScript("citypulse-facebook-sdk", "https://connect.facebook.net/en_US/sdk.js");
      } catch {
        if (!cancelled) {
          setState((current) => ({
            ...current,
            error: "Không thể tải đăng nhập Facebook trên trình duyệt này.",
          }));
        }
      }
    }

    void setupGoogle();
    void setupFacebook();

    return () => {
      cancelled = true;
    };
  }, [handleSocialLogin]);

  function handleGoogleLogin(): void {
    if (!social.googleReady || !googleClientRef.current) {
      setState((current) => ({
        ...current,
        error: "Đăng nhập Google chưa sẵn sàng. Hãy kiểm tra NEXT_PUBLIC_GOOGLE_CLIENT_ID.",
      }));
      return;
    }

    setSocial((current) => ({ ...current, activeProvider: "GOOGLE" }));
    googleClientRef.current.requestAccessToken();
  }

  function handleFacebookLogin(): void {
    if (!social.facebookReady || !window.FB) {
      setState((current) => ({
        ...current,
        error: "Đăng nhập Facebook chưa sẵn sàng. Hãy kiểm tra NEXT_PUBLIC_FACEBOOK_APP_ID.",
      }));
      return;
    }

    setSocial((current) => ({ ...current, activeProvider: "FACEBOOK" }));
    window.FB.login(
      (response) => {
        const accessToken = response.authResponse?.accessToken;
        if (!accessToken) {
          setState((current) => ({
            ...current,
            error: "Đăng nhập Facebook không thành công. Vui lòng thử lại.",
          }));
          setSocial((current) => ({ ...current, activeProvider: null }));
          return;
        }
        void handleSocialLogin("FACEBOOK", accessToken);
      },
      { scope: "public_profile,email" },
    );
  }

  return (
    <main className="city-grid-bg min-h-screen overflow-x-clip bg-[#06090f] text-slate-50">
      <div className="mx-auto grid min-h-screen max-w-[1440px] gap-6 px-4 py-5 sm:px-6 lg:grid-cols-[minmax(0,1.12fr)_460px] lg:px-8 lg:py-8">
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

            <div className="mt-12 max-w-3xl lg:mt-16">
              <div className="inline-flex items-center gap-2 rounded-full border border-primary/25 bg-primary/10 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.2em] text-primary">
                <span className="h-1.5 w-1.5 rounded-full bg-primary" aria-hidden="true" />
                Trung tâm truy cập công dân &amp; điều phối
              </div>
              <h1 className="mt-5 text-3xl font-extrabold leading-tight tracking-tight text-white sm:text-4xl lg:text-[3.25rem]">
                Đăng nhập để theo dõi và điều phối sự cố đô thị theo thời gian thực.
              </h1>
              <p className="mt-4 max-w-2xl text-base leading-7 text-text-secondary sm:text-lg sm:leading-8">
                Một không gian trực quan cho người dân gửi phản ánh, theo dõi khu vực quan tâm và cho đội vận hành xử lý đúng cam kết SLA.
              </p>
            </div>
          </div>

          <div className="mt-10 space-y-4">
            <div className="grid gap-4 md:grid-cols-3">
              {[
                [
                  "Bản đồ đô thị trực tiếp",
                  "Theo dõi các sự cố đang mở, tuyến đường chỉ dẫn đến hiện trường và điểm nóng theo quận/huyện.",
                ],
                [
                  "AI hỗ trợ nhận diện",
                  "Tải ảnh hiện trường để AI tự động đề xuất phân loại sự cố, mức độ ưu tiên và khung đối tượng.",
                ],
                [
                  "Cảnh báo theo khu vực",
                  "Lưu khu vực quan tâm để nhận thông báo tức thì khi phát sinh sự cố mới hoặc hoàn tất khắc phục.",
                ],
              ].map(([title, body]) => (
                <article
                  key={title}
                  className="rounded-2xl border border-white/[0.08] bg-[#151e2c]/80 p-5"
                >
                  <p className="text-sm font-bold text-white">{title}</p>
                  <p className="mt-2 text-sm leading-6 text-text-secondary">{body}</p>
                </article>
              ))}
            </div>

            <div className="grid gap-3 md:grid-cols-3">
              {authHighlights.map((item, index) => (
                <div
                  key={item}
                  className="rounded-2xl border border-white/[0.07] bg-[#0a0f18] px-4 py-3.5"
                >
                  <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-primary">
                    Tính năng {index + 1}
                  </p>
                  <p className="mt-2 text-xs leading-5 text-text-secondary">{item}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="flex items-center justify-center">
          <div className="w-full rounded-3xl border border-white/[0.09] bg-[#0d131d] p-6 shadow-[0_24px_80px_rgba(0,0,0,0.5)] sm:p-8">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.2em] text-text-secondary">
                  Chào mừng trở lại
                </p>
                <h2 className="mt-2 text-3xl font-extrabold tracking-tight text-white">Đăng nhập</h2>
                <p className="mt-2 text-sm leading-6 text-text-secondary">
                  Xác thực phiên làm việc để báo cáo, theo dõi hoặc điều phối sự cố.
                </p>
              </div>
              <span className="shrink-0 rounded-full border border-primary/25 bg-primary/10 px-3 py-1 text-xs font-bold text-primary">
                Bảo mật JWT
              </span>
            </div>

            {safeNextPath !== "/" ? (
              <div className="mt-4 rounded-2xl border border-primary/25 bg-primary/10 px-4 py-3 text-xs leading-5 text-slate-200">
                Sau khi đăng nhập, bạn sẽ được chuyển tiếp tới:{" "}
                <span className="font-bold text-primary">{safeNextPath}</span>
              </div>
            ) : null}

            <div className="mt-6 grid grid-cols-3 gap-2.5 rounded-2xl border border-white/[0.08] bg-[#151e2c]/70 p-2.5">
              {[
                ["24/7", "Giám sát"],
                ["AI", "Nhận diện"],
                ["SLA", "Minh bạch"],
              ].map(([value, label]) => (
                <div key={label} className="rounded-xl bg-[#0a0f18] px-2.5 py-2.5 text-center">
                  <p className="text-base font-extrabold text-white">{value}</p>
                  <p className="mt-0.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-text-secondary">
                    {label}
                  </p>
                </div>
              ))}
            </div>

            <form className="mt-6 space-y-4" onSubmit={handleSubmit} noValidate>
              <div>
                <label htmlFor="login-email" className="block text-sm font-semibold text-slate-200">
                  Email tài khoản
                </label>
                <input
                  id="login-email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  required
                  className="mt-2 h-12 w-full rounded-xl border border-white/[0.1] bg-[#151e2c] px-4 text-sm text-white outline-none transition placeholder:text-slate-500 focus:border-primary/70"
                  placeholder="name@citypulse.local"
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
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="login-password" className="block text-sm font-semibold text-slate-200">
                    Mật khẩu
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setForgotOpen(true);
                      setForgotEmail(state.email);
                      setForgotError(null);
                      setForgotMessage(null);
                    }}
                    className="text-xs font-semibold text-primary transition hover:underline"
                  >
                    Quên mật khẩu?
                  </button>
                </div>
                <input
                  id="login-password"
                  name="password"
                  type="password"
                  autoComplete="current-password"
                  required
                  className="mt-2 h-12 w-full rounded-xl border border-white/[0.1] bg-[#151e2c] px-4 text-sm text-white outline-none transition placeholder:text-slate-500 focus:border-primary/70"
                  placeholder="Nhập mật khẩu của bạn"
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

              {state.error ? (
                <div
                  role="alert"
                  className="rounded-xl border border-rose-500/35 bg-rose-500/12 px-4 py-3 text-sm font-medium text-rose-200"
                >
                  {state.error}
                </div>
              ) : null}

              <button
                className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 text-sm font-bold text-[#06090f] shadow-[0_12px_32px_rgba(133,173,255,0.22)] transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-70"
                type="submit"
                disabled={state.loading || social.activeProvider !== null}
              >
                {state.loading && social.activeProvider === null ? (
                  <>
                    <span className="h-4 w-4 animate-spin rounded-full border-2 border-[#06090f]/30 border-t-[#06090f]" />
                    <span>Đang xác thực...</span>
                  </>
                ) : (
                  "Đăng nhập bằng email"
                )}
              </button>
            </form>

            {socialConfigured ? (
              <>
                <div className="mt-6 flex items-center gap-3">
                  <div className="h-px flex-1 bg-white/[0.09]" />
                  <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-text-secondary">
                    Hoặc tiếp tục với
                  </span>
                  <div className="h-px flex-1 bg-white/[0.09]" />
                </div>

                <div className="mt-4 flex items-center justify-center gap-4">
                  {GOOGLE_CLIENT_ID ? (
                    <button
                      type="button"
                      onClick={handleGoogleLogin}
                      disabled={state.loading || social.activeProvider !== null}
                      className="flex h-12 w-12 items-center justify-center rounded-full border border-white/15 bg-white transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-55"
                      title="Đăng nhập với Google"
                      aria-label="Đăng nhập với Google"
                    >
                      {social.activeProvider === "GOOGLE" && state.loading ? (
                        <span className="h-4 w-4 animate-spin rounded-full border-2 border-slate-400 border-t-slate-800" />
                      ) : (
                        <Image src="/google-mark.svg" alt="" width={24} height={24} className="h-6 w-6" />
                      )}
                    </button>
                  ) : null}

                  {FACEBOOK_APP_ID ? (
                    <button
                      type="button"
                      onClick={handleFacebookLogin}
                      disabled={state.loading || social.activeProvider !== null}
                      className="flex h-12 w-12 items-center justify-center rounded-full border border-[#1877f2]/40 bg-[#1877f2] transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-55"
                      title="Đăng nhập với Facebook"
                      aria-label="Đăng nhập với Facebook"
                    >
                      {social.activeProvider === "FACEBOOK" && state.loading ? (
                        <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" />
                      ) : (
                        <Image src="/facebook-mark.svg" alt="" width={24} height={24} className="h-6 w-6" />
                      )}
                    </button>
                  ) : null}
                </div>
              </>
            ) : null}

            <div className="mt-6 border-t border-white/[0.08] pt-5 text-center text-sm text-text-secondary">
              Chưa có tài khoản CityPulse?{" "}
              <Link href="/register" className="font-bold text-primary transition hover:underline">
                Tạo tài khoản mới
              </Link>
            </div>
          </div>
        </section>
      </div>

      {forgotOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="forgot-password-title"
          className="fixed inset-0 z-50 grid place-items-center bg-black/75 p-4 backdrop-blur-sm"
        >
          <div className="w-full max-w-md rounded-3xl border border-white/[0.1] bg-[#0d131d] p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 id="forgot-password-title" className="text-xl font-bold text-white">
                  Khôi phục mật khẩu
                </h3>
                <p className="mt-1 text-xs leading-5 text-text-secondary">
                  {forgotStep === "request"
                    ? "Nhập email đã đăng ký để yêu cầu mã đặt lại mật khẩu."
                    : "Nhập mã đặt lại và mật khẩu mới cho tài khoản của bạn."}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setForgotOpen(false)}
                className="rounded-lg border border-white/[0.1] bg-[#151e2c] px-2.5 py-1 text-xs font-semibold text-text-secondary hover:text-white"
              >
                Đóng
              </button>
            </div>

            {forgotError ? (
              <p className="mt-3 rounded-xl border border-rose-500/35 bg-rose-500/12 px-3 py-2 text-xs text-rose-200">
                {forgotError}
              </p>
            ) : null}
            {forgotMessage ? (
              <p className="mt-3 rounded-xl border border-emerald-500/35 bg-emerald-500/12 px-3 py-2 text-xs text-emerald-200">
                {forgotMessage}
              </p>
            ) : null}

            {forgotStep === "request" ? (
              <form
                className="mt-4 space-y-3"
                onSubmit={(event) => {
                  event.preventDefault();
                  void (async () => {
                    if (!forgotEmail.trim()) {
                      setForgotError("Vui lòng nhập địa chỉ email.");
                      return;
                    }
                    try {
                      setForgotLoading(true);
                      setForgotError(null);
                      const response = await forgotPassword(forgotEmail.trim().toLowerCase());
                      setForgotMessage(response.message);
                      if (response.devResetToken) {
                        setResetToken(response.devResetToken);
                      }
                      setForgotStep("reset");
                    } catch (err) {
                      setForgotError(err instanceof Error ? err.message : "Không thể gửi yêu cầu khôi phục.");
                    } finally {
                      setForgotLoading(false);
                    }
                  })();
                }}
              >
                <input
                  type="email"
                  className="h-11 w-full rounded-xl border border-white/[0.1] bg-[#151e2c] px-3.5 text-sm text-white outline-none focus:border-primary/60"
                  placeholder="Email tài khoản"
                  value={forgotEmail}
                  onChange={(event) => setForgotEmail(event.target.value)}
                />
                <div className="flex items-center justify-between gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setForgotStep("reset")}
                    className="text-xs font-semibold text-primary hover:underline"
                  >
                    Đã có mã khôi phục
                  </button>
                  <button
                    type="submit"
                    disabled={forgotLoading}
                    className="rounded-xl bg-primary px-4 py-2 text-sm font-bold text-[#06090f] disabled:opacity-60"
                  >
                    {forgotLoading ? "Đang gửi..." : "Gửi mã khôi phục"}
                  </button>
                </div>
              </form>
            ) : (
              <form
                className="mt-4 space-y-3"
                onSubmit={(event) => {
                  event.preventDefault();
                  void (async () => {
                    if (!resetToken.trim() || resetNewPassword.length < 8) {
                      setForgotError("Vui lòng nhập mã khôi phục và mật khẩu mới ít nhất 8 ký tự.");
                      return;
                    }
                    try {
                      setForgotLoading(true);
                      setForgotError(null);
                      const response = await resetPassword({
                        token: resetToken.trim(),
                        newPassword: resetNewPassword,
                      });
                      setForgotMessage(
                        response.message || "Đặt lại mật khẩu thành công. Bạn có thể đăng nhập ngay.",
                      );
                      setResetToken("");
                      setResetNewPassword("");
                    } catch (err) {
                      setForgotError(err instanceof Error ? err.message : "Không thể đặt lại mật khẩu.");
                    } finally {
                      setForgotLoading(false);
                    }
                  })();
                }}
              >
                <input
                  className="h-11 w-full rounded-xl border border-white/[0.1] bg-[#151e2c] px-3.5 text-sm text-white outline-none focus:border-primary/60"
                  placeholder="Mã đặt lại mật khẩu"
                  value={resetToken}
                  onChange={(event) => setResetToken(event.target.value)}
                />
                <input
                  type="password"
                  className="h-11 w-full rounded-xl border border-white/[0.1] bg-[#151e2c] px-3.5 text-sm text-white outline-none focus:border-primary/60"
                  placeholder="Mật khẩu mới (ít nhất 8 ký tự)"
                  value={resetNewPassword}
                  onChange={(event) => setResetNewPassword(event.target.value)}
                />
                <div className="flex items-center justify-between gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setForgotStep("request")}
                    className="text-xs font-medium text-text-secondary hover:text-white"
                  >
                    Quay lại bước trước
                  </button>
                  <button
                    type="submit"
                    disabled={forgotLoading}
                    className="rounded-xl bg-primary px-4 py-2 text-sm font-bold text-[#06090f] disabled:opacity-60"
                  >
                    {forgotLoading ? "Đang xử lý..." : "Đặt lại mật khẩu"}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      ) : null}
    </main>
  );
}

function LoginPageFallback() {
  return (
    <main className="city-grid-bg flex min-h-screen items-center justify-center bg-[#06090f] px-4 py-12 text-slate-50">
      <div className="w-full max-w-md rounded-3xl border border-white/[0.09] bg-[#0d131d] p-7 shadow-2xl">
        <div className="flex items-center gap-3">
          <span className="h-5 w-5 animate-spin rounded-full border-2 border-primary/30 border-t-primary" />
          <p className="text-sm font-semibold text-white">Đang tải trang đăng nhập...</p>
        </div>
        <div className="mt-5 space-y-3">
          <div className="h-10 w-full animate-pulse rounded-xl bg-[#151e2c]" />
          <div className="h-10 w-full animate-pulse rounded-xl bg-[#151e2c]" />
          <div className="h-12 w-full animate-pulse rounded-xl bg-[#151e2c]" />
        </div>
      </div>
    </main>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<LoginPageFallback />}>
      <LoginPageContent />
    </Suspense>
  );
}
