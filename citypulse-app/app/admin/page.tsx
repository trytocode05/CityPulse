"use client";

import { useEffect, useMemo, useState } from "react";
import { AdminShell } from "@/components/admin-shell";
import { StatusPill } from "@/components/status-pill";
import {
  getIncidents,
  readAuthSession,
  subscribeIncidentEvents,
  updateIncidentStatus,
  type ApiIncidentStatus,
  type Incident,
  type Severity,
  type UiIncidentStatus,
} from "@/lib/api";

const nextStatuses: ApiIncidentStatus[] = [
  "REPORTED",
  "CONFIRMED",
  "IN_PROGRESS",
  "RESOLVED",
  "REJECTED",
];

const statusFilters: Array<"ALL" | UiIncidentStatus> = [
  "ALL",
  "reported",
  "confirmed",
  "in_progress",
  "resolved",
  "rejected",
];

const severityFilters: Array<"ALL" | Severity> = ["ALL", "LOW", "MEDIUM", "HIGH", "CRITICAL"];

const statusLabels: Record<UiIncidentStatus, string> = {
  reported: "Mới báo cáo",
  confirmed: "Đã xác nhận",
  in_progress: "Đang xử lý",
  resolved: "Đã xử lý",
  rejected: "Từ chối",
};

const severityLabels: Record<Severity, string> = {
  LOW: "Thấp",
  MEDIUM: "Trung bình",
  HIGH: "Cao",
  CRITICAL: "Khẩn cấp",
};

const severityScore: Record<Severity, number> = {
  LOW: 6,
  MEDIUM: 14,
  HIGH: 28,
  CRITICAL: 48,
};

const statusScore: Record<UiIncidentStatus, number> = {
  reported: 22,
  confirmed: 30,
  in_progress: 10,
  resolved: 0,
  rejected: 0,
};

type PriorityArea = {
  district: string;
  score: number;
  total: number;
  open: number;
  critical: number;
  high: number;
  votes: number;
  oldestOpenDays: number;
  topIncident: Incident | null;
};

type DateWindow = "ALL" | "TODAY" | "7_DAYS" | "30_DAYS";

const dateWindowLabels: Record<DateWindow, string> = {
  ALL: "Toàn thời gian",
  TODAY: "Hôm nay",
  "7_DAYS": "7 ngày gần đây",
  "30_DAYS": "30 ngày gần đây",
};

function isOpenIncident(incident: Incident): boolean {
  return incident.status !== "resolved" && incident.status !== "rejected";
}

function getIncidentPriorityScore(incident: Incident): number {
  if (!isOpenIncident(incident)) {
    return 0;
  }

  const ageDays = Math.max(
    0,
    Math.floor((Date.now() - new Date(incident.createdAt).getTime()) / 86_400_000),
  );
  const ageScore = Math.min(24, ageDays * 3);
  const communityScore = Math.min(24, incident.votes * 2 + incident.comments);

  return severityScore[incident.severity] + statusScore[incident.status] + ageScore + communityScore;
}

function getPriorityLabel(area: PriorityArea): string {
  if (area.critical > 0 || area.score >= 120) {
    return "Ưu tiên hàng đầu";
  }
  if (area.high > 0 || area.score >= 80) {
    return "Cần xử lý sớm";
  }
  return "Theo dõi";
}

function buildPriorityReason(area: PriorityArea): string {
  const parts = [`${area.open} sự cố chưa khép lại`, `${area.votes} lượt quan tâm`];

  if (area.critical > 0) {
    parts.unshift(`${area.critical} sự cố khẩn cấp`);
  } else if (area.high > 0) {
    parts.unshift(`${area.high} sự cố mức cao`);
  }

  if (area.oldestOpenDays > 0) {
    parts.push(`tồn tại lâu nhất ${area.oldestOpenDays} ngày`);
  }

  return parts.join(" · ");
}

