"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { StatusPill } from "@/components/status-pill";
import { StudentShell } from "@/components/student-shell";
import {
  getMediaUrl,
  getMyIncidents,
  readAuthSession,
  type Incident,
  type UiIncidentStatus,
} from "@/lib/api";

type FilterTab = "All" | "Active" | "Resolved" | "Rejected";

const filterLabels: Record<FilterTab, string> = {
  All: "Tất cả",
  Active: "Đang xử lý",
  Resolved: "Đã xử lý",
  Rejected: "Từ chối",
};

const statusLabels: Record<UiIncidentStatus, string> = {
  reported: "Mới báo cáo",
  confirmed: "Đã xác nhận",
  in_progress: "Đang xử lý",
  resolved: "Đã xử lý",
  rejected: "Từ chối",
};

export default function MyReportsPage() {
  const [activeTab, setActiveTab] = useState<FilterTab>("All");
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    async function loadReports(): Promise<void> {
      const session = readAuthSession();
      if (!session?.token) {
        if (!active) {
          return;
        }
        setLoading(false);
        setError("Vui lòng đăng nhập để xem các báo cáo bạn đã gửi.");
        return;
      }

      try {
        const response = await getMyIncidents(session.token);
        if (!active) {
          return;
        }
        setIncidents(response);
        setError(null);
      } catch (loadError) {
        if (!active) {
          return;
        }
        setError(loadError instanceof Error ? loadError.message : "Không thể tải danh sách báo cáo.");
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    void loadReports();

    return () => {
      active = false;
    };
  }, []);

  const filteredIncidents = useMemo(() => {
    const statusSet: Record<Exclude<FilterTab, "All">, UiIncidentStatus[]> = {
      Active: ["reported", "confirmed", "in_progress"],
      Resolved: ["resolved"],
      Rejected: ["rejected"],
    };

    if (activeTab === "All") {
      return incidents;
    }

    return incidents.filter((incident) => statusSet[activeTab].includes(incident.status));
  }, [activeTab, incidents]);

  return (
    <StudentShell
      activeHref="/my-reports"
      title="Báo cáo của tôi"
      subtitle="Theo dõi các báo cáo đã gửi, cập nhật trạng thái và mở lại chi tiết sự cố khi cần."
    >
      {error ? (
        <section className="rounded-2xl border border-[rgba(255,113,98,0.35)] bg-[rgba(255,113,98,0.12)] px-4 py-3 text-sm text-foreground">
          {error}{" "}
          <Link href="/login" className="font-semibold text-primary">
            Đăng nhập
          </Link>
        </section>
      ) : null}

      <section className="panel rounded-3xl p-5">
        <div className="flex flex-wrap gap-2">
          {(["All", "Active", "Resolved", "Rejected"] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setActiveTab(tab)}
              className={
                activeTab === tab
                  ? "rounded-full border border-primary/70 bg-[rgba(133,173,255,0.16)] px-4 py-2 text-sm font-semibold text-primary"
                  : "rounded-full border border-outline-variant/35 bg-surface-high px-4 py-2 text-sm text-text-secondary transition hover:border-primary/70 hover:text-foreground"
              }
            >
              {filterLabels[tab]}
            </button>
          ))}
        </div>
        <div className="mt-5 space-y-3">
          {loading ? (
            <p className="text-sm text-text-secondary">Đang tải báo cáo của bạn...</p>
          ) : null}
          {!loading && filteredIncidents.length === 0 ? (
            <div className="rounded-2xl border border-outline-variant/30 bg-surface-high p-5">
              <p className="font-medium text-foreground">Không có báo cáo nào phù hợp bộ lọc này.</p>
              <p className="mt-2 text-sm text-text-secondary">
                Hãy tạo báo cáo mới để hiển thị trên bản đồ và trong lịch sử theo dõi của bạn.
              </p>
            </div>
          ) : null}
          {filteredIncidents.map((incident) => (
            <article
              key={incident.id}
              className="rounded-2xl border border-outline-variant/35 bg-surface-high p-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex min-w-0 flex-1 gap-3">
                  {incident.images[0] ? (
                    <div
                      className="h-20 w-24 shrink-0 rounded-xl border border-outline-variant/30 bg-cover bg-center"
                      style={{
                        backgroundImage: `url(${getMediaUrl(incident.images[0].imageUrl)})`,
                      }}
                    />
                  ) : null}
                  <div className="min-w-0">
                    <p className="text-xs uppercase tracking-[0.16em] text-text-secondary">
                      {incident.category} - {incident.district}
                    </p>
                    <h3 className="mt-1 font-semibold">{incident.title}</h3>
                    <p className="mt-1 text-sm text-text-secondary">
                      {incident.votes} lượt quan tâm - {incident.comments} bình luận -{" "}
                      {new Date(incident.createdAt).toLocaleString("vi-VN")}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <StatusPill tone={incident.status}>{statusLabels[incident.status]}</StatusPill>
                  <Link
                    href={`/incidents/${incident.id}`}
                    className="rounded-lg border border-outline-variant/40 px-3 py-2 text-sm font-medium hover:border-primary/70"
                  >
                    Xem chi tiết
                  </Link>
                </div>
              </div>
            </article>
          ))}
        </div>
      </section>
    </StudentShell>
  );
}
