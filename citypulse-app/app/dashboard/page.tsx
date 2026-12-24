"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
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

export default function DashboardPage() {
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

  useEffect(() => {
    let active = true;

    async function loadDashboard(): Promise<void> {
      const token = readAuthToken();
      if (!token) {
        if (!active) return;
        const leaderboard = await getLeaderboard(6).catch(() => null);
        if (!active) return;
        setState({
          stats: null,
          trends: [],
          areas: [],
          categories: [],
          sla: null,
          leaderboard,
          loading: false,
          error: "Vui lòng đăng nhập bằng vai trò vận hành (Điều phối viên / Cán bộ / Quản trị viên) để xem số liệu tổng quan.",
        });
        return;
      }

      setState((current) => ({ ...current, loading: true }));

      try {
        const [stats, trends, areas, categories, sla, leaderboard] = await Promise.all([
          getDashboardStats(token, days),
          getDashboardTrends(token, days),
          getDashboardAreas(token, days),
          getCategoryBreakdown(token, days),
          getSlaMetrics(token, days),
          getLeaderboard(6).catch(() => null),
        ]);
        if (!active) return;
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
        if (!active) return;
        const leaderboard = await getLeaderboard(6).catch(() => null);
        if (!active) return;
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
    }

    void loadDashboard();

    return () => {
      active = false;
    };
  }, [days]);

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
            ? `${state.sla.breached} sự cố đang quá hạn · ${state.sla.atRisk} sắp quá hạn`
            : "Đang tổng hợp SLA",
        },
      ]
    : [
        { label: "Chờ xác minh", value: "0", trend: "Đang chờ dữ liệu vận hành" },
        { label: "Đã giao / Đang xử lý", value: "0", trend: "Đang chờ dữ liệu vận hành" },
        { label: "Đã xử lý", value: "0", trend: "Đang chờ dữ liệu vận hành" },
        { label: "Tỷ lệ đạt SLA", value: "0%", trend: "Đang chờ dữ liệu vận hành" },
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
      title="Tổng quan vận hành"
      subtitle="Theo dõi số lượng sự cố, cơ cấu nhóm sự cố thực tế, chỉ số SLA và bảng xếp hạng đóng góp công dân."
    >
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-outline-variant/30 bg-surface-high px-4 py-3">
        <p className="text-sm text-text-secondary">
          Khoảng thời gian thống kê: <strong className="text-foreground">{days} ngày gần nhất</strong>
        </p>
        <div className="flex gap-2">
          {([7, 30, 90] as const).map((option) => (
            <button
              key={option}
              type="button"
              onClick={() => setDays(option)}
              className={
                days === option
                  ? "rounded-xl bg-primary px-3.5 py-1.5 text-xs font-semibold text-[#04152d]"
                  : "rounded-xl border border-outline-variant/40 bg-surface-card px-3.5 py-1.5 text-xs font-medium text-text-secondary hover:text-foreground"
              }
            >
              {option} ngày
            </button>
          ))}
        </div>
      </section>

      {state.loading ? (
        <section className="rounded-2xl border border-outline-variant/30 bg-surface-high px-4 py-3 text-sm text-text-secondary">
          Đang tải dữ liệu tổng quan...
        </section>
      ) : null}

      {state.error ? (
        <section className="rounded-2xl border border-[rgba(255,113,98,0.35)] bg-[rgba(255,113,98,0.12)] px-4 py-3 text-sm text-foreground">
          {state.error}{" "}
          <Link href="/login" className="font-semibold text-primary">
            Đăng nhập
          </Link>
        </section>
      ) : null}

      <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {statsCards.map((card) => (
          <article key={card.label} className="panel rounded-3xl p-5">
            <p className="text-xs uppercase tracking-[0.16em] text-text-secondary">{card.label}</p>
            <p className="headline mt-2 text-3xl font-bold">{card.value}</p>
            <p className="mt-2 text-sm text-text-secondary">{card.trend}</p>
          </article>
        ))}
      </section>

      <section className="grid gap-5 lg:grid-cols-12">
        <article className="panel rounded-3xl p-6 lg:col-span-8">
          <h2 className="headline text-2xl font-bold">Xu hướng sự cố {days} ngày</h2>
          {chartSeries.length === 0 ? (
            <div className="mt-6 flex h-72 items-center justify-center rounded-2xl bg-surface-high p-4 text-sm text-text-secondary">
              Chưa có dữ liệu xu hướng theo ngày trong khoảng thời gian này.
            </div>
          ) : (
            <div className="mt-6 flex h-72 items-end gap-2 overflow-x-auto rounded-2xl bg-surface-high p-4">
              {chartSeries.map((point) => (
                <div key={point.day} className="flex min-w-8 flex-1 flex-col items-center gap-2">
                  <span className="text-[11px] font-semibold text-foreground">{point.incidents}</span>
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

        <article className="panel rounded-3xl p-6 lg:col-span-4">
          <h2 className="headline text-2xl font-bold">Cơ cấu nhóm sự cố</h2>
          <p className="mt-1 text-xs text-text-secondary">Số liệu trực tiếp từ hệ thống</p>
          <div className="mt-5 space-y-4">
            {state.categories.length === 0 ? (
              <p className="text-sm text-text-secondary">Chưa có dữ liệu phân nhóm sự cố.</p>
            ) : (
              state.categories.map((item, index) => {
                const percent = categoryTotal > 0 ? Math.round((item.total / categoryTotal) * 100) : 0;
                const color = categoryColors[index % categoryColors.length];
                return (
                  <div key={item.category}>
                    <div className="mb-2 flex items-center justify-between text-sm">
                      <span className="text-foreground">{formatCategoryLabel(item.category)}</span>
                      <span className="text-text-secondary">
                        {item.total} ({percent}%)
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-surface-highest">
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
        <section className="panel rounded-3xl p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="headline text-2xl font-bold">Hiệu suất cam kết xử lý (SLA)</h2>
              <p className="mt-1 text-sm text-text-secondary">
                Theo dõi số sự cố đúng hạn, sắp quá hạn và khu vực đang tồn đọng.
              </p>
            </div>
            <span className="rounded-full bg-primary/15 px-3 py-1 text-xs font-bold text-primary">
              {state.sla.resolvedWithinSla} / {state.sla.resolvedTotal} sự cố hoàn thành đúng hạn
            </span>
          </div>

          <div className="mt-5 grid gap-4 sm:grid-cols-4">
            <div className="rounded-2xl bg-surface-high p-4">
              <p className="text-xs text-text-secondary">Đang mở</p>
              <p className="mt-1 text-2xl font-bold">{state.sla.totalOpen}</p>
            </div>
            <div className="rounded-2xl bg-[rgba(16,185,129,0.12)] p-4">
              <p className="text-xs text-success">Đúng tiến độ</p>
              <p className="mt-1 text-2xl font-bold text-success">{state.sla.onTrack}</p>
            </div>
            <div className="rounded-2xl bg-[rgba(254,203,0,0.12)] p-4">
              <p className="text-xs text-secondary">Sắp quá hạn</p>
              <p className="mt-1 text-2xl font-bold text-secondary">{state.sla.atRisk}</p>
            </div>
            <div className="rounded-2xl bg-[rgba(255,113,98,0.12)] p-4">
              <p className="text-xs text-tertiary">Quá hạn SLA</p>
              <p className="mt-1 text-2xl font-bold text-tertiary">{state.sla.breached}</p>
            </div>
          </div>

          {state.sla.districtBacklog && state.sla.districtBacklog.length > 0 ? (
            <div className="mt-5 grid gap-3 md:grid-cols-3">
              {state.sla.districtBacklog.slice(0, 6).map((item) => (
                <div
                  key={item.district}
                  className="rounded-2xl border border-outline-variant/30 bg-surface-high p-4"
                >
                  <p className="font-semibold text-foreground">{item.district}</p>
                  <p className="mt-1 text-xs text-text-secondary">
                    {item.openIncidents} đang mở ·{" "}
                    <span className="text-secondary">{item.atRiskIncidents} sắp quá hạn</span> ·{" "}
                    <span className="text-tertiary">{item.breachedIncidents} quá hạn SLA</span>
                  </p>
                </div>
              ))}
            </div>
          ) : null}
        </section>
      ) : null}

      <section className="grid gap-5 lg:grid-cols-12">
        <article className="panel rounded-3xl p-6 lg:col-span-6">
          <h2 className="headline text-2xl font-bold">Tổng hợp theo khu vực</h2>
          <p className="mt-2 text-sm text-text-secondary">
            Khu vực có nhiều sự cố mức độ cao sẽ được ưu tiên điều phối theo khung giờ cao điểm.
          </p>
          <div className="mt-5 grid gap-3 sm:grid-cols-2">
            {state.areas.length === 0 ? (
              <div className="rounded-2xl border border-outline-variant/35 bg-surface-high p-4 text-sm text-text-secondary sm:col-span-2">
                Chưa có dữ liệu khu vực trong khoảng thời gian này.
              </div>
            ) : (
              state.areas.map((item) => (
                <div
                  key={item.district}
                  className="rounded-2xl border border-outline-variant/35 bg-surface-high p-4"
                >
                  <p className="font-semibold text-foreground">{item.district}</p>
                  <p className="headline mt-2 text-2xl">{item.total} sự cố</p>
                  <p className="mt-1 text-xs text-text-secondary">Thống kê trực tiếp từ hệ thống</p>
                </div>
              ))
            )}
          </div>
        </article>

        <article className="panel rounded-3xl p-6 lg:col-span-6">
          <h2 className="headline text-2xl font-bold">Bảng vàng công dân tích cực</h2>
          <p className="mt-2 text-sm text-text-secondary">
            Vinh danh những công dân tích cực báo cáo, xác nhận và nghiệm thu khắc phục sự cố.
          </p>
          <div className="mt-5 space-y-2.5">
            {!state.leaderboard || state.leaderboard.topCitizens.length === 0 ? (
              <div className="rounded-2xl border border-outline-variant/35 bg-surface-high p-4 text-sm text-text-secondary">
                Chưa có dữ liệu bảng xếp hạng công dân.
              </div>
            ) : (
              state.leaderboard.topCitizens.map((citizen, index) => (
                <div
                  key={citizen.userId}
                  className="flex items-center justify-between gap-3 rounded-2xl border border-outline-variant/30 bg-surface-high px-4 py-3"
                >
                  <div className="flex items-center gap-3">
                    <span className="flex h-8 w-8 items-center justify-center rounded-full bg-primary/15 text-xs font-bold text-primary">
                      #{citizen.rank || index + 1}
                    </span>
                    <div>
                      <p className="text-sm font-semibold text-foreground">{citizen.fullName}</p>
                      <p className="text-xs text-text-secondary">
                        Hạng #{citizen.rank || index + 1} · {citizen.topBadge || "Công dân tích cực"}
                      </p>
                    </div>
                  </div>
                  <span className="rounded-full bg-secondary/18 px-3 py-1 text-xs font-bold text-secondary">
                    {citizen.civicXp} XP
                  </span>
                </div>
              ))
            )}
          </div>
        </article>
      </section>
    </StudentShell>
  );
}