function buildPriorityAreas(incidents: Incident[]): PriorityArea[] {
  const grouped = new Map<string, Incident[]>();

  incidents.forEach((incident) => {
    const district = incident.district.trim() || "Chưa xác định khu vực";
    grouped.set(district, [...(grouped.get(district) ?? []), incident]);
  });

  return Array.from(grouped.entries())
    .map(([district, items]) => {
      const openItems = items.filter(isOpenIncident);
      const topIncident =
        [...openItems].sort((left, right) => getIncidentPriorityScore(right) - getIncidentPriorityScore(left))[0] ??
        null;
      const oldestOpenDays = openItems.reduce((max, incident) => {
        const ageDays = Math.max(
          0,
          Math.floor((Date.now() - new Date(incident.createdAt).getTime()) / 86_400_000),
        );
        return Math.max(max, ageDays);
      }, 0);
      const incidentScore = openItems.reduce((sum, incident) => sum + getIncidentPriorityScore(incident), 0);

      return {
        district,
        score: incidentScore + openItems.length * 10,
        total: items.length,
        open: openItems.length,
        critical: openItems.filter((incident) => incident.severity === "CRITICAL").length,
        high: openItems.filter((incident) => incident.severity === "HIGH").length,
        votes: openItems.reduce((sum, incident) => sum + incident.votes, 0),
        oldestOpenDays,
        topIncident,
      };
    })
    .filter((area) => area.open > 0)
    .sort((left, right) => {
      if (right.score !== left.score) {
        return right.score - left.score;
      }
      if (right.critical !== left.critical) {
        return right.critical - left.critical;
      }
      return right.open - left.open;
    });
}

function getDateWindowThreshold(window: DateWindow): number | null {
  const now = Date.now();

  switch (window) {
    case "TODAY":
      return now - 86_400_000;
    case "7_DAYS":
      return now - 7 * 86_400_000;
    case "30_DAYS":
      return now - 30 * 86_400_000;
    default:
      return null;
  }
}

function formatIncidentCreatedAt(createdAt: string): string {
  return new Date(createdAt).toLocaleString("vi-VN");
}

function buildIncidentCsv(incidents: Incident[]): string {
  const headers = [
    "Mức ưu tiên",
    "Tiêu đề",
    "Loại sự cố",
    "Mức độ",
    "Trạng thái",
    "Khu vực",
    "Địa chỉ",
    "Lượt quan tâm",
    "Bình luận",
    "Người báo cáo",
    "Thời gian tạo",
  ];

  const rows = incidents.map((incident) => [
    String(Math.round(getIncidentPriorityScore(incident))),
    incident.title,
    incident.category,
    severityLabels[incident.severity],
    statusLabels[incident.status],
    incident.district,
    incident.address,
    String(incident.votes),
    String(incident.comments),
    incident.reporterName,
    formatIncidentCreatedAt(incident.createdAt),
  ]);

  return [headers, ...rows]
    .map((row) => row.map((cell) => `"${cell.replaceAll('"', '""')}"`).join(","))
    .join("\n");
}

