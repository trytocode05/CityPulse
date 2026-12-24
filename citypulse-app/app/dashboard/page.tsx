"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AuthGuard } from "@/components/auth-guard";
import { StudentShell } from "@/components/student-shell";
import {
  getCategoryBreakdown,
  getDashboardAreas,
  getDashboardStats,
  getDashboardTrends,
  getLeaderboard,
  getSlaMetrics,
  readAuthToken,
  type CategoryBreakdownItem,
  type DailyTrend,
  type DashboardStats,
  type DistrictBreakdown,
  type LeaderboardResponse,
  type SlaMetrics,
} from "@/lib/api";
import { formatCategoryLabel } from "@/lib/site-data";

type DashboardState = {
  stats: DashboardStats | null;
  trends: DailyTrend[];
  areas: DistrictBreakdown[];
  categories: CategoryBreakdownItem[];
  sla: SlaMetrics | null;
  leaderboard: LeaderboardResponse | null;
  loading: boolean;
  error: string | null;
};

const categoryColors = ["#ff7162", "#85adff", "#fecb00", "#f59e0b", "#14b8a6", "#a78bfa", "#64748b"];

function DashboardContent() {
  const [days, setDays] = useState<7 | 30 | 90>(30);
  const [state, setState] = useState<DashboardState>({
    stats: null,
    trends: [],
    areas: [],
    categories: [],
    sla: null,
    leaderboard: null,
    loading: true,
    error: null,
  });

  const loadDashboard = useCallback(async () => {
    const token = readAuthToken();
    if (!token) {
      setState({
        stats: null,
        trends: [],
        areas: [],
        categories: [],
        sla: null,
        leaderboard: null,
        loading: false,
        error: "Vui lòng đăng nhập bằng vai trò vận hành để xem số liệu tổng quan.",
      });
      return;
    }

    setState((current) => ({ ...current, loading: true, error: null }));

    try {
      const [stats, trends, areas, categories, sla, leaderboard] = await Promise.all([
        getDashboardStats(token, days),
        getDashboardTrends(token, days),
        getDashboardAreas(token, days),
        getCategoryBreakdown(token, days),
        getSlaMetrics(token, days),
        getLeaderboard(6).catch(() => null),
      ]);
      setState({
        stats,
        trends,
        areas,
        categories,
        sla,
        leaderboard,
        loading: false,
        error: null,
      });
    } catch (error) {
      const leaderboard = await getLeaderboard(6).catch(() => null);
      setState({
        stats: null,
        trends: [],
        areas: [],
        categories: [],
        sla: null,
        leaderboard,
        loading: false,
        error: error instanceof Error ? error.message : "Không thể tải dữ liệu tổng quan.",
      });
    }
  }, [days]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadDashboard();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loadDashboard]);

  const statsCards = state.stats
    ? [
        {
          label: "Chờ xác minh",
          value: String(state.stats.reported),
          trend: `${state.stats.confirmed} mục đã xác nhận chờ xử lý`,
        },
        {
          label: "Đã giao / Đang xử lý",
          value: String(state.stats.inProgress),
          trend: `${state.stats.totalIncidents} sự cố trong ${days} ngày`,
        },
        {
          label: "Đã xử lý",
          value: String(state.stats.resolved),
          trend: `${Math.round((state.stats.resolved / Math.max(state.stats.totalIncidents, 1)) * 100)}% tỷ lệ hoàn tất`,
        },
        {
          label: "Tỷ lệ đạt SLA",
          value: state.sla ? `${Math.round(state.sla.slaComplianceRate)}%` : "—",
          trend: state.sla
            ? `${state.sla.breached} quá hạn · ${state.sla.atRisk} sắp quá hạn`
            : "Đang tổng hợp SLA",
        },
      ]
    : [
        { label: "Chờ xác minh", value: "0", trend: "Đang chờ dữ liệu" },
        { label: "Đã giao / Đang xử lý", value: "0", trend: "Đang chờ dữ liệu" },
        { label: "Đã xử lý", value: "0", trend: "Đang chờ dữ liệu" },
        { label: "Tỷ lệ đạt SLA", value: "0%", trend: "Đang chờ dữ liệu" },
      ];

  const chartSeries = useMemo(
    () =>
      state.trends.map((item) => ({
        day: new Date(item.day).toLocaleDateString("vi-VN", { month: "short", day: "numeric" }),
        incidents: item.total,
      })),
    [state.trends],
  );

  const categoryTotal = useMemo(
    () => state.categories.reduce((sum, item) => sum + item.total, 0),
    [state.categories],
  );

  const trendMax = Math.max(1, ...chartSeries.map((item) => item.incidents));

  return (
    <StudentShell
      activeHref="/dashboard"
      title="Phân tích & Tổng quan vận hành"
      subtitle="Theo dõi xu hướng sự cố theo ngày, cơ cấu phân nhóm, chỉ số cam kết SLA và bảng xếp hạng đóng góp công dân."
      actions={
        <div className="flex flex-wrap gap-2">
          <Link
            href="/admin"
            className="rounded-xl bg-primary px-4 py-2 text-sm font-bold text-[#06090f] transition hover:brightness-110"
          >
            Mở bảng điều phối
          </Link>
          <button
            type="button"
            onClick={() => void loadDashboard()}
            className="rounded-xl border border-white/[0.1] bg-[#151e2c] px-4 py-2 text-sm font-semibold text-slate-200 transition hover:border-primary/50"
          >
            Làm mới
          </button>
        </div>
      }
    >
      <div className="space-y-6">
        <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/[0.09] bg-[#0d131d] px-4 py-3">
          <p className="text-sm text-text-secondary">
            Khoảng thời gian thống kê: <strong className="text-white">{days} ngày gần nhất</strong>
          </p>
          <div className="flex gap-2">
            {([7, 30, 90] as const).map((option) => (
              <button
                key={option}
                type="button"
                onClick={() => setDays(option)}
                className={
                  days === option
                    ? "rounded-xl bg-primary px-3.5 py-1.5 text-xs font-bold text-[#06090f]"
                    : "rounded-xl border border-white/[0.1] bg-[#151e2c] px-3.5 py-1.5 text-xs font-semibold text-text-secondary hover:text-white"
                }
              >
                {option} ngày
              </button>
            ))}
          </div>
        </section>

        {state.error ? (
          <section
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-500/35 bg-rose-500/12 px-4 py-3 text-sm text-rose-100"
          >
            <span>{state.error}</span>
            <button
              type="button"
              onClick={() => void loadDashboard()}
              className="rounded-lg border border-white/15 bg-[#151e2c] px-3 py-1.5 text-xs font-bold text-white"
            >
              Thử lại
            </button>
          </section>
        ) : null}

        {state.loading ? (
          <div className="space-y-6" aria-busy="true">
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
              {[0, 1, 2, 3].map((idx) => (
                <div
                  key={idx}
                  className="h-32 animate-pulse rounded-3xl border border-white/[0.08] bg-[#0d131d]"
                />
              ))}
            </div>
            <div className="grid gap-5 lg:grid-cols-12">
              <div className="h-80 animate-pulse rounded-3xl border border-white/[0.08] bg-[#0d131d] lg:col-span-8" />
              <div className="h-80 animate-pulse rounded-3xl border border-white/[0.08] bg-[#0d131d] lg:col-span-4" />
            </div>
          </div>
        ) : (
          <>
            <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
              {statsCards.map((card) => (
                <article
                  key={card.label}
                  className="rounded-3xl border border-white/[0.09] bg-[#0d131d] p-5"
                >
                  <p className="text-xs font-bold uppercase tracking-[0.16em] text-text-secondary">
                    {card.label}
                  </p>
                  <p className="mt-2 text-3xl font-extrabold text-white">{card.value}</p>
                  <p className="mt-2 text-xs leading-5 text-text-secondary">{card.trend}</p>
                </article>
              ))}
            </section>

            <section className="grid gap-5 lg:grid-cols-12">
              <article className="rounded-3xl border border-white/[0.09] bg-[#0d131d] p-6 lg:col-span-8">
                <h2 className="text-xl font-bold text-white sm:text-2xl">
                  Xu hướng sự cố {days} ngày
                </h2>
                {chartSeries.length === 0 ? (
                  <div className="mt-6 flex h-72 items-center justify-center rounded-2xl border border-dashed border-white/[0.1] bg-[#151e2c]/50 p-4 text-sm text-text-secondary">
                    Chưa có dữ liệu xu hướng theo ngày trong khoảng thời gian này.
                  </div>
                ) : (
                  <div className="mt-6 flex h-72 items-end gap-2 overflow-x-auto rounded-2xl border border-white/[0.07] bg-[#151e2c] p-4">
                    {chartSeries.map((point) => (
                      <div key={point.day} className="flex min-w-8 flex-1 flex-col items-center gap-2">
                        <span className="text-[11px] font-bold text-white">{point.incidents}</span>
                        <div
                          className="w-full rounded-t-md bg-linear-to-t from-primary-dim to-primary"
                          style={{
                            height: `${Math.max(12, (point.incidents / trendMax) * 165)}px`,
                          }}
                        />
                        <p className="text-[11px] text-text-secondary">{point.day}</p>
                      </div>
                    ))}
                  </div>
                )}
              </article>

              <article className="rounded-3xl border border-white/[0.09] bg-[#0d131d] p-6 lg:col-span-4">
                <h2 className="text-xl font-bold text-white sm:text-2xl">Cơ cấu nhóm sự cố</h2>
                <p className="mt-1 text-xs text-text-secondary">Số liệu trực tiếp từ hệ thống</p>
                <div className="mt-5 space-y-4">
                  {state.categories.length === 0 ? (
                    <p className="text-sm text-text-secondary">Chưa có dữ liệu phân nhóm sự cố.</p>
                  ) : (
                    state.categories.map((item, index) => {
                      const percent =
                        categoryTotal > 0 ? Math.round((item.total / categoryTotal) * 100) : 0;
                      const color = categoryColors[index % categoryColors.length];
                      return (
                        <div key={item.category}>
                          <div className="mb-2 flex items-center justify-between text-sm">
                            <span className="text-white">{formatCategoryLabel(item.category)}</span>
                            <span className="text-text-secondary">
                              {item.total} ({percent}%)
                            </span>
                          </div>
                          <div className="h-2 rounded-full bg-[#151e2c]">
                            <div
                              className="h-2 rounded-full"
                              style={{ width: `${Math.max(4, percent)}%`, backgroundColor: color }}
                            />
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </article>
            </section>

            {state.sla ? (
              <section className="rounded-3xl border border-white/[0.09] bg-[#0d131d] p-6">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-xl font-bold text-white sm:text-2xl">
                      Hiệu suất cam kết xử lý (SLA)
                    </h2>
                    <p className="mt-1 text-sm text-text-secondary">
                      Theo dõi số sự cố đúng hạn, sắp quá hạn và khu vực đang tồn đọng.
                    </p>
                  </div>
                  <span className="rounded-full border border-primary/25 bg-primary/15 px-3 py-1 text-xs font-bold text-primary">
                    {state.sla.resolvedWithinSla} / {state.sla.resolvedTotal} sự cố hoàn thành đúng hạn
                  </span>
                </div>

                <div className="mt-5 grid gap-4 sm:grid-cols-4">
                  <div className="rounded-2xl border border-white/[0.07] bg-[#151e2c] p-4">
                    <p className="text-xs text-text-secondary">Đang mở</p>
                    <p className="mt-1 text-2xl font-bold text-white">{state.sla.totalOpen}</p>
                  </div>
                  <div className="rounded-2xl border border-emerald-500/25 bg-emerald-500/12 p-4">
                    <p className="text-xs font-semibold text-emerald-300">Đúng tiến độ</p>
                    <p className="mt-1 text-2xl font-bold text-emerald-300">{state.sla.onTrack}</p>
                  </div>
                  <div className="rounded-2xl border border-amber-400/25 bg-amber-400/12 p-4">
                    <p className="text-xs font-semibold text-amber-300">Sắp quá hạn</p>
                    <p className="mt-1 text-2xl font-bold text-amber-300">{state.sla.atRisk}</p>
                  </div>
                  <div className="rounded-2xl border border-rose-500/25 bg-rose-500/12 p-4">
                    <p className="text-xs font-semibold text-rose-300">Quá hạn SLA</p>
                    <p className="mt-1 text-2xl font-bold text-rose-300">{state.sla.breached}</p>
                  </div>
                </div>

                {state.sla.districtBacklog && state.sla.districtBacklog.length > 0 ? (
                  <div className="mt-5 grid gap-3 md:grid-cols-3">
                    {state.sla.districtBacklog.slice(0, 6).map((item) => (
                      <div
                        key={item.district}
                        className="rounded-2xl border border-white/[0.08] bg-[#151e2c] p-4"
                      >
                        <p className="font-bold text-white">{item.district}</p>
                        <p className="mt-1 text-xs text-text-secondary">
                          {item.openIncidents} đang mở ·{" "}
                          <span className="text-amber-300">{item.atRiskIncidents} sắp quá hạn</span> ·{" "}
                          <span className="text-rose-300">{item.breachedIncidents} quá hạn SLA</span>
                        </p>
                      </div>
                    ))}
                  </div>
                ) : null}
              </section>
            ) : null}

            <section className="grid gap-5 lg:grid-cols-12">
              <article className="rounded-3xl border border-white/[0.09] bg-[#0d131d] p-6 lg:col-span-6">
                <h2 className="text-xl font-bold text-white sm:text-2xl">Tổng hợp theo khu vực</h2>
                <p className="mt-2 text-sm text-text-secondary">
                  Khu vực có nhiều sự cố mức độ cao sẽ được ưu tiên điều phối theo khung giờ cao điểm.
                </p>
                <div className="mt-5 grid gap-3 sm:grid-cols-2">
                  {state.areas.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-white/[0.1] bg-[#151e2c]/50 p-4 text-sm text-text-secondary sm:col-span-2">
                      Chưa có dữ liệu khu vực trong khoảng thời gian này.
                    </div>
                  ) : (
                    state.areas.map((item) => (
                      <div
                        key={item.district}
                        className="rounded-2xl border border-white/[0.08] bg-[#151e2c] p-4"
                      >
                        <p className="font-bold text-white">{item.district}</p>
                        <p className="mt-2 text-2xl font-extrabold text-primary">{item.total} sự cố</p>
                        <p className="mt-1 text-xs text-text-secondary">Thống kê trực tiếp từ hệ thống</p>
                      </div>
                    ))
                  )}
                </div>
              </article>

              <article className="rounded-3xl border border-white/[0.09] bg-[#0d131d] p-6 lg:col-span-6">
                <h2 className="text-xl font-bold text-white sm:text-2xl">Bảng vàng công dân tích cực</h2>
                <p className="mt-2 text-sm text-text-secondary">
                  Vinh danh những công dân tích cực báo cáo, xác nhận và nghiệm thu khắc phục sự cố.
                </p>
                <div className="mt-5 space-y-2.5">
                  {!state.leaderboard || state.leaderboard.topCitizens.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-white/[0.1] bg-[#151e2c]/50 p-4 text-sm text-text-secondary">
                      Chưa có dữ liệu bảng xếp hạng công dân.
                    </div>
                  ) : (
                    state.leaderboard.topCitizens.map((citizen, index) => (
                      <div
                        key={citizen.userId}
                        className="flex items-center justify-between gap-3 rounded-2xl border border-white/[0.08] bg-[#151e2c] px-4 py-3"
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary/15 text-xs font-bold text-primary">
                            #{citizen.rank || index + 1}
                          </span>
                          <div className="min-w-0">
                            <p className="truncate text-sm font-bold text-white">{citizen.fullName}</p>
                            <p className="truncate text-xs text-text-secondary">
                              Hạng #{citizen.rank || index + 1} ·{" "}
                              {citizen.topBadge || "Công dân tích cực"}
                            </p>
                          </div>
                        </div>
                        <span className="shrink-0 rounded-full bg-amber-400/15 px-3 py-1 text-xs font-bold text-amber-300">
                          {citizen.civicXp} XP
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </article>
            </section>
          </>
        )}
      </div>
    </StudentShell>
  );
}

export default function DashboardPage() {
  return (
    <AuthGuard
      allowedRoles={["MODERATOR", "OFFICIAL", "ADMIN"]}
      loadingLabel="Đang kiểm tra quyền truy cập bảng tổng quan vận hành..."
    >
      <DashboardContent />
    </AuthGuard>
  );
}
