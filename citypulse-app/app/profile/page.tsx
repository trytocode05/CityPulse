"use client";

import Link from "next/link";
import { ChangeEvent, FormEvent, useEffect, useState } from "react";
import { StudentShell } from "@/components/student-shell";
import {
  changePassword,
  getCurrentSession,
  getMediaUrl,
  getMyGamification,
  readAuthSession,
  updateProfile,
  uploadAvatar,
  writeAuthSession,
  type AuthSession,
  type MyGamification,
} from "@/lib/api";
import { compressImageFile } from "@/lib/image-compress";
import { roleLabels } from "@/lib/site-data";

export default function ProfilePage() {
  const [session, setSession] = useState<AuthSession | null>(null);
  const [gamification, setGamification] = useState<MyGamification | null>(null);
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(true);
  const [savingProfile, setSavingProfile] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    async function loadProfile(): Promise<void> {
      const local = readAuthSession();
      if (!local?.token) {
        if (active) {
          setLoading(false);
          setError("Vui lòng đăng nhập để quản lý hồ sơ và điểm đóng góp công dân.");
        }
        return;
      }

      setSession(local);
      setFullName(local.fullName);
      setPhone(local.phone ?? "");

      try {
        const [freshSession, gamificationData] = await Promise.all([
          getCurrentSession(local.token),
          getMyGamification(local.token).catch(() => null),
        ]);
        if (!active) {
          return;
        }
        const merged = { ...freshSession, token: freshSession.token || local.token };
        writeAuthSession(merged);
        setSession(merged);
        setFullName(merged.fullName);
        setPhone(merged.phone ?? "");
        setGamification(gamificationData);
        setError(null);
      } catch (loadError) {
        if (!active) {
          return;
        }
        setError(loadError instanceof Error ? loadError.message : "Không thể tải thông tin hồ sơ.");
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    void loadProfile();
    return () => {
      active = false;
    };
  }, []);

  async function handleProfileSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (!session?.token) {
      return;
    }

    if (!fullName.trim()) {
      setError("Họ và tên không được để trống.");
      return;
    }

    try {
      setSavingProfile(true);
      setError(null);
      setSuccess(null);
      const updated = await updateProfile(
        {
          fullName: fullName.trim(),
          phone: phone.trim() || null,
          avatarUrl: session.avatarUrl ?? null,
        },
        session.token,
      );
      const merged = { ...updated, token: updated.token || session.token };
      writeAuthSession(merged);
      setSession(merged);
      setSuccess("Đã cập nhật thông tin hồ sơ thành công.");
    } catch (updateError) {
      setError(updateError instanceof Error ? updateError.message : "Không thể cập nhật hồ sơ.");
    } finally {
      setSavingProfile(false);
    }
  }

  async function handleAvatarChange(event: ChangeEvent<HTMLInputElement>): Promise<void> {
    const file = event.target.files?.[0];
    if (!file || !session?.token) {
      return;
    }

    try {
      setUploadingAvatar(true);
      setError(null);
      setSuccess(null);
      const compressed = await compressImageFile(file, { maxDimension: 800, maxBytes: 800_000 });
      const updated = await uploadAvatar(compressed.file, session.token);
      const merged = { ...updated, token: updated.token || session.token };
      writeAuthSession(merged);
      setSession(merged);
      setSuccess("Đã cập nhật ảnh đại diện.");
    } catch (uploadError) {
      setError(uploadError instanceof Error ? uploadError.message : "Không thể tải lên ảnh đại diện.");
    } finally {
      setUploadingAvatar(false);
    }
  }

  async function handlePasswordSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (!session?.token) {
      return;
    }

    if (!currentPassword || !newPassword || !confirmPassword) {
      setError("Vui lòng nhập đầy đủ mật khẩu hiện tại và mật khẩu mới.");
      return;
    }
    if (newPassword.length < 8) {
      setError("Mật khẩu mới phải có ít nhất 8 ký tự.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("Xác nhận mật khẩu mới không khớp.");
      return;
    }

    try {
      setSavingPassword(true);
      setError(null);
      setSuccess(null);
      const response = await changePassword({ currentPassword, newPassword }, session.token);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setSuccess(response.message || "Đã đổi mật khẩu thành công.");
    } catch (passwordError) {
      setError(passwordError instanceof Error ? passwordError.message : "Không thể đổi mật khẩu.");
    } finally {
      setSavingPassword(false);
    }
  }

  const initials = (session?.fullName || "CP")
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");

  return (
    <StudentShell
      activeHref="/profile"
      title="Hồ sơ & Điểm công dân"
      subtitle="Quản lý thông tin tài khoản, bảo mật và theo dõi huy hiệu đóng góp cộng đồng."
    >
      {error ? (
        <section className="rounded-2xl border border-[rgba(255,113,98,0.35)] bg-[rgba(255,113,98,0.12)] px-4 py-3 text-sm text-foreground">
          {error}{" "}
          {!session ? (
            <Link href="/login" className="font-semibold text-primary">
              Đăng nhập ngay
            </Link>
          ) : null}
        </section>
      ) : null}

      {success ? (
        <section className="rounded-2xl border border-[rgba(16,185,129,0.35)] bg-[rgba(16,185,129,0.12)] px-4 py-3 text-sm text-foreground">
          {success}
        </section>
      ) : null}

      {loading ? (
        <section className="panel rounded-3xl p-6 text-sm text-text-secondary">Đang tải hồ sơ cá nhân...</section>
      ) : session ? (
        <div className="grid gap-6 lg:grid-cols-12">
          <section className="space-y-6 lg:col-span-7">
            <article className="panel rounded-3xl p-6">
              <div className="flex flex-wrap items-center gap-4">
                <div className="flex h-20 w-20 items-center justify-center overflow-hidden rounded-full border border-primary/40 bg-surface-high text-xl font-bold text-primary">
                  {session.avatarUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={getMediaUrl(session.avatarUrl)}
                      alt={session.fullName}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    initials
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-lg font-bold text-foreground">{session.fullName}</p>
                  <p className="text-sm text-text-secondary">{session.email}</p>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <span className="rounded-full bg-primary/15 px-3 py-1 text-xs font-semibold text-primary">
                      {roleLabels[session.role] ?? session.role}
                    </span>
                    <label className="cursor-pointer rounded-full border border-outline-variant/40 bg-surface-high px-3 py-1 text-xs font-semibold text-foreground transition hover:border-primary/60">
                      {uploadingAvatar ? "Đang tải ảnh..." : "Đổi ảnh đại diện"}
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        className="hidden"
                        disabled={uploadingAvatar}
                        onChange={(event) => void handleAvatarChange(event)}
                      />
                    </label>
                  </div>
                </div>
              </div>

              <form className="mt-6 space-y-4" onSubmit={handleProfileSubmit}>
                <div>
                  <label className="text-sm text-text-secondary">Họ và tên</label>
                  <input
                    className="mt-2 w-full rounded-xl border border-outline-variant/40 bg-surface-high px-3 py-2.5 text-sm"
                    value={fullName}
                    onChange={(event) => setFullName(event.target.value)}
                    placeholder="Nhập họ và tên"
                  />
                </div>
                <div>
                  <label className="text-sm text-text-secondary">Số điện thoại liên hệ</label>
                  <input
                    className="mt-2 w-full rounded-xl border border-outline-variant/40 bg-surface-high px-3 py-2.5 text-sm"
                    value={phone}
                    onChange={(event) => setPhone(event.target.value)}
                    placeholder="Ví dụ: 0901234567"
                  />
                </div>
                <button
                  type="submit"
                  disabled={savingProfile}
                  className="rounded-xl bg-linear-to-r from-primary to-primary-dim px-5 py-2.5 text-sm font-semibold text-[#00183f] transition hover:brightness-110 disabled:opacity-60"
                >
                  {savingProfile ? "Đang lưu thay đổi..." : "Lưu thông tin hồ sơ"}
                </button>
              </form>
            </article>

            <article className="panel rounded-3xl p-6">
              <h2 className="headline text-xl font-bold">Đổi mật khẩu</h2>
              <p className="mt-1 text-sm text-text-secondary">
                Cập nhật mật khẩu định kỳ để bảo vệ tài khoản CityPulse của bạn.
              </p>
              <form className="mt-4 space-y-4" onSubmit={handlePasswordSubmit}>
                <div>
                  <label className="text-sm text-text-secondary">Mật khẩu hiện tại</label>
                  <input
                    type="password"
                    className="mt-2 w-full rounded-xl border border-outline-variant/40 bg-surface-high px-3 py-2.5 text-sm"
                    value={currentPassword}
                    onChange={(event) => setCurrentPassword(event.target.value)}
                    placeholder="Nhập mật khẩu hiện tại"
                  />
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="text-sm text-text-secondary">Mật khẩu mới</label>
                    <input
                      type="password"
                      className="mt-2 w-full rounded-xl border border-outline-variant/40 bg-surface-high px-3 py-2.5 text-sm"
                      value={newPassword}
                      onChange={(event) => setNewPassword(event.target.value)}
                      placeholder="Ít nhất 8 ký tự"
                    />
                  </div>
                  <div>
                    <label className="text-sm text-text-secondary">Nhập lại mật khẩu mới</label>
                    <input
                      type="password"
                      className="mt-2 w-full rounded-xl border border-outline-variant/40 bg-surface-high px-3 py-2.5 text-sm"
                      value={confirmPassword}
                      onChange={(event) => setConfirmPassword(event.target.value)}
                      placeholder="Nhập lại mật khẩu mới"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={savingPassword}
                  className="rounded-xl border border-primary/50 bg-primary/15 px-5 py-2.5 text-sm font-semibold text-primary transition hover:bg-primary/25 disabled:opacity-60"
                >
                  {savingPassword ? "Đang cập nhật..." : "Cập nhật mật khẩu"}
                </button>
              </form>
            </article>
          </section>

          <aside className="space-y-6 lg:col-span-5">
            <article className="panel rounded-3xl p-6">
              <p className="text-xs font-bold uppercase tracking-[0.18em] text-primary">Đóng góp đô thị</p>
              <div className="mt-3 flex items-end justify-between gap-3">
                <div>
                  <h2 className="headline text-3xl font-extrabold text-foreground">
                    {gamification?.civicXp ?? session.civicXp ?? 0} XP
                  </h2>
                  <p className="mt-1 text-sm text-text-secondary">
                    {gamification ? (
                      <>
                        Hạng <strong className="text-primary">#{gamification.rank}</strong> · Danh hiệu:{" "}
                        <strong className="text-secondary">
                          {gamification.badges.find((b) => b.earned)?.name ?? "Công dân tích cực"}
                        </strong>
                      </>
                    ) : (
                      <>
                        Danh hiệu hiện tại: <strong className="text-secondary">Công dân mới</strong>
                      </>
                    )}
                  </p>
                </div>
              </div>

              {gamification ? (
                <div className="mt-5 grid grid-cols-3 gap-3 text-center">
                  <div className="rounded-2xl bg-surface-high p-3">
                    <p className="text-xl font-bold text-foreground">{gamification.reportsCount}</p>
                    <p className="mt-1 text-xs text-text-secondary">Báo cáo</p>
                  </div>
                  <div className="rounded-2xl bg-surface-high p-3">
                    <p className="text-xl font-bold text-foreground">{gamification.votesCount}</p>
                    <p className="mt-1 text-xs text-text-secondary">Xác nhận</p>
                  </div>
                  <div className="rounded-2xl bg-surface-high p-3">
                    <p className="text-xl font-bold text-foreground">{gamification.verificationsCount}</p>
                    <p className="mt-1 text-xs text-text-secondary">Nghiệm thu</p>
                  </div>
                </div>
              ) : null}

              <div className="mt-6 space-y-3">
                <p className="text-xs font-bold uppercase tracking-[0.16em] text-text-secondary">Huy hiệu công dân</p>
                {gamification?.badges?.length ? (
                  gamification.badges.map((badge) => (
                    <div
                      key={badge.code}
                      className={`rounded-2xl border p-3 ${
                        badge.earned
                          ? "border-secondary/45 bg-[rgba(254,203,0,0.1)]"
                          : "border-outline-variant/25 bg-surface-high opacity-65"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-sm font-bold text-foreground">{badge.name}</p>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                            badge.earned ? "bg-secondary/20 text-secondary" : "bg-surface-low text-text-secondary"
                          }`}
                        >
                          {badge.earned ? "Đã đạt" : "Chưa mở"}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-text-secondary">{badge.description}</p>
                    </div>
                  ))
                ) : (
                  <p className="text-sm text-text-secondary">
                    Gửi báo cáo, xác nhận sự cố quanh bạn và kiểm chứng kết quả sửa chữa để mở khóa huy hiệu.
                  </p>
                )}
              </div>
            </article>
          </aside>
        </div>
      ) : null}
    </StudentShell>
  );
}