function downloadIncidentCsv(incidents: Incident[]): void {
  const blob = new Blob(["\uFEFF" + buildIncidentCsv(incidents)], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  const date = new Date().toISOString().slice(0, 10);

  link.href = url;
  link.download = `citypulse-su-co-${date}.csv`;
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export default function AdminPage() {
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeIncidentId, setActiveIncidentId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"ALL" | UiIncidentStatus>("ALL");
  const [severityFilter, setSeverityFilter] = useState<"ALL" | Severity>("ALL");
  const [priorityDistrict, setPriorityDistrict] = useState<string | null>(null);
  const [dateWindow, setDateWindow] = useState<DateWindow>("ALL");
  const [minimumVotes, setMinimumVotes] = useState("0");
  const [minimumComments, setMinimumComments] = useState("0");
  const [openOnly, setOpenOnly] = useState(false);

  useEffect(() => {
    let active = true;

    async function loadIncidents(): Promise<void> {
      const session = readAuthSession();
      if (!session || (session.role !== "ADMIN" && session.role !== "MODERATOR" && session.role !== "OFFICIAL")) {
        if (active) {
          setLoading(false);
          setError("Vui lòng đăng nhập bằng tài khoản vận hành để quản lý trạng thái sự cố.");
        }
        return;
      }

      try {
        const response = await getIncidents();
        if (!active) {
          return;
        }
        setIncidents(response);
        setError(null);
      } catch (loadError) {
        if (!active) {
          return;
        }
        setError(loadError instanceof Error ? loadError.message : "Không thể tải danh sách sự cố vận hành.");
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    void loadIncidents();
    const stream = subscribeIncidentEvents((incident) => {
      if (!active) {
        return;
      }
      setIncidents((current) => {
        const exists = current.some((item) => item.id === incident.id);
        return exists ? current.map((item) => (item.id === incident.id ? incident : item)) : [incident, ...current];
      });
    });

    return () => {
      active = false;
      stream.close();
    };
  }, []);

  async function handleStatusChange(incidentId: string, status: ApiIncidentStatus): Promise<void> {
    const token = readAuthSession()?.token;
    if (!token) {
      setError("Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.");
      return;
    }

    try {
      setActiveIncidentId(incidentId);
      const updatedIncident = await updateIncidentStatus(incidentId, { status }, token);
      setIncidents((current) =>
        current.map((incident) => (incident.id === incidentId ? updatedIncident : incident)),
      );
      setError(null);
    } catch (updateError) {
      setError(updateError instanceof Error ? updateError.message : "Không thể cập nhật trạng thái sự cố.");
    } finally {
      setActiveIncidentId(null);
    }
  }

  const priorityAreas = useMemo(() => buildPriorityAreas(incidents), [incidents]);
  const topPriorityArea = priorityAreas[0] ?? null;
  const availableDistricts = useMemo(
    () => [...new Set(incidents.map((incident) => incident.district.trim()).filter(Boolean))].sort((left, right) => left.localeCompare(right, "vi")),
    [incidents],
  );

  const filteredIncidents = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    const threshold = getDateWindowThreshold(dateWindow);
    const parsedMinimumVotes = Math.max(0, Number.parseInt(minimumVotes || "0", 10) || 0);
    const parsedMinimumComments = Math.max(0, Number.parseInt(minimumComments || "0", 10) || 0);

    return incidents
      .filter((incident) => {
        const createdAtMs = new Date(incident.createdAt).getTime();
        const matchesQuery =
          normalizedQuery.length === 0 ||
          incident.title.toLowerCase().includes(normalizedQuery) ||
          incident.category.toLowerCase().includes(normalizedQuery) ||
          incident.district.toLowerCase().includes(normalizedQuery) ||
          incident.address.toLowerCase().includes(normalizedQuery);
        const matchesStatus = statusFilter === "ALL" || incident.status === statusFilter;
        const matchesSeverity = severityFilter === "ALL" || incident.severity === severityFilter;
        const matchesPriorityArea = !priorityDistrict || incident.district === priorityDistrict;
        const matchesDateWindow = threshold === null || createdAtMs >= threshold;
        const matchesVotes = incident.votes >= parsedMinimumVotes;
        const matchesComments = incident.comments >= parsedMinimumComments;
        const matchesOpenOnly = !openOnly || isOpenIncident(incident);

        return (
          matchesQuery &&
          matchesStatus &&
          matchesSeverity &&
          matchesPriorityArea &&
          matchesDateWindow &&
          matchesVotes &&
          matchesComments &&
          matchesOpenOnly
        );
      })
      .sort((left, right) => getIncidentPriorityScore(right) - getIncidentPriorityScore(left));
  }, [dateWindow, incidents, minimumComments, minimumVotes, openOnly, priorityDistrict, query, severityFilter, statusFilter]);

  const queueStats = useMemo(
    () => ({
      open: incidents.filter(isOpenIncident).length,
      critical: incidents.filter((incident) => isOpenIncident(incident) && incident.severity === "CRITICAL").length,
      inProgress: incidents.filter((incident) => incident.status === "in_progress").length,
      resolved: incidents.filter((incident) => incident.status === "resolved").length,
    }),
    [incidents],
  );

  return (
    <AdminShell
      activeHref="/admin"
      title="Bảng điều phối vận hành"
      subtitle="Theo dõi, lọc và cập nhật trạng thái xử lý sự cố theo thời gian thực."
    >
      {error ? (
        <section className="rounded-2xl border border-[rgba(255,113,98,0.35)] bg-[rgba(255,113,98,0.12)] px-4 py-3 text-sm text-foreground">
          {error}
        </section>
      ) : null}

      <section className="grid gap-4 md:grid-cols-4">
        {[
          ["Đang mở", queueStats.open],
          ["Khẩn cấp", queueStats.critical],
          ["Đang xử lý", queueStats.inProgress],
          ["Đã xử lý", queueStats.resolved],
        ].map(([label, value]) => (
          <article key={label} className="panel rounded-3xl p-5">
            <p className="text-xs uppercase tracking-[0.16em] text-text-secondary">{label}</p>
            <p className="mt-2 text-3xl font-bold text-foreground">{value}</p>
          </article>
        ))}
      </section>

      <section className="grid gap-5 xl:grid-cols-[minmax(0,0.95fr)_minmax(0,1.35fr)]">
        <article className="panel rounded-3xl p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.18em] text-text-secondary">Ưu tiên điều phối</p>
              <h2 className="headline mt-2 text-2xl font-bold">Khu vực cần xử lý trước</h2>
            </div>
            {priorityDistrict ? (
              <button
                type="button"
                onClick={() => setPriorityDistrict(null)}
                className="rounded-xl border border-outline-variant/40 px-3 py-2 text-sm text-text-secondary transition hover:border-primary/70 hover:text-foreground"
              >
                Xóa lọc khu vực
              </button>
            ) : null}
          </div>

          {topPriorityArea ? (
            <div className="mt-5 rounded-2xl border border-[rgba(255,113,98,0.4)] bg-[rgba(255,113,98,0.12)] p-4">
              <p className="text-xs font-bold uppercase tracking-[0.18em] text-tertiary">Ưu tiên hàng đầu</p>
              <div className="mt-3 flex flex-wrap items-end justify-between gap-3">
                <div>
                  <h3 className="text-2xl font-bold text-foreground">{topPriorityArea.district}</h3>
                  <p className="mt-2 text-sm leading-6 text-text-secondary">{buildPriorityReason(topPriorityArea)}</p>
                </div>
                <div className="text-right">
                  <p className="headline text-4xl font-bold text-tertiary">{Math.round(topPriorityArea.score)}</p>
                  <p className="text-xs uppercase tracking-[0.14em] text-text-secondary">điểm ưu tiên</p>
                </div>
              </div>
              {topPriorityArea.topIncident ? (
                <p className="mt-3 rounded-xl bg-surface-high px-3 py-2 text-sm text-foreground">
                  Sự cố nổi bật: {topPriorityArea.topIncident.title}
                </p>
              ) : null}
            </div>
          ) : (
            <div className="mt-5 rounded-2xl border border-outline-variant/35 bg-surface-high p-4 text-sm text-text-secondary">
              Chưa có khu vực nào cần ưu tiên. Các sự cố mở sẽ xuất hiện tại đây.
            </div>
          )}

          <div className="mt-5 space-y-3">
            {priorityAreas.slice(0, 6).map((area, index) => {
              const active = priorityDistrict === area.district;
              const priorityLabel = getPriorityLabel(area);

              return (
                <button
                  key={area.district}
                  type="button"
                  onClick={() => setPriorityDistrict(active ? null : area.district)}
                  className={
                    active
                      ? "block w-full rounded-2xl border border-primary/70 bg-[rgba(133,173,255,0.16)] p-4 text-left"
                      : "block w-full rounded-2xl border border-outline-variant/35 bg-surface-high p-4 text-left transition hover:border-primary/60"
                  }
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-xs uppercase tracking-[0.16em] text-text-secondary">
                        #{index + 1} · {priorityLabel}
                      </p>
                      <h3 className="mt-1 text-lg font-bold text-foreground">{area.district}</h3>
                    </div>
                    <span className="rounded-full bg-surface-low px-3 py-1 text-sm font-bold text-primary">
                      {Math.round(area.score)}
                    </span>
                  </div>
                  <p className="mt-3 text-sm leading-6 text-text-secondary">{buildPriorityReason(area)}</p>
                  <div className="mt-3 h-2 rounded-full bg-surface-low">
                    <div
                      className="h-2 rounded-full bg-linear-to-r from-tertiary via-secondary to-primary"
                      style={{
                        width: `${Math.min(100, Math.max(8, (area.score / Math.max(priorityAreas[0]?.score ?? 1, 1)) * 100))}%`,
                      }}
                    />
                  </div>
                </button>
              );
            })}
          </div>
        </article>

        <section className="panel rounded-3xl p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="headline text-2xl font-bold">Danh sách sự cố</h2>
              {priorityDistrict ? <p className="mt-1 text-sm text-primary">Đang lọc khu vực: {priorityDistrict}</p> : null}
            </div>
            <p className="text-sm text-text-secondary">
              {loading ? "Đang tải dữ liệu..." : `${filteredIncidents.length} / ${incidents.length} sự cố`}
            </p>
          </div>

          <div className="mt-5 grid gap-3 xl:grid-cols-[minmax(0,1.25fr)_200px_200px_200px]">
            <input
              className="rounded-xl border border-outline-variant/40 bg-surface-high px-3 py-2 text-sm"
              placeholder="Tìm theo tiêu đề, loại sự cố, quận/huyện, địa chỉ"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
            <select
              className="rounded-xl border border-outline-variant/40 bg-surface-high px-3 py-2 text-sm"
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value as "ALL" | UiIncidentStatus)}
            >
              {statusFilters.map((status) => (
                <option key={status} value={status}>
                  {status === "ALL" ? "Tất cả trạng thái" : statusLabels[status]}
                </option>
              ))}
            </select>
            <select
              className="rounded-xl border border-outline-variant/40 bg-surface-high px-3 py-2 text-sm"
              value={severityFilter}
              onChange={(event) => setSeverityFilter(event.target.value as "ALL" | Severity)}
            >
              {severityFilters.map((severity) => (
                <option key={severity} value={severity}>
                  {severity === "ALL" ? "Tất cả mức độ" : severityLabels[severity]}
                </option>
              ))}
            </select>
            <select
              className="rounded-xl border border-outline-variant/40 bg-surface-high px-3 py-2 text-sm"
              value={dateWindow}
              onChange={(event) => setDateWindow(event.target.value as DateWindow)}
            >
              {(Object.keys(dateWindowLabels) as DateWindow[]).map((window) => (
                <option key={window} value={window}>
                  {dateWindowLabels[window]}
                </option>
              ))}
            </select>
          </div>

          <div className="mt-3 grid gap-3 xl:grid-cols-[220px_220px_220px_1fr_auto]">
            <input
              type="number"
              min="0"
              className="rounded-xl border border-outline-variant/40 bg-surface-high px-3 py-2 text-sm"
              placeholder="Tối thiểu lượt quan tâm"
              value={minimumVotes}
              onChange={(event) => setMinimumVotes(event.target.value)}
            />
            <input
              type="number"
              min="0"
              className="rounded-xl border border-outline-variant/40 bg-surface-high px-3 py-2 text-sm"
              placeholder="Tối thiểu bình luận"
              value={minimumComments}
              onChange={(event) => setMinimumComments(event.target.value)}
            />
            <select
              className="rounded-xl border border-outline-variant/40 bg-surface-high px-3 py-2 text-sm"
              value={priorityDistrict ?? ""}
              onChange={(event) => setPriorityDistrict(event.target.value || null)}
            >
              <option value="">Tất cả khu vực</option>
              {availableDistricts.map((district) => (
                <option key={district} value={district}>
                  {district}
                </option>
              ))}
            </select>
            <label className="flex items-center gap-3 rounded-xl border border-outline-variant/40 bg-surface-high px-3 py-2 text-sm text-foreground">
              <input type="checkbox" checked={openOnly} onChange={(event) => setOpenOnly(event.target.checked)} />
              Chỉ hiện sự cố đang mở
            </label>
            <button
              type="button"
              onClick={() => downloadIncidentCsv(filteredIncidents)}
              disabled={filteredIncidents.length === 0}
              className="rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-[#04152d] transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-60"
            >
              Xuất CSV
            </button>
          </div>

          <div className="mt-5 overflow-x-auto">
            <table className="min-w-full text-left text-sm">
              <thead>
                <tr className="text-xs uppercase tracking-[0.14em] text-text-secondary">
                  <th className="px-3 py-2">Ưu tiên</th>
                  <th className="px-3 py-2">Sự cố</th>
                  <th className="px-3 py-2">Khu vực</th>
                  <th className="px-3 py-2">Quan tâm</th>
                  <th className="px-3 py-2">Bình luận</th>
                  <th className="px-3 py-2">Thời gian tạo</th>
                  <th className="px-3 py-2">Trạng thái</th>
                  <th className="px-3 py-2">Cập nhật</th>
                </tr>
              </thead>
              <tbody>
                {filteredIncidents.map((incident) => (
                  <tr key={incident.id} className="border-t border-outline-variant/25">
                    <td className="px-3 py-3">
                      <span className="rounded-full bg-surface-low px-3 py-1 text-xs font-bold text-primary">
                        {Math.round(getIncidentPriorityScore(incident))}
                      </span>
                    </td>
                    <td className="px-3 py-3">
                      <p className="font-medium text-foreground">{incident.title}</p>
                      <p className="mt-1 text-xs text-text-secondary">
                        {incident.category} / {severityLabels[incident.severity]}
                      </p>
                    </td>
                    <td className="px-3 py-3">{incident.district}</td>
                    <td className="px-3 py-3">{incident.votes}</td>
                    <td className="px-3 py-3">{incident.comments}</td>
                    <td className="px-3 py-3 whitespace-nowrap text-xs text-text-secondary">
                      {formatIncidentCreatedAt(incident.createdAt)}
                    </td>
                    <td className="px-3 py-3">
                      <StatusPill tone={incident.status}>{statusLabels[incident.status]}</StatusPill>
                    </td>
                    <td className="px-3 py-3">
                      <select
                        className="rounded-xl border border-outline-variant/40 bg-surface-high px-3 py-2 text-sm"
                        value={incident.status.toUpperCase()}
                        disabled={activeIncidentId === incident.id}
                        onChange={(event) =>
                          void handleStatusChange(incident.id, event.target.value as ApiIncidentStatus)
                        }
                      >
                        {nextStatuses.map((status) => (
                          <option key={status} value={status}>
                            {statusLabels[status.toLowerCase() as UiIncidentStatus]}
                          </option>
                        ))}
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!loading && filteredIncidents.length === 0 ? (
              <div className="px-3 py-6 text-sm text-text-secondary">Chưa có sự cố nào trong danh sách.</div>
            ) : null}
          </div>
        </section>
      </section>
    </AdminShell>
  );
}
