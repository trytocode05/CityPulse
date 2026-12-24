"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import {
  ApiError,
  createWatchedArea,
  deleteWatchedArea,
  fetchWatchedAreas,
  type Incident,
  type WatchedArea,
} from "@/lib/api";
import type { MapCoordinate } from "@/components/incident-map-surface";

const DEFAULT_DISTRICTS = [
  "Hoàn Kiếm",
  "Ba Đình",
  "Đống Đa",
  "Hai Bà Trưng",
  "Cầu Giấy",
  "Tây Hồ",
  "Thanh Xuân",
  "Hoàng Mai",
  "Long Biên",
  "Nam Từ Liêm",
  "Bắc Từ Liêm",
  "Hà Đông",
];

const RADIUS_OPTIONS = [
  { value: 500, label: "500 m" },
  { value: 1000, label: "1 km" },
  { value: 2000, label: "2 km" },
  { value: 5000, label: "5 km" },
  { value: 10000, label: "10 km" },
];

type CoordinateMode = "district_only" | "user_gps" | "map_center";

export type WatchedAreasPanelProps = {
  token: string;
  incidents?: Incident[];
  userLocation?: MapCoordinate | null;
  mapCenter?: MapCoordinate | null;
  getMapCenter?: () => MapCoordinate | null;
  activeAreaId?: string | null;
  onSelectArea?: (area: WatchedArea | null) => void;
};

