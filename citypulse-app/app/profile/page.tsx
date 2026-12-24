"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChangeEvent, FormEvent, useCallback, useEffect, useState } from "react";
import { AuthGuard } from "@/components/auth-guard";
import { StudentShell } from "@/components/student-shell";
import {
  changePassword,
  createWatchedArea,
  deleteWatchedArea,
  fetchWatchedAreas,
  getCurrentSession,
  getMediaUrl,
  getMyGamification,
  logoutAllSessions,
  readAuthSession,
  reverseGeocode,
  updateProfile,
  uploadAvatar,
  writeAuthSession,
  type AuthSession,
  type MyGamification,
  type WatchedArea,
} from "@/lib/api";
import { compressImageFile } from "@/lib/image-compress";
import { roleLabels } from "@/lib/site-data";

function ProfilePageContent() {
  const router = useRouter();
  const [session, setSession] = useState<AuthSession | null>(null);
  const [gamification, setGamification] = useState<MyGamification | null>(null);
  const [watchedAreas, setWatchedAreas] = useState<WatchedArea[]>([]);
  const [areasLoading, setAreasLoading] = useState(true);
  const [areasError, setAreasError] = useState<string | null>(null);

  const [areaLabel, setAreaLabel] = useState("");
  const [areaDistrict, setAreaDistrict] = useState("");
  const [areaRadiusMeters, setAreaRadiusMeters] = useState(2000);
  const [areaLat, setAreaLat] = useState<number | null>(null);
  const [areaLon, setAreaLon] = useState<number | null>(null);
  const [locatingArea, setLocatingArea] = useState(false);
  const [savingArea, setSavingArea] = useState(false);
  const [deletingAreaId, setDeletingAreaId] = useState<string | null>(null);

  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const [loading, setLoading] = useState(true);
  const [savingProfile, setSavingProfile] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [loggingOutAll, setLoggingOutAll] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const loadAreas = useCallback(async (token: string) => {
    setAreasLoading(true);
    setAreasError(null);
    try {
      const areas = await fetchWatchedAreas(token);
      setWatchedAreas(areas);
    } catch (areaErr) {
      setAreasError(
        areaErr instanceof Error ? areaErr.message : "Không thể tải danh sách khu vực theo dõi.",
      );
    } finally {
      setAreasLoading(false);
    }
  }, []);

  const loadProfile = useCallback(async () => {
    const local = readAuthSession();
    if (!local?.token) {
      setLoading(false);
      setAreasLoading(false);
      setError("Vui lòng đăng nhập để quản lý hồ sơ và khu vực theo dõi.");
      return;
    }

    setSession(local);
    setFullName(local.fullName);
    setPhone(local.phone ?? "");
    setLoading(true);
    setError(null);

    try {
      const [freshSession, gamificationData] = await Promise.all([
        getCurrentSession(local.token),
        getMyGamification(local.token).catch(() => null),
      ]);
      const merged = { ...freshSession, token: freshSession.token || local.token };
      writeAuthSession(merged);
      setSession(merged);
      setFullName(merged.fullName);
      setPhone(merged.phone ?? "");
      setGamification(gamificationData);
      await loadAreas(merged.token);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Không thể tải thông tin hồ sơ.");
    } finally {
      setLoading(false);
    }
  }, [loadAreas]);

  useEffect(() => {
    void loadProfile();
  }, [loadProfile]);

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
      setSuccess(
        response.message ||
          "Đã đổi mật khẩu thành công. Các phiên đăng nhập cũ trên thiết bị khác đã bị thu hồi.",
      );
    } catch (passwordError) {
      setError(passwordError instanceof Error ? passwordError.message : "Không thể đổi mật khẩu.");
    } finally {
      setSavingPassword(false);
    }
  }

  async function handleLogoutAllDevices(): Promise<void> {
    if (!session?.token || loggingOutAll) {
      return;
    }
    if (
      !window.confirm(
        "Thao tác này sẽ thu hồi mọi phiên đăng nhập trên tất cả thiết bị, bao gồm phiên hiện tại. Bạn có chắc chắn muốn tiếp tục?",
      )
    ) {
      return;
    }
    try {
      setLoggingOutAll(true);
      setError(null);
      await logoutAllSessions(session.token);
      router.replace("/login");
    } catch (logoutErr) {
      setError(
        logoutErr instanceof Error ? logoutErr.message : "Không thể đăng xuất khỏi mọi thiết bị.",
      );
      setLoggingOutAll(false);
    }
  }

  async function handleUseCurrentAreaGps(): Promise<void> {
    if (!navigator.geolocation) {
      setAreasError("Trình duyệt không hỗ trợ lấy vị trí GPS.");
      return;
    }
    setLocatingArea(true);
    setAreasError(null);
    navigator.geolocation.getCurrentPosition(
      async (position) => {
        const lat = Number(position.coords.latitude.toFixed(6));
        const lon = Number(position.coords.longitude.toFixed(6));
        setAreaLat(lat);
        setAreaLon(lon);
        try {
          const geo = await reverseGeocode(lat, lon);
          if (geo.district && !areaDistrict.trim()) {
            setAreaDistrict(geo.district);
          }
          if (!areaLabel.trim()) {
            setAreaLabel(geo.district ? `Quanh ${geo.district}` : "Vị trí hiện tại của tôi");
          }
        } catch {
          if (!areaLabel.trim()) {
            setAreaLabel("Khu vực GPS của tôi");
          }
        } finally {
          setLocatingArea(false);
        }
      },
      () => {
        setLocatingArea(false);
        setAreasError("Không thể truy cập vị trí GPS. Bạn vẫn có thể nhập tên quận/huyện thủ công.");
      },
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 60_000 },
    );
  }

  async function handleCreateWatchedArea(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (!session?.token) return;

    if (!areaLabel.trim() || !areaDistrict.trim()) {
      setAreasError("Vui lòng nhập tên gợi nhớ và quận/huyện cho khu vực theo dõi.");
      return;
    }

    try {
      setSavingArea(true);
      setAreasError(null);
      setSuccess(null);
      const created = await createWatchedArea(
        {
          label: areaLabel.trim(),
          district: areaDistrict.trim(),
          latitude: areaLat,
          longitude: areaLon,
          radiusMeters: areaRadiusMeters,
        },
        session.token,
      );
      setWatchedAreas((current) => [created, ...current]);
      setAreaLabel("");
      setAreaDistrict("");
      setAreaLat(null);
      setAreaLon(null);
      setAreaRadiusMeters(2000);
      setSuccess(`Đã thêm khu vực theo dõi "${created.label}".`);
    } catch (createErr) {
      setAreasError(
        createErr instanceof Error ? createErr.message : "Không thể thêm khu vực theo dõi.",
      );
    } finally {
      setSavingArea(false);
    }
  }

  async function handleDeleteArea(area: WatchedArea): Promise<void> {
    if (!session?.token) return;
    try {
      setDeletingAreaId(area.id);
      setAreasError(null);
      await deleteWatchedArea(area.id, session.token);
      setWatchedAreas((current) => current.filter((item) => item.id !== area.id));
      setSuccess(`Đã xóa khu vực theo dõi "${area.label}".`);
    } catch (delErr) {
      setAreasError(
        delErr instanceof Error ? delErr.message : "Không thể xóa khu vực theo dõi.",
      );
    } finally {
      setDeletingAreaId(null);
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
      title="Hồ sơ, Bảo mật & Khu vực theo dõi"
      subtitle="Quản lý thông tin tài khoản, thu hồi phiên đăng nhập, đăng ký nhận cảnh báo khu vực quan tâm và theo dõi huy hiệu công dân."
    >
      <div className="space-y-6">
        {error ? (
          <section
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-500/35 bg-rose-500/12 px-4 py-3 text-sm text-rose-100"
          >
            <span>{error}</span>
            <button
              type="button"
              onClick={() => void loadProfile()}
              className="rounded-lg border border-white/15 bg-[#151e2c] px-3 py-1.5 text-xs font-bold text-white"
            >
              Thử lại
            </button>
          </section>
        ) : null}

        {success ? (
          <section className="rounded-2xl border border-emerald-500/35 bg-emerald-500/12 px-4 py-3 text-sm text-emerald-100">
            {success}
          </section>
        ) : null}

        {loading ? (
          <div className="grid gap-6 lg:grid-cols-12" aria-busy="true">
            <div className="space-y-6 lg:col-span-7">
              <div className="h-72 animate-pulse rounded-3xl border border-white/[0.08] bg-[#0d131d]" />
              <div className="h-64 animate-pulse rounded-3xl border border-white/[0.08] bg-[#0d131d]" />
            </div>
            <div className="space-y-6 lg:col-span-5">
              <div className="h-80 animate-pulse rounded-3xl border border-white/[0.08] bg-[#0d131d]" />
            </div>
          </div>
        ) : session ? (
          <div className="grid gap-6 lg:grid-cols-12">
            <section className="space-y-6 lg:col-span-7">
              <article className="rounded-3xl border border-white/[0.09] bg-[#0d131d] p-6">
                <div className="flex flex-wrap items-center gap-4">
                  <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-full border border-primary/40 bg-[#151e2c] text-xl font-bold text-primary">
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
                    <p className="truncate text-lg font-bold text-white">{session.fullName}</p>
                    <p className="truncate text-sm text-text-secondary">{session.email}</p>
                    <div className="mt-2.5 flex flex-wrap items-center gap-2">
                      <span className="rounded-full border border-primary/30 bg-primary/15 px-3 py-1 text-xs font-bold text-primary">
                        {roleLabels[session.role] ?? session.role}
                      </span>
                      <label className="cursor-pointer rounded-full border border-white/[0.12] bg-[#151e2c] px-3 py-1 text-xs font-semibold text-white transition hover:border-primary/60">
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
                    <label htmlFor="profile-fullname" className="text-sm font-semibold text-slate-200">
                      Họ và tên
                    </label>
                    <input
                      id="profile-fullname"
                      className="mt-2 h-11 w-full rounded-xl border border-white/[0.1] bg-[#151e2c] px-3.5 text-sm text-white outline-none focus:border-primary/60"
                      value={fullName}
                      onChange={(event) => setFullName(event.target.value)}
                      placeholder="Nhập họ và tên"
                    />
                  </div>
                  <div>
                    <label htmlFor="profile-phone" className="text-sm font-semibold text-slate-200">
                      Số điện thoại liên hệ
                    </label>
                    <input
                      id="profile-phone"
                      className="mt-2 h-11 w-full rounded-xl border border-white/[0.1] bg-[#151e2c] px-3.5 text-sm text-white outline-none focus:border-primary/60"
                      value={phone}
                      onChange={(event) => setPhone(event.target.value)}
                      placeholder="Ví dụ: 0901234567"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={savingProfile}
                    className="rounded-xl bg-primary px-5 py-2.5 text-sm font-bold text-[#06090f] transition hover:brightness-110 disabled:opacity-60"
                  >
                    {savingProfile ? "Đang lưu thay đổi..." : "Lưu thông tin hồ sơ"}
                  </button>
                </form>
              </article>

              <article className="rounded-3xl border border-white/[0.09] bg-[#0d131d] p-6">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-[0.18em] text-primary">
                      Cảnh báo đô thị chủ động
                    </p>
                    <h2 className="mt-1 text-xl font-bold text-white">Khu vực theo dõi</h2>
                    <p className="mt-1 text-sm text-text-secondary">
                      Nhận thông báo khi có sự cố mới phát sinh tại quận/huyện hoặc trong bán kính bạn đã lưu (tối đa 5 khu vực).
                    </p>
                  </div>
                  <span className="rounded-full border border-white/[0.1] bg-[#151e2c] px-3 py-1 text-xs font-bold text-slate-200">
                    {watchedAreas.length} / 5 khu vực
                  </span>
                </div>

                {areasError ? (
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-500/35 bg-rose-500/12 px-3.5 py-2.5 text-xs text-rose-200">
                    <span>{areasError}</span>
                    {session.token ? (
                      <button
                        type="button"
                        onClick={() => void loadAreas(session.token)}
                        className="font-bold underline"
                      >
                        Thử lại
                      </button>
                    ) : null}
                  </div>
                ) : null}

                <form
                  onSubmit={handleCreateWatchedArea}
                  className="mt-5 space-y-3 rounded-2xl border border-white/[0.08] bg-[#151e2c]/70 p-4"
                >
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label htmlFor="area-label" className="text-xs font-semibold text-text-secondary">
                        Tên gợi nhớ
                      </label>
                      <input
                        id="area-label"
                        className="mt-1.5 h-10 w-full rounded-xl border border-white/[0.1] bg-[#0d131d] px-3 text-sm text-white outline-none focus:border-primary/60"
                        placeholder="Ví dụ: Nhà riêng, Trường học..."
                        value={areaLabel}
                        onChange={(event) => setAreaLabel(event.target.value)}
                      />
                    </div>
                    <div>
                      <label htmlFor="area-district" className="text-xs font-semibold text-text-secondary">
                        Quận / Huyện / Khu vực
                      </label>
                      <input
                        id="area-district"
                        className="mt-1.5 h-10 w-full rounded-xl border border-white/[0.1] bg-[#0d131d] px-3 text-sm text-white outline-none focus:border-primary/60"
                        placeholder="Ví dụ: Hoàn Kiếm"
                        value={areaDistrict}
                        onChange={(event) => setAreaDistrict(event.target.value)}
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <label htmlFor="area-radius" className="text-xs font-semibold text-text-secondary">
                        Bán kính:
                      </label>
                      <select
                        id="area-radius"
                        value={areaRadiusMeters}
                        onChange={(event) => setAreaRadiusMeters(Number(event.target.value))}
                        className="h-9 rounded-xl border border-white/[0.1] bg-[#0d131d] px-2.5 text-xs font-semibold text-white outline-none focus:border-primary/60"
                      >
                        <option value={500}>500 m</option>
                        <option value={1000}>1 km</option>
                        <option value={2000}>2 km</option>
                        <option value={5000}>5 km</option>
                        <option value={10000}>10 km</option>
                      </select>
                      {areaLat !== null && areaLon !== null ? (
                        <span className="rounded-full bg-emerald-500/15 px-2.5 py-1 text-[11px] font-semibold text-emerald-300">
                          Đã gắn tọa độ GPS
                        </span>
                      ) : null}
                    </div>

                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => void handleUseCurrentAreaGps()}
                        disabled={locatingArea}
                        className="rounded-xl border border-white/[0.12] bg-[#0d131d] px-3 py-2 text-xs font-semibold text-slate-200 transition hover:border-primary/50 disabled:opacity-60"
                      >
                        {locatingArea ? "Đang lấy GPS..." : "Gắn tọa độ hiện tại"}
                      </button>
                      <button
                        type="submit"
                        disabled={savingArea || watchedAreas.length >= 5}
                        className="rounded-xl bg-primary px-4 py-2 text-xs font-bold text-[#06090f] transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-55"
                      >
                        {savingArea ? "Đang lưu..." : "+ Thêm khu vực"}
                      </button>
                    </div>
                  </div>
                </form>

                <div className="mt-4 space-y-2.5">
                  {areasLoading ? (
                    <div className="space-y-2">
                      <div className="h-16 animate-pulse rounded-2xl bg-[#151e2c]" />
                      <div className="h-16 animate-pulse rounded-2xl bg-[#151e2c]" />
                    </div>
                  ) : watchedAreas.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-white/[0.12] bg-[#151e2c]/50 p-5 text-center">
                      <p className="text-sm font-semibold text-white">Chưa có khu vực theo dõi nào</p>
                      <p className="mt-1 text-xs text-text-secondary">
                        Thêm khu vực nơi bạn sinh sống hoặc làm việc để được cảnh báo sớm khi phát sinh sự cố mới.
                      </p>
                    </div>
                  ) : (
                    watchedAreas.map((area) => (
                      <div
                        key={area.id}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/[0.08] bg-[#151e2c] px-4 py-3"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="font-bold text-white">{area.label}</p>
                            <span className="rounded-full border border-primary/25 bg-primary/12 px-2.5 py-0.5 text-[11px] font-semibold text-primary">
                              {area.matchingOpenCount} sự cố đang mở
                            </span>
                          </div>
                          <p className="mt-1 text-xs text-text-secondary">
                            Khu vực: {area.district} · Bán kính{" "}
                            {area.radiusMeters >= 1000
                              ? `${area.radiusMeters / 1000} km`
                              : `${area.radiusMeters} m`}
                          </p>
                        </div>

                        <div className="flex items-center gap-2">
                          <Link
                            href="/"
                            className="rounded-xl border border-white/[0.1] bg-[#0d131d] px-3 py-1.5 text-xs font-semibold text-slate-200 transition hover:border-primary/50 hover:text-white"
                          >
                            Xem bản đồ
                          </Link>
                          <button
                            type="button"
                            disabled={deletingAreaId === area.id}
                            onClick={() => void handleDeleteArea(area)}
                            className="rounded-xl border border-rose-500/35 bg-rose-500/12 px-3 py-1.5 text-xs font-semibold text-rose-300 transition hover:bg-rose-500/20 disabled:opacity-60"
                          >
                            {deletingAreaId === area.id ? "Đang xóa..." : "Xóa"}
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </article>

              <article className="rounded-3xl border border-white/[0.09] bg-[#0d131d] p-6">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-xl font-bold text-white">Bảo mật &amp; Phiên đăng nhập</h2>
                    <p className="mt-1 text-sm text-text-secondary">
                      Đổi mật khẩu định kỳ hoặc thu hồi tất cả phiên đăng nhập đang hoạt động trên mọi thiết bị.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={loggingOutAll}
                    onClick={() => void handleLogoutAllDevices()}
                    className="rounded-xl border border-amber-400/40 bg-amber-400/12 px-4 py-2 text-xs font-bold text-amber-200 transition hover:bg-amber-400/20 disabled:opacity-60"
                  >
                    {loggingOutAll ? "Đang thu hồi phiên..." : "Đăng xuất mọi thiết bị"}
                  </button>
                </div>

                <form className="mt-5 space-y-4 border-t border-white/[0.08] pt-5" onSubmit={handlePasswordSubmit}>
                  <div>
                    <label htmlFor="profile-curr-pw" className="text-sm font-semibold text-slate-200">
                      Mật khẩu hiện tại
                    </label>
                    <input
                      id="profile-curr-pw"
                      type="password"
                      className="mt-2 h-11 w-full rounded-xl border border-white/[0.1] bg-[#151e2c] px-3.5 text-sm text-white outline-none focus:border-primary/60"
                      value={currentPassword}
                      onChange={(event) => setCurrentPassword(event.target.value)}
                      placeholder="Nhập mật khẩu hiện tại"
                    />
                  </div>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label htmlFor="profile-new-pw" className="text-sm font-semibold text-slate-200">
                        Mật khẩu mới
                      </label>
                      <input
                        id="profile-new-pw"
                        type="password"
                        className="mt-2 h-11 w-full rounded-xl border border-white/[0.1] bg-[#151e2c] px-3.5 text-sm text-white outline-none focus:border-primary/60"
                        value={newPassword}
                        onChange={(event) => setNewPassword(event.target.value)}
                        placeholder="Ít nhất 8 ký tự"
                      />
                    </div>
                    <div>
                      <label htmlFor="profile-confirm-pw" className="text-sm font-semibold text-slate-200">
                        Nhập lại mật khẩu mới
                      </label>
                      <input
                        id="profile-confirm-pw"
                        type="password"
                        className="mt-2 h-11 w-full rounded-xl border border-white/[0.1] bg-[#151e2c] px-3.5 text-sm text-white outline-none focus:border-primary/60"
                        value={confirmPassword}
                        onChange={(event) => setConfirmPassword(event.target.value)}
                        placeholder="Nhập lại mật khẩu mới"
                      />
                    </div>
                  </div>
                  <button
                    type="submit"
                    disabled={savingPassword}
                    className="rounded-xl border border-primary/50 bg-primary/15 px-5 py-2.5 text-sm font-bold text-primary transition hover:bg-primary/25 disabled:opacity-60"
                  >
                    {savingPassword ? "Đang cập nhật..." : "Cập nhật mật khẩu"}
                  </button>
                </form>
              </article>
            </section>

            <aside className="space-y-6 lg:col-span-5">
              <article className="rounded-3xl border border-white/[0.09] bg-[#0d131d] p-6">
                <p className="text-xs font-bold uppercase tracking-[0.18em] text-primary">Đóng góp đô thị</p>
                <div className="mt-3">
                  <h2 className="text-3xl font-extrabold text-white">
                    {gamification?.civicXp ?? session.civicXp ?? 0} XP
                  </h2>
                  <p className="mt-1.5 text-sm text-text-secondary">
                    {gamification ? (
                      <>
                        Hạng <strong className="text-primary">#{gamification.rank}</strong> · Danh hiệu:{" "}
                        <strong className="text-amber-300">
                          {gamification.badges.find((b) => b.earned)?.name ?? "Công dân tích cực"}
                        </strong>
                      </>
                    ) : (
                      <>
                        Danh hiệu hiện tại: <strong className="text-amber-300">Công dân mới</strong>
                      </>
                    )}
                  </p>
                </div>

                {gamification ? (
                  <div className="mt-5 grid grid-cols-3 gap-3 text-center">
                    <div className="rounded-2xl border border-white/[0.07] bg-[#151e2c] p-3">
                      <p className="text-xl font-bold text-white">{gamification.reportsCount}</p>
                      <p className="mt-1 text-xs text-text-secondary">Báo cáo</p>
                    </div>
                    <div className="rounded-2xl border border-white/[0.07] bg-[#151e2c] p-3">
                      <p className="text-xl font-bold text-white">{gamification.votesCount}</p>
                      <p className="mt-1 text-xs text-text-secondary">Xác nhận</p>
                    </div>
                    <div className="rounded-2xl border border-white/[0.07] bg-[#151e2c] p-3">
                      <p className="text-xl font-bold text-white">{gamification.verificationsCount}</p>
                      <p className="mt-1 text-xs text-text-secondary">Nghiệm thu</p>
                    </div>
                  </div>
                ) : null}

                <div className="mt-6 space-y-3">
                  <p className="text-xs font-bold uppercase tracking-[0.16em] text-text-secondary">
                    Huy hiệu công dân
                  </p>
                  {gamification?.badges?.length ? (
                    gamification.badges.map((badge) => (
                      <div
                        key={badge.code}
                        className={`rounded-2xl border p-3.5 ${
                          badge.earned
                            ? "border-amber-400/40 bg-amber-400/10"
                            : "border-white/[0.07] bg-[#151e2c]/60 opacity-65"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-sm font-bold text-white">{badge.name}</p>
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                              badge.earned
                                ? "bg-amber-400/20 text-amber-200"
                                : "bg-[#0d131d] text-text-secondary"
                            }`}
                          >
                            {badge.earned ? "Đã đạt" : "Chưa mở"}
                          </span>
                        </div>
                        <p className="mt-1 text-xs leading-5 text-text-secondary">{badge.description}</p>
                      </div>
                    ))
                  ) : (
                    <p className="text-sm leading-6 text-text-secondary">
                      Gửi báo cáo, xác nhận sự cố quanh bạn và kiểm chứng kết quả sửa chữa để mở khóa huy hiệu.
                    </p>
                  )}
                </div>
              </article>
            </aside>
          </div>
        ) : null}
      </div>
    </StudentShell>
  );
}

export default function ProfilePage() {
  return (
    <AuthGuard loadingLabel="Đang tải hồ sơ và khu vực theo dõi...">
      <ProfilePageContent />
    </AuthGuard>
  );
}
