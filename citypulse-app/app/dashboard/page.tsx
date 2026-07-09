"use client";

import { useEffect, useState } from "react";
import { StudentShell } from "@/components/student-shell";
import {
  getDashboardAreas,
  getDashboardStats,
  getDashboardTrends,
  readAuthToken,
  type DailyTrend,
  type DashboardStats,
  type DistrictBreakdown,
} from "@/lib/api";
import { categoryBreakdown, trendSeries } from "@/lib/site-data";

type DashboardState = {
  stats: DashboardStats | null;
  trends: DailyTrend[];
  areas: DistrictBreakdown[];
  loading: boolean;
  error: string | null;
};

export default function DashboardPage() {
  const [state, setState] = useState<DashboardState>({
    stats: null,
    trends: [],
    areas: [],
    loading: true,
    error: null,
  });

  useEffect(() => {
    let active = true;

    async function loadDashboard(): Promise<void> {
      const token = readAuthToken();
      if (!token) {
        if (!active) {
          return;
        }
        setState({
          stats: null,
          trends: [],
          areas: [],
          loading: false,
          error: "Vui lòng đăng nhập bằng vai trò vận hành để xem dữ liệu tổng quan.",
        });
        return;
      }

      try {
        const [stats, trends, areas] = await Promise.all([
          getDashboardStats(token),
          getDashboardTrends(token),
          getDashboardAreas(token),
        ]);
        if (!active) {
          return;
        }
        setState({
          stats,
          trends,
          areas,
          loading: false,
          error: null,
        });
      } catch (error) {
        if (!active) {
          return;
        }
        setState({
          stats: null,
          trends: [],
          areas: [],
          loading: false,
          error: error instanceof Error ? error.message : "Không thể tải dữ liệu tổng quan.",
        });
      }
    }

    void loadDashboard();

    return () => {
      active = false;
    };
  }, []);

  const statsCards = state.stats
    ? [
        {
          label: "Chờ xác minh",
          value: String(state.stats.reported),
          trend: `${state.stats.confirmed} mục đã xác nhận và chờ xử lý`,
        },
        {
          label: "Đã giao đơn vị",
          value: String(state.stats.inProgress),
          trend: `${state.stats.totalIncidents} sự cố đang được theo dõi`,
        },
        {
          label: "Đã xử lý",
          value: String(state.stats.resolved),
          trend: `${Math.round((state.stats.resolved / Math.max(state.stats.totalIncidents, 1)) * 100)}% tỷ lệ hoàn tất`,
        },
        {
          label: "Báo cáo bị từ chối",
          value: String(state.stats.rejected),
          trend: `${state.stats.reported} báo cáo vẫn đang chờ xác minh`,
        },
      ]
    : [
        { label: "Chờ xác minh", value: "0", trend: "Đang chờ dữ liệu vận hành" },
        { label: "Đã giao đơn vị", value: "0", trend: "Đang chờ dữ liệu vận hành" },
        { label: "Đã xử lý", value: "0", trend: "Đang chờ dữ liệu vận hành" },
        { label: "Báo cáo bị từ chối", value: "0", trend: "Đang chờ dữ liệu vận hành" },
      ];

  const chartSeries =
    state.trends.length > 0
      ? state.trends.map((item) => ({
          day: new Date(item.day).toLocaleDateString("vi-VN", { month: "short", day: "numeric" }),
          incidents: item.total,
        }))
      : trendSeries;

  const areaCards =
    state.areas.length > 0
      ? state.areas.map((item) => [item.district, `${item.total} sự cố`, "Thống kê từ hệ thống thời gian thực"])
      : [["Chưa có dữ liệu khu vực", "0 sự cố", "Dữ liệu sẽ hiện sau khi có báo cáo"]];

  const trendMax = Math.max(...chartSeries.map((item) => item.incidents));

  return (
    <StudentShell
      activeHref="/dashboard"
      title="Tổng quan vận hành"
      subtitle="Theo dõi số lượng sự cố, xu hướng phát sinh và hiệu quả xử lý theo khu vực."
    >
      {state.loading ? (
        <section className="rounded-2xl border border-outline-variant/30 bg-surface-high px-4 py-3 text-sm text-text-secondary">
          Đang tải dữ liệu tổng quan...
        </section>
      ) : null}

      {state.error ? (
        <section className="rounded-2xl border border-[rgba(255,113,98,0.35)] bg-[rgba(255,113,98,0.12)] px-4 py-3 text-sm text-foreground">
          {state.error}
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
          <h2 className="headline text-2xl font-bold">Xu hướng sự cố 7 ngày</h2>
          <div className="mt-6 flex h-72 items-end gap-3 rounded-2xl bg-surface-high p-4">
            {chartSeries.map((point) => (
              <div key={point.day} className="flex flex-1 flex-col items-center gap-2">
                <div
                  className="w-full rounded-t-md bg-linear-to-t from-primary-dim to-primary"
                  style={{
                    height: `${Math.max(18, (point.incidents / trendMax) * 180)}px`,
                  }}
                />
                <p className="text-xs text-text-secondary">{point.day}</p>
              </div>
            ))}
          </div>
        </article>

        <article className="panel rounded-3xl p-6 lg:col-span-4">
          <h2 className="headline text-2xl font-bold">Cơ cấu nhóm sự cố</h2>
          <div className="mt-5 space-y-4">
            {categoryBreakdown.map((item) => (
              <div key={item.label}>
                <div className="mb-2 flex items-center justify-between text-sm">
                  <span className="text-foreground">{item.label}</span>
                  <span className="text-text-secondary">{item.value}%</span>
                </div>
                <div className="h-2 rounded-full bg-surface-highest">
                  <div
                    className="h-2 rounded-full"
                    style={{ width: `${item.value}%`, backgroundColor: item.color }}
                  />
                </div>
              </div>
            ))}
          </div>
        </article>
      </section>

      <section className="panel rounded-3xl p-6">
        <h2 className="headline text-2xl font-bold">Tổng hợp theo khu vực</h2>
        <p className="mt-2 text-text-secondary">
          Khu vực có nhiều sự cố mức độ cao sẽ được ưu tiên điều phối. Bảng này giúp đội vận hành
          theo dõi điểm nóng và cân đối nguồn lực theo khung giờ cao điểm.
        </p>
        <div className="mt-5 grid gap-4 md:grid-cols-3">
          {areaCards.map(([name, value, note]) => (
            <div key={name} className="rounded-2xl border border-outline-variant/35 bg-surface-high p-4">
              <p className="font-semibold text-foreground">{name}</p>
              <p className="headline mt-2 text-2xl">{value}</p>
              <p className="mt-2 text-sm text-text-secondary">{note}</p>
            </div>
          ))}
        </div>
      </section>
    </StudentShell>
  );
}