export function WatchedAreasPanel({
  token,
  incidents = [],
  userLocation = null,
  mapCenter = null,
  getMapCenter,
  activeAreaId = null,
  onSelectArea,
}: WatchedAreasPanelProps) {
  const [areas, setAreas] = useState<WatchedArea[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);

  const [label, setLabel] = useState("");
  const [district, setDistrict] = useState("");
  const [radiusMeters, setRadiusMeters] = useState<number>(2000);
  const [coordMode, setCoordMode] = useState<CoordinateMode>("district_only");
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const districtSuggestions = useMemo(() => {
    const set = new Set<string>(DEFAULT_DISTRICTS);
    for (const incident of incidents) {
      const d = incident.district?.trim();
      if (d) {
        set.add(d);
      }
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, "vi"));
  }, [incidents]);

  const loadAreas = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchWatchedAreas(token);
      setAreas(data);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Không thể tải danh sách khu vực đang theo dõi.",
      );
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void loadAreas();
  }, [loadAreas]);

  const atLimit = areas.length >= 5;

  async function handleCreate(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setFormError(null);

    if (atLimit) {
      setFormError("Mỗi tài khoản chỉ có thể theo dõi tối đa 5 khu vực.");
      return;
    }

    const cleanLabel = label.trim();
    const cleanDistrict = district.trim();
    if (!cleanLabel || !cleanDistrict) {
      setFormError("Vui lòng nhập tên gợi nhớ và tên quận/huyện.");
      return;
    }

    let latitude: number | null = null;
    let longitude: number | null = null;
    if (coordMode === "user_gps" && userLocation) {
      latitude = userLocation.latitude;
      longitude = userLocation.longitude;
    } else if (coordMode === "map_center") {
      const currentMapCenter = getMapCenter?.() ?? mapCenter;
      if (currentMapCenter) {
        latitude = currentMapCenter.latitude;
        longitude = currentMapCenter.longitude;
      }
    }

    try {
      setSubmitting(true);
      const created = await createWatchedArea(
        {
          label: cleanLabel,
          district: cleanDistrict,
          latitude,
          longitude,
          radiusMeters,
        },
        token,
      );
      setAreas((current) => [created, ...current]);
      setLabel("");
      setDistrict("");
      setRadiusMeters(2000);
      setCoordMode("district_only");
      setShowForm(false);
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setFormError("Bạn đã đạt giới hạn tối đa 5 khu vực theo dõi. Hãy xóa bớt trước khi thêm mới.");
      } else {
        setFormError(err instanceof Error ? err.message : "Không thể lưu khu vực theo dõi.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDelete(area: WatchedArea): Promise<void> {
    try {
      setDeletingId(area.id);
      setError(null);
      await deleteWatchedArea(area.id, token);
      setAreas((current) => current.filter((item) => item.id !== area.id));
      setConfirmDeleteId(null);
      if (activeAreaId === area.id) {
        onSelectArea?.(null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể xóa khu vực theo dõi.");
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <section
      data-watched-areas-panel="true"
      className="space-y-3"
    >
      <div className="flex items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-white">Khu vực theo dõi</h3>
          <p className="text-xs text-text-secondary">
            Nhận cảnh báo khi có sự cố mới ({areas.length}/5 khu vực)
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setFormError(null);
            setShowForm((prev) => !prev);
          }}
          disabled={atLimit && !showForm}
          title={atLimit ? "Đã đạt giới hạn 5 khu vực" : "Thêm khu vực theo dõi"}
          className="rounded-xl border border-primary/40 bg-primary/15 px-3 py-1.5 text-xs font-bold text-primary transition hover:bg-primary/25 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {showForm ? "Đóng" : "+ Thêm khu vực"}
        </button>
      </div>

      {atLimit && !showForm ? (
        <p className="rounded-xl border border-amber-400/25 bg-amber-400/10 px-3 py-2 text-xs text-amber-200">
          Đã đạt tối đa 5 khu vực theo dõi. Bạn có thể xóa bớt khu vực cũ để thêm khu vực mới.
        </p>
      ) : null}

      {showForm ? (
        <form
          onSubmit={(e) => void handleCreate(e)}
          className="space-y-3 rounded-2xl border border-white/[0.1] bg-[#151e2c]/80 p-3.5"
        >
          <div className="space-y-1.5">
            <label htmlFor="watched-area-label" className="block text-xs font-semibold text-slate-200">
              Tên gợi nhớ
            </label>
            <input
              id="watched-area-label"
              type="text"
              maxLength={120}
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="Ví dụ: Nhà riêng, Trường học, Cơ quan..."
              className="w-full rounded-xl border border-white/12 bg-[#0a0f18] px-3 py-2 text-xs text-white outline-none transition focus:border-primary/60"
            />
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="watched-area-district" className="block text-xs font-semibold text-slate-200">
                Quận / Huyện
              </label>
              <input
                id="watched-area-district"
                type="text"
                list="citypulse-watched-districts"
                maxLength={120}
                value={district}
                onChange={(e) => setDistrict(e.target.value)}
                placeholder="VD: Hoàn Kiếm"
                className="w-full rounded-xl border border-white/12 bg-[#0a0f18] px-3 py-2 text-xs text-white outline-none transition focus:border-primary/60"
              />
              <datalist id="citypulse-watched-districts">
                {districtSuggestions.map((d) => (
                  <option key={d} value={d} />
                ))}
              </datalist>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="watched-area-radius" className="block text-xs font-semibold text-slate-200">
                Bán kính quét
              </label>
              <select
                id="watched-area-radius"
                value={radiusMeters}
                onChange={(e) => setRadiusMeters(Number(e.target.value))}
                className="w-full rounded-xl border border-white/12 bg-[#0a0f18] px-3 py-2 text-xs text-white outline-none transition focus:border-primary/60"
              >
                {RADIUS_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="space-y-1.5">
            <span className="block text-xs font-semibold text-slate-200">Tọa độ tham chiếu</span>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setCoordMode("district_only")}
                className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition ${
                  coordMode === "district_only"
                    ? "border-primary/60 bg-primary/20 text-primary"
                    : "border-white/10 bg-[#0a0f18] text-text-secondary hover:text-white"
                }`}
              >
                Theo quận/huyện
              </button>
              <button
                type="button"
                disabled={!userLocation}
                onClick={() => setCoordMode("user_gps")}
                className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition disabled:cursor-not-allowed disabled:opacity-45 ${
                  coordMode === "user_gps"
                    ? "border-primary/60 bg-primary/20 text-primary"
                    : "border-white/10 bg-[#0a0f18] text-text-secondary hover:text-white"
                }`}
              >
                Theo GPS của tôi
              </button>
              <button
                type="button"
                disabled={!mapCenter && !getMapCenter}
                onClick={() => setCoordMode("map_center")}
                className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition disabled:cursor-not-allowed disabled:opacity-45 ${
                  coordMode === "map_center"
                    ? "border-primary/60 bg-primary/20 text-primary"
                    : "border-white/10 bg-[#0a0f18] text-text-secondary hover:text-white"
                }`}
              >
                Theo tâm bản đồ
              </button>
            </div>
          </div>

          {formError ? (
            <div className="rounded-xl border border-rose-500/35 bg-rose-500/12 px-3 py-2 text-xs text-rose-200">
              {formError}
            </div>
          ) : null}

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="rounded-xl border border-white/12 px-3 py-1.5 text-xs font-semibold text-text-secondary transition hover:text-white"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={submitting || atLimit}
              className="rounded-xl bg-primary px-3.5 py-1.5 text-xs font-bold text-[#04152d] transition hover:brightness-110 disabled:opacity-60"
            >
              {submitting ? "Đang lưu..." : "Lưu khu vực"}
            </button>
          </div>
        </form>
      ) : null}

      {error ? (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-rose-500/35 bg-rose-500/12 px-3 py-2.5 text-xs text-rose-200">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => void loadAreas()}
            className="shrink-0 font-bold text-white underline underline-offset-2"
          >
            Thử lại
          </button>
        </div>
      ) : null}

      {loading ? (
        <div className="space-y-2" aria-label="Đang tải khu vực theo dõi">
          <div className="h-16 animate-pulse rounded-2xl bg-[#151e2c]" />
          <div className="h-16 animate-pulse rounded-2xl bg-[#151e2c]" />
        </div>
      ) : areas.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-white/[0.12] bg-[#0a0f18]/70 px-4 py-5 text-center">
          <p className="text-xs font-semibold text-white">Chưa có khu vực theo dõi nào</p>
          <p className="mt-1 text-xs leading-5 text-text-secondary">
            Thêm khu vực nơi bạn sinh sống hoặc làm việc để lọc nhanh bản đồ và nhận thông báo tức thì.
          </p>
          {!showForm ? (
            <button
              type="button"
              onClick={() => setShowForm(true)}
              className="mt-3 rounded-xl border border-primary/40 bg-primary/15 px-3 py-1.5 text-xs font-bold text-primary transition hover:bg-primary/25"
            >
              Thêm khu vực đầu tiên
            </button>
          ) : null}
        </div>
      ) : (
        <div className="space-y-2">
          {areas.map((area) => {
            const isActive = activeAreaId === area.id;
            const confirming = confirmDeleteId === area.id;
            const isDeleting = deletingId === area.id;

            return (
              <article
                key={area.id}
                className={`rounded-2xl border p-3 transition ${
                  isActive
                    ? "border-primary/60 bg-primary/12"
                    : "border-white/[0.08] bg-[#151e2c]/70 hover:border-white/[0.16]"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="truncate text-sm font-bold text-white">{area.label}</p>
                      <span className="rounded-full border border-amber-400/35 bg-amber-400/12 px-2 py-0.5 text-[10px] font-bold text-amber-200">
                        {area.matchingOpenCount} đang mở
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-text-secondary">
                      {area.district} · Bán kính{" "}
                      {area.radiusMeters >= 1000
                        ? `${(area.radiusMeters / 1000).toFixed(area.radiusMeters % 1000 === 0 ? 0 : 1)} km`
                        : `${area.radiusMeters} m`}
                    </p>
                  </div>
                </div>

                <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => onSelectArea?.(isActive ? null : area)}
                    className={`rounded-xl px-2.5 py-1.5 text-xs font-semibold transition ${
                      isActive
                        ? "bg-primary text-[#04152d]"
                        : "border border-white/12 bg-[#0a0f18] text-slate-200 hover:border-primary/50 hover:text-white"
                    }`}
                  >
                    {isActive ? "Đang lọc bản đồ (Bỏ lọc)" : "Lọc & tới khu vực"}
                  </button>

                  {confirming ? (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={isDeleting}
                        onClick={() => void handleDelete(area)}
                        className="rounded-lg bg-rose-500 px-2.5 py-1 text-[11px] font-bold text-white transition hover:bg-rose-400 disabled:opacity-60"
                      >
                        {isDeleting ? "Đang xóa..." : "Xác nhận xóa"}
                      </button>
                      <button
                        type="button"
                        disabled={isDeleting}
                        onClick={() => setConfirmDeleteId(null)}
                        className="rounded-lg border border-white/12 px-2 py-1 text-[11px] font-medium text-text-secondary hover:text-white"
                      >
                        Hủy
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(area.id)}
                      className="rounded-lg px-2 py-1 text-xs font-medium text-rose-300 transition hover:bg-rose-500/12"
                    >
                      Xóa
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
