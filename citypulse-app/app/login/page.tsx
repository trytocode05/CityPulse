"use client";

import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { Brand } from "@/components/brand";
import { authHighlights } from "@/lib/site-data";
import { forgotPassword, login, loginWithSocial, readAuthSession, resetPassword, writeAuthSession } from "@/lib/api";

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

export default function LoginPage() {
  const router = useRouter();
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
    if (readAuthSession()) {
      router.replace("/");
    }
  }, [router]);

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

    try {
      setState((current) => ({
        ...current,
        loading: true,
        error: null,
      }));
      const session = await login({ email, password });
      writeAuthSession(session);
      router.push("/");
      router.refresh();
    } catch (error) {
      setState((current) => ({
        ...current,
        loading: false,
        error: error instanceof Error ? error.message : "Không thể đăng nhập lúc này.",
      }));
      return;
    }

    setState((current) => ({
      ...current,
      loading: false,
    }));
  }

  const handleSocialLogin = useCallback(async (provider: SocialProvider, accessToken: string): Promise<void> => {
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
      router.push("/");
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
  }, [router]);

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
    <main className="city-grid-bg min-h-screen">
      <div className="mx-auto grid min-h-screen max-w-[1480px] gap-6 px-4 py-4 lg:grid-cols-[minmax(0,1.12fr)_460px] lg:px-8 lg:py-8">
        <section className="relative overflow-hidden rounded-[34px] border border-white/10 bg-[radial-gradient(circle_at_top_left,rgba(254,203,0,0.12),transparent_28%),radial-gradient(circle_at_80%_15%,rgba(133,173,255,0.14),transparent_26%),linear-gradient(180deg,rgba(8,13,22,0.92),rgba(5,9,15,0.98))] p-6 shadow-[0_28px_90px_rgba(0,0,0,0.36)] md:p-8 lg:p-10">
          <header className="flex items-center justify-between gap-4">
            <Brand />
            <Link
              href="/"
              className="rounded-full border border-white/12 bg-white/[0.05] px-4 py-2 text-sm font-medium text-white/78 transition hover:border-white/22 hover:text-white"
            >
              Xem bản đồ công khai
            </Link>
          </header>

          <div className="mt-16 max-w-3xl">
            <p className="eyebrow text-primary/82">Trung tâm truy cập</p>
            <h1 className="mt-5 text-4xl font-extrabold leading-tight text-white md:text-5xl lg:text-[3.5rem]">
              Đăng nhập để theo dõi và điều phối sự cố đô thị theo thời gian thực.
            </h1>
            <p className="mt-5 max-w-2xl text-base leading-8 text-white/68 md:text-lg">
              Một nơi đủ rõ ràng cho người dân gửi báo cáo, đủ tin cậy để đội vận hành theo dõi,
              xác minh và khép lại từng sự cố với tiến độ minh bạch.
            </p>
          </div>

          <div className="mt-10 grid gap-4 md:grid-cols-3">
            {[
              ["Một bản đồ chung", "Sự cố được nhìn trên cùng một bề mặt, giúp ưu tiên chính xác hơn theo khu vực và mức độ."],
              ["AI hỗ trợ", "Hình ảnh hiện trường có thể gợi ý loại sự cố và mức độ ưu tiên ngay từ lúc tạo báo cáo."],
              ["Dòng xử lý rõ ràng", "Mỗi cập nhật, xác nhận và phản hồi đều nằm trên cùng một luồng để người dùng dễ theo dõi."],
            ].map(([title, body]) => (
              <article key={title} className="panel-soft rounded-[22px] p-5">
                <p className="text-sm font-semibold text-white">{title}</p>
                <p className="mt-3 text-sm leading-6 text-white/62">{body}</p>
              </article>
            ))}
          </div>

          <div className="mt-10 grid gap-3 md:grid-cols-3">
            {authHighlights.map((item, index) => (
              <div key={item} className="rounded-[20px] border border-white/8 bg-black/18 px-4 py-4">
                <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-primary/75">
                  Điểm nhấn {index + 1}
                </p>
                <p className="mt-3 text-sm leading-6 text-white/67">{item}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="flex items-center justify-center">
          <div className="w-full rounded-[34px] border border-white/10 bg-[linear-gradient(180deg,rgba(10,15,24,0.94),rgba(5,8,13,0.98))] p-6 shadow-[0_24px_90px_rgba(0,0,0,0.42)] md:p-8">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="eyebrow text-white/42">Chào mừng trở lại</p>
                <h2 className="mt-3 text-3xl font-bold text-white">Đăng nhập</h2>
                <p className="mt-2 text-sm leading-6 text-white/60">
                  Chọn cách đăng nhập phù hợp với tài khoản của bạn.
                </p>
              </div>
              <div className="rounded-full border border-primary/20 bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">
                Phiên JWT
              </div>
            </div>

            <div className="mt-6 grid grid-cols-3 gap-3 rounded-[22px] border border-white/8 bg-white/[0.03] p-3">
              {[
                ["24/7", "Theo dõi"],
                ["AI", "Hỗ trợ"],
                ["Trực tiếp", "Cập nhật"],
              ].map(([value, label]) => (
                <div key={label} className="rounded-2xl bg-black/22 px-3 py-3 text-center">
                  <p className="text-lg font-semibold text-white">{value}</p>
                  <p className="mt-1 text-[11px] font-medium uppercase tracking-[0.08em] text-white/42">{label}</p>
                </div>
              ))}
            </div>

            <form className="space-y-4" onSubmit={handleSubmit}>
              <div className="mt-6 flex items-center gap-3">
                <div className="h-px flex-1 bg-white/10" />
                <span className="text-xs font-semibold uppercase tracking-[0.08em] text-white/36">Tài khoản sẵn có</span>
                <div className="h-px flex-1 bg-white/10" />
              </div>

              <label className="grid gap-2">
                <span className="text-sm font-medium text-white/80">Email công việc</span>
                <input
                  className="h-12 rounded-[18px] border border-white/10 bg-white/[0.04] px-4 text-white outline-none transition placeholder:text-white/28 focus:border-primary/55"
                  placeholder="name@citypulse.vn"
                  type="email"
                  value={state.email}
                  onChange={(event) =>
                    setState((current) => ({
                      ...current,
                      email: event.target.value,
                    }))
                  }
                />
              </label>

              <label className="grid gap-2">
                <span className="text-sm font-medium text-white/80">Mật khẩu</span>
                <input
                  type="password"
                  className="h-12 rounded-[18px] border border-white/10 bg-white/[0.04] px-4 text-white outline-none transition placeholder:text-white/28 focus:border-primary/55"
                  placeholder="Nhập mật khẩu"
                  value={state.password}
                  onChange={(event) =>
                    setState((current) => ({
                      ...current,
                      password: event.target.value,
                    }))
                  }
                />
              </label>

              {state.error ? <p className="text-sm leading-6 text-[#ff9e92]">{state.error}</p> : null}

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => {
                    setForgotOpen(true);
                    setForgotEmail(state.email);
                    setForgotError(null);
                    setForgotMessage(null);
                  }}
                  className="text-xs font-medium text-primary hover:underline"
                >
                  Quên mật khẩu?
                </button>
              </div>

              <button
                className="flex h-12 w-full items-center justify-center rounded-[18px] bg-linear-to-r from-primary to-primary-dim px-4 text-sm font-semibold text-[#05152f] shadow-[0_14px_36px_rgba(0,112,235,0.26)] transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-70"
                type="submit"
                disabled={state.loading || social.activeProvider !== null}
              >
                {state.loading && social.activeProvider === null ? "Đang đăng nhập..." : "Đăng nhập bằng email"}
              </button>
            </form>

            <div className="mt-6 flex items-center gap-3">
              <div className="h-px flex-1 bg-white/10" />
              <span className="text-xs font-semibold uppercase tracking-[0.08em] text-white/36">Hoặc tiếp tục với</span>
              <div className="h-px flex-1 bg-white/10" />
            </div>

            <div className="mt-4 flex items-center justify-center gap-4">
              <button
                type="button"
                onClick={handleGoogleLogin}
                disabled={!GOOGLE_CLIENT_ID || state.loading || social.activeProvider !== null}
                className="flex h-13 w-13 items-center justify-center rounded-full border border-white/10 bg-white shadow-[0_10px_24px_rgba(255,255,255,0.08)] transition hover:bg-[#f3f6fb] disabled:cursor-not-allowed disabled:opacity-55"
                title="Đăng nhập với Google"
                aria-label="Đăng nhập với Google"
              >
                {social.activeProvider === "GOOGLE" && state.loading ? (
                  <span className="text-sm font-semibold text-slate-500">...</span>
                ) : (
                  <Image src="/google-mark.svg" alt="" width={28} height={28} className="h-7 w-7" />
                )}
              </button>

              <button
                type="button"
                onClick={handleFacebookLogin}
                disabled={!FACEBOOK_APP_ID || state.loading || social.activeProvider !== null}
                className="flex h-13 w-13 items-center justify-center rounded-full border border-[#1877f2]/35 bg-[#1877f2] shadow-[0_10px_24px_rgba(24,119,242,0.28)] transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-55"
                title="Đăng nhập với Facebook"
                aria-label="Đăng nhập với Facebook"
              >
                {social.activeProvider === "FACEBOOK" && state.loading ? (
                  <span className="text-sm font-semibold text-white/80">...</span>
                ) : (
                  <Image src="/facebook-mark.svg" alt="" width={28} height={28} className="h-7 w-7" />
                )}
              </button>
            </div>

            {!socialConfigured ? (
              <p className="mt-4 text-center text-xs leading-5 text-white/48">
                Đăng nhập Google và Facebook cần cấu hình `NEXT_PUBLIC_GOOGLE_CLIENT_ID` và
                `NEXT_PUBLIC_FACEBOOK_APP_ID` trong `citypulse-app/.env.local`.
              </p>
            ) : null}

            <p className="mt-6 text-sm leading-6 text-white/58">
              Chưa có tài khoản?{" "}
              <Link href="/register" className="font-semibold text-primary transition hover:text-primary/85">
                Tạo tài khoản mới
              </Link>
            </p>
          </div>
        </section>
      </div>

      {forgotOpen ? (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="panel w-full max-w-md rounded-3xl p-6">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="headline text-xl font-bold text-white">Khôi phục mật khẩu</h3>
                <p className="mt-1 text-xs text-text-secondary">
                  {forgotStep === "request"
                    ? "Nhập email đã đăng ký để nhận mã đặt lại mật khẩu."
                    : "Nhập mã đặt lại và mật khẩu mới của bạn."}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setForgotOpen(false)}
                className="rounded-lg border border-outline-variant/40 px-2.5 py-1 text-xs text-text-secondary hover:text-white"
              >
                Đóng
              </button>
            </div>

            {forgotError ? (
              <p className="mt-3 rounded-xl bg-[rgba(255,113,98,0.12)] px-3 py-2 text-xs text-tertiary">
                {forgotError}
              </p>
            ) : null}
            {forgotMessage ? (
              <p className="mt-3 rounded-xl bg-[rgba(16,185,129,0.12)] px-3 py-2 text-xs text-success">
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
                      setForgotError("Vui lòng nhập email.");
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
                  className="w-full rounded-xl border border-outline-variant/40 bg-surface-high px-3 py-2.5 text-sm text-white"
                  placeholder="Email tài khoản"
                  value={forgotEmail}
                  onChange={(event) => setForgotEmail(event.target.value)}
                />
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setForgotStep("reset")}
                    className="text-xs text-primary hover:underline"
                  >
                    Đã có mã khôi phục
                  </button>
                  <button
                    type="submit"
                    disabled={forgotLoading}
                    className="rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-[#04152d] disabled:opacity-60"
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
                      setForgotMessage(response.message || "Đặt lại mật khẩu thành công. Bạn có thể đăng nhập ngay.");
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
                  className="w-full rounded-xl border border-outline-variant/40 bg-surface-high px-3 py-2.5 text-sm text-white"
                  placeholder="Mã đặt lại mật khẩu"
                  value={resetToken}
                  onChange={(event) => setResetToken(event.target.value)}
                />
                <input
                  type="password"
                  className="w-full rounded-xl border border-outline-variant/40 bg-surface-high px-3 py-2.5 text-sm text-white"
                  placeholder="Mật khẩu mới (ít nhất 8 ký tự)"
                  value={resetNewPassword}
                  onChange={(event) => setResetNewPassword(event.target.value)}
                />
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setForgotStep("request")}
                    className="text-xs text-text-secondary hover:text-white"
                  >
                    Quay lại bước trước
                  </button>
                  <button
                    type="submit"
                    disabled={forgotLoading}
                    className="rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-[#04152d] disabled:opacity-60"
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
