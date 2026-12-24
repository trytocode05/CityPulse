"use client";

import Link from "next/link";
import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { AdminShell } from "@/components/admin-shell";
import { StatusPill } from "@/components/status-pill";
import {
  assignIncident,
  bulkAssign,
  bulkUpdateStatus,
  exportIncidentsCsv,
  getAdminUsers,
  getAssignableUsers,
  getAuditLogs,
  getIncidents,
  getOutbox,
  getPriorityAreas,
  readAuthSession,
  subscribeIncidentStream,
  toggleUserActive,
  updateIncidentStatus,
  updateUserRole,
  uploadResolutionProof,
  type ApiIncidentStatus,
  type AuditLogEntry,
  type Incident,
  type NotificationOutboxEntry,
  type PriorityArea,
  type Role,
  type Severity,
  type UiIncidentStatus,
  type UserSummary,
} from "@/lib/api";
import { compressImageFile } from "@/lib/image-compress";
import {
  formatCategoryLabel,
  roleLabels,
  severityLabels,
  slaStatusLabels,
  statusLabels,
} from "@/lib/site-data";

type AdminTab = "incidents" | "users" | "audit" | "outbox";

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

type DateWindow = "ALL" | "TODAY" | "7_DAYS" | "30_DAYS";

const dateWindowLabels: Record<DateWindow, string> = {
  ALL: "Toàn thời gian",
  TODAY: "Hôm nay",
  "7_DAYS": "7 ngày gần đây",
  "30_DAYS": "30 ngày gần đây",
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

function buildFallbackPriorityAreas(incidents: Incident[]): PriorityArea[] {
  const grouped = new Map<string, Incident[]>();
  incidents.forEach((incident) => {
    const district = incident.district.trim() || "Chưa xác định khu vực";
    grouped.set(district, [...(grouped.get(district) ?? []), incident]);
  });

  return Array.from(grouped.entries())
    .map(([district, items]) => {
      const openItems = items.filter(isOpenIncident);
      const topIncident =
        [...openItems].sort((a, b) => getIncidentPriorityScore(b) - getIncidentPriorityScore(a))[0] ?? null;
      const oldestOpenDays = openItems.reduce((max, incident) => {
        const ageDays = Math.max(
          0,
          Math.floor((Date.now() - new Date(incident.createdAt).getTime()) / 86_400_000),
        );
        return Math.max(max, ageDays);
      }, 0);
      const criticalCount = openItems.filter((i) => i.severity === "CRITICAL").length;
      const highCount = openItems.filter((i) => i.severity === "HIGH").length;
      const breachedSlaCount = openItems.filter((i) => i.slaStatus === "BREACHED").length;
      const totalVotes = items.reduce((sum, i) => sum + i.votes, 0);
      const score =
        openItems.reduce((sum, i) => sum + getIncidentPriorityScore(i), 0) + openItems.length * 10;

      const priorityLevel =
        criticalCount > 0 || score >= 120
          ? "Ưu tiên hàng đầu"
          : highCount > 0 || score >= 80
            ? "Cần xử lý sớm"
            : "Theo dõi";

      return {
        district,
        score,
        totalIncidents: items.length,
        openIncidents: openItems.length,
        criticalCount,
        highCount,
        breachedSlaCount,
        totalVotes,
        oldestOpenDays,
        priorityLevel,
        reason: `${openItems.length} sự cố chưa khép lại · ${totalVotes} lượt quan tâm`,
        topIncidentId: topIncident?.id ?? null,
        topIncidentTitle: topIncident?.title ?? null,
      };
    })
    .filter((area) => area.openIncidents > 0)
    .sort((a, b) => b.score - a.score);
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

export default function AdminPage() {
  const [role, setRole] = useState<Role | null>(null);
  const [activeTab, setActiveTab] = useState<AdminTab>("incidents");
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [backendPriorityAreas, setBackendPriorityAreas] = useState<PriorityArea[] | null>(null);
  const [assignableUsers, setAssignableUsers] = useState<UserSummary[]>([]);
  const [adminUsers, setAdminUsers] = useState<UserSummary[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [outboxEntries, setOutboxEntries] = useState<NotificationOutboxEntry[]>([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [activeIncidentId, setActiveIncidentId] = useState<string | null>(null);
  const [exportingCsv, setExportingCsv] = useState(false);

  // Filters
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"ALL" | UiIncidentStatus>("ALL");
  const [severityFilter, setSeverityFilter] = useState<"ALL" | Severity>("ALL");
  const [priorityDistrict, setPriorityDistrict] = useState<string | null>(null);
  const [dateWindow, setDateWindow] = useState<DateWindow>("ALL");
  const [minimumVotes, setMinimumVotes] = useState("0");
  const [minimumComments, setMinimumComments] = useState("0");
  const [openOnly, setOpenOnly] = useState(false);

  // Bulk selection & actions
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkStatus, setBulkStatus] = useState<ApiIncidentStatus>("CONFIRMED");
  const [bulkAssigneeId, setBulkAssigneeId] = useState("");
  const [bulkLoading, setBulkLoading] = useState(false);

  // Assign modal
  const [assignTarget, setAssignTarget] = useState<Incident | null>(null);
  const [assignUserId, setAssignUserId] = useState("");
  const [assignNote, setAssignNote] = useState("");
  const [assigning, setAssigning] = useState(false);

  // Resolution proof modal
  const [proofTarget, setProofTarget] = useState<Incident | null>(null);
  const [proofFiles, setProofFiles] = useState<File[]>([]);
  const [proofNote, setProofNote] = useState("");
  const [uploadingProof, setUploadingProof] = useState(false);

  // User management busy state
  const [busyUserId, setBusyUserId] = useState<string | null>(null);

  const loadOperationalData = useCallback(async () => {
    const session = readAuthSession();
    if (!session || (session.role !== "ADMIN" && session.role !== "MODERATOR" && session.role !== "OFFICIAL")) {
      setLoading(false);
      setError("Vui lòng đăng nhập bằng tài khoản vận hành (Điều phối viên / Cán bộ / Quản trị viên) để sử dụng khu vực này.");
      return;
    }

    setRole(session.role);

    try {
      const [incidentList, areas, assignable, logs] = await Promise.all([
        getIncidents(),
        getPriorityAreas(session.token).catch(() => null),
        getAssignableUsers(session.token).catch(() => [] as UserSummary[]),
        getAuditLogs(session.token, { limit: 60 }).catch(() => [] as AuditLogEntry[]),
      ]);

      setIncidents(incidentList);
      setBackendPriorityAreas(areas);
      setAssignableUsers(assignable);
      setAuditLogs(logs);

      if (session.role === "ADMIN") {
        const [users, outbox] = await Promise.all([
          getAdminUsers(session.token).catch(() => [] as UserSummary[]),
          getOutbox(session.token, 40).catch(() => [] as NotificationOutboxEntry[]),
        ]);
        setAdminUsers(users);
        setOutboxEntries(outbox);
      }
      setError(null);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Không thể tải dữ liệu vận hành.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    void loadOperationalData();

    const stream = subscribeIncidentStream({
      onIncidentChanged: (incident) => {
        if (!active) return;
        setIncidents((current) => {
          const exists = current.some((item) => item.id === incident.id);
          return exists ? current.map((item) => (item.id === incident.id ? incident : item)) : [incident, ...current];
        });
      },
      onIncidentDeleted: (deletedId) => {
        if (!active) return;
        setIncidents((current) => current.filter((item) => item.id !== deletedId));
        setSelectedIds((current) => current.filter((id) => id !== deletedId));
      },
      onVoteUpdated: (payload) => {
        if (!active) return;
        setIncidents((current) =>
          current.map((item) =>
            item.id === payload.incidentId
              ? {
                  ...item,
                  votes: payload.votes,
                  status: payload.status ? (payload.status.toLowerCase() as UiIncidentStatus) : item.status,
                }
              : item,
          ),
        );
      },
    });

    return () => {
      active = false;
      stream.close();
    };
  }, [loadOperationalData]);

  async function handleStatusChange(incident: Incident, status: ApiIncidentStatus): Promise<void> {
    if (status === "RESOLVED") {
      setProofTarget(incident);
      setProofFiles([]);
      setProofNote(incident.resolutionNote ?? "");
      return;
    }

    const token = readAuthSession()?.token;
    if (!token) {
      setError("Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.");
      return;
    }

    try {
      setActiveIncidentId(incident.id);
      const updatedIncident = await updateIncidentStatus(incident.id, { status }, token);
      setIncidents((current) =>
        current.map((item) => (item.id === incident.id ? updatedIncident : item)),
      );
      setFeedback(`Đã chuyển trạng thái sự cố "${incident.title}" sang ${statusLabels[updatedIncident.status]}.`);
      setError(null);
      const areas = await getPriorityAreas(token).catch(() => null);
      if (areas) setBackendPriorityAreas(areas);
    } catch (updateError) {
      setError(updateError instanceof Error ? updateError.message : "Không thể cập nhật trạng thái sự cố.");
    } finally {
      setActiveIncidentId(null);
    }
  }

  async function handleSubmitResolutionProof(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const token = readAuthSession()?.token;
    if (!proofTarget || !token) return;

    try {
      setUploadingProof(true);
      setError(null);
      let updated: Incident;
      if (proofFiles.length > 0) {
        const compressedFiles: File[] = [];
        for (const file of proofFiles) {
          const result = await compressImageFile(file, { maxDimension: 1600, maxBytes: 1_500_000 });
          compressedFiles.push(result.file);
        }
        updated = await uploadResolutionProof(
          proofTarget.id,
          { images: compressedFiles, note: proofNote, markResolved: true },
          token,
        );
      } else {
        updated = await updateIncidentStatus(
          proofTarget.id,
          { status: "RESOLVED", note: proofNote.trim() || undefined },
          token,
        );
      }
      setIncidents((current) => current.map((item) => (item.id === updated.id ? updated : item)));
      setProofTarget(null);
      setProofFiles([]);
      setProofNote("");
      setFeedback(`Đã hoàn tất xử lý sự cố "${updated.title}".`);
    } catch (proofError) {
      setError(proofError instanceof Error ? proofError.message : "Không thể hoàn tất xử lý và tải minh chứng.");
    } finally {
      setUploadingProof(false);
    }
  }

  async function handleAssignSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const token = readAuthSession()?.token;
    if (!assignTarget || !token || !assignUserId) return;

    try {
      setAssigning(true);
      const updated = await assignIncident(assignTarget.id, assignUserId, assignNote, token);
      setIncidents((current) => current.map((item) => (item.id === updated.id ? updated : item)));
      setAssignTarget(null);
      setAssignNote("");
      setFeedback(`Đã phân công sự cố "${updated.title}" cho ${updated.assignedToName ?? "cán bộ xử lý"}.`);
      setError(null);
    } catch (assignError) {
      setError(assignError instanceof Error ? assignError.message : "Không thể phân công sự cố.");
    } finally {
      setAssigning(false);
    }
  }

  async function handleBulkStatus(): Promise<void> {
    const token = readAuthSession()?.token;
    if (!token || selectedIds.length === 0) return;

    try {
      setBulkLoading(true);
      const updatedList = await bulkUpdateStatus(selectedIds, bulkStatus, undefined, token);
      const updatedMap = new Map(updatedList.map((i) => [i.id, i]));
      setIncidents((current) => current.map((item) => updatedMap.get(item.id) ?? item));
      setSelectedIds([]);
      setFeedback(`Đã cập nhật hàng loạt ${updatedList.length} sự cố.`);
      setError(null);
    } catch (bulkError) {
      setError(bulkError instanceof Error ? bulkError.message : "Không thể cập nhật hàng loạt.");
    } finally {
      setBulkLoading(false);
    }
  }

  async function handleBulkAssign(): Promise<void> {
    const token = readAuthSession()?.token;
    if (!token || selectedIds.length === 0 || !bulkAssigneeId) return;

    try {
      setBulkLoading(true);
      const updatedList = await bulkAssign(selectedIds, bulkAssigneeId, undefined, token);
      const updatedMap = new Map(updatedList.map((i) => [i.id, i]));
      setIncidents((current) => current.map((item) => updatedMap.get(item.id) ?? item));
      setSelectedIds([]);
      setFeedback(`Đã phân công hàng loạt ${updatedList.length} sự cố.`);
      setError(null);
    } catch (bulkError) {
      setError(bulkError instanceof Error ? bulkError.message : "Không thể phân công hàng loạt.");
    } finally {
      setBulkLoading(false);
    }
  }

  async function handleRoleChange(userId: string, nextRole: Role): Promise<void> {
    const token = readAuthSession()?.token;
    if (!token) return;
    try {
      setBusyUserId(userId);
      const updated = await updateUserRole(userId, nextRole, token);
      setAdminUsers((current) => current.map((user) => (user.id === userId ? updated : user)));
      setFeedback(`Đã cập nhật vai trò của ${updated.fullName} thành ${roleLabels[updated.role]}.`);
      setError(null);
    } catch (roleError) {
      setError(roleError instanceof Error ? roleError.message : "Không thể đổi vai trò người dùng.");
    } finally {
      setBusyUserId(null);
    }
  }

  async function handleToggleActive(user: UserSummary): Promise<void> {
    const token = readAuthSession()?.token;
    if (!token) return;
    const nextActive = user.active === false;
    try {
      setBusyUserId(user.id);
      const updated = await toggleUserActive(user.id, nextActive, token);
      setAdminUsers((current) => current.map((u) => (u.id === user.id ? updated : u)));
      setFeedback(
        nextActive
          ? `Đã mở khóa tài khoản ${updated.fullName}.`
          : `Đã vô hiệu hóa tài khoản ${updated.fullName}.`,
      );
      setError(null);
    } catch (toggleError) {
      setError(toggleError instanceof Error ? toggleError.message : "Không thể thay đổi trạng thái tài khoản.");
    } finally {
      setBusyUserId(null);
    }
  }

  async function handleExportServerCsv(): Promise<void> {
    const token = readAuthSession()?.token;
    if (!token) return;
    try {
      setExportingCsv(true);
      const blob = await exportIncidentsCsv(token, {
        status: statusFilter === "ALL" ? undefined : (statusFilter.toUpperCase() as ApiIncidentStatus),
        district: priorityDistrict ?? undefined,
        severity: severityFilter === "ALL" ? undefined : severityFilter,
        q: query.trim() || undefined,
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `citypulse-su-co-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.append(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (exportError) {
      setError(exportError instanceof Error ? exportError.message : "Không thể xuất tệp CSV từ máy chủ.");
    } finally {
      setExportingCsv(false);
    }
  }

  const priorityAreas = useMemo(() => {
    if (backendPriorityAreas && backendPriorityAreas.length > 0) {
      return backendPriorityAreas;
    }
    return buildFallbackPriorityAreas(incidents);
  }, [backendPriorityAreas, incidents]);

  const topPriorityArea = priorityAreas[0] ?? null;

  const availableDistricts = useMemo(
    () =>
      [...new Set(incidents.map((incident) => incident.district.trim()).filter(Boolean))].sort((a, b) =>
        a.localeCompare(b, "vi"),
      ),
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
  }, [
    dateWindow,
    incidents,
    minimumComments,
    minimumVotes,
    openOnly,
    priorityDistrict,
    query,
    severityFilter,
    statusFilter,
  ]);

  const queueStats = useMemo(
    () => ({
      open: incidents.filter(isOpenIncident).length,
      critical: incidents.filter((incident) => isOpenIncident(incident) && incident.severity === "CRITICAL").length,
      breachedSla: incidents.filter((incident) => isOpenIncident(incident) && incident.slaStatus === "BREACHED").length,
      resolved: incidents.filter((incident) => incident.status === "resolved").length,
    }),
    [incidents],
  );

  const allFilteredSelected =
    filteredIncidents.length > 0 && filteredIncidents.every((item) => selectedIds.includes(item.id));

  return (
    <AdminShell
      activeHref="/admin"
      title="Bảng điều phối vận hành"
      subtitle="Phân công cán bộ xử lý, đính kèm ảnh minh chứng sau khắc phục, quản lý người dùng và theo dõi nhật ký hệ thống."
    >
      {error ? (
        <section className="rounded-2xl border border-[rgba(255,113,98,0.35)] bg-[rgba(255,113,98,0.12)] px-4 py-3 text-sm text-foreground">
          {error}
        </section>
      ) : null}

      {feedback ? (
        <section className="rounded-2xl border border-[rgba(16,185,129,0.35)] bg-[rgba(16,185,129,0.12)] px-4 py-3 text-sm text-foreground">
          {feedback}
        </section>
      ) : null}

      <section className="grid gap-4 md:grid-cols-4">
        {[
          ["Đang mở", queueStats.open],
          ["Khẩn cấp", queueStats.critical],
          ["Quá hạn SLA", queueStats.breachedSla],
          ["Đã xử lý", queueStats.resolved],
        ].map(([label, value]) => (
          <article key={label} className="panel rounded-3xl p-5">
            <p className="text-xs uppercase tracking-[0.16em] text-text-secondary">{label}</p>
            <p className="mt-2 text-3xl font-bold text-foreground">{value}</p>
          </article>
        ))}
      </section>

      <section className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setActiveTab("incidents")}
            className={
              activeTab === "incidents"
                ? "rounded-full bg-primary px-4 py-2 text-sm font-semibold text-[#04152d]"
                : "rounded-full border border-outline-variant/40 bg-surface-high px-4 py-2 text-sm text-text-secondary hover:text-foreground"
            }
          >
            Điều phối sự cố
          </button>
          {role === "ADMIN" ? (
            <button
              type="button"
              onClick={() => setActiveTab("users")}
              className={
                activeTab === "users"
                  ? "rounded-full bg-primary px-4 py-2 text-sm font-semibold text-[#04152d]"
                  : "rounded-full border border-outline-variant/40 bg-surface-high px-4 py-2 text-sm text-text-secondary hover:text-foreground"
              }
            >
              Nhân sự & Phân quyền
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => setActiveTab("audit")}
            className={
              activeTab === "audit"
                ? "rounded-full bg-primary px-4 py-2 text-sm font-semibold text-[#04152d]"
                : "rounded-full border border-outline-variant/40 bg-surface-high px-4 py-2 text-sm text-text-secondary hover:text-foreground"
            }
          >
            Nhật ký kiểm toán
          </button>
          {role === "ADMIN" ? (
            <button
              type="button"
              onClick={() => setActiveTab("outbox")}
              className={
                activeTab === "outbox"
                  ? "rounded-full bg-primary px-4 py-2 text-sm font-semibold text-[#04152d]"
                  : "rounded-full border border-outline-variant/40 bg-surface-high px-4 py-2 text-sm text-text-secondary hover:text-foreground"
              }
            >
              Hàng đợi thông báo
            </button>
          ) : null}
        </div>
        <button
          type="button"
          onClick={() => void loadOperationalData()}
          className="rounded-xl border border-outline-variant/40 bg-surface-high px-3.5 py-2 text-xs font-semibold text-foreground hover:border-primary/60"
        >
          Làm mới dữ liệu
        </button>
      </section>

      {activeTab === "incidents" ? (
        <section className="grid gap-5 xl:grid-cols-[minmax(0,0.9fr)_minmax(0,1.4fr)]">
          <article className="panel rounded-3xl p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.18em] text-text-secondary">
                  Ưu tiên điều phối
                </p>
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
                <p className="text-xs font-bold uppercase tracking-[0.18em] text-tertiary">
                  {topPriorityArea.priorityLevel}
                </p>
                <div className="mt-3 flex flex-wrap items-end justify-between gap-3">
                  <div>
                    <h3 className="text-2xl font-bold text-foreground">{topPriorityArea.district}</h3>
                    <p className="mt-2 text-sm leading-6 text-text-secondary">{topPriorityArea.reason}</p>
                  </div>
                  <div className="text-right">
                    <p className="headline text-4xl font-bold text-tertiary">
                      {Math.round(topPriorityArea.score)}
                    </p>
                    <p className="text-xs uppercase tracking-[0.14em] text-text-secondary">điểm ưu tiên</p>
                  </div>
                </div>
                {topPriorityArea.topIncidentTitle ? (
                  <p className="mt-3 rounded-xl bg-surface-high px-3 py-2 text-sm text-foreground">
                    Sự cố nổi bật: {topPriorityArea.topIncidentTitle}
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
                          #{index + 1} · {area.priorityLevel}
                        </p>
                        <h3 className="mt-1 text-lg font-bold text-foreground">{area.district}</h3>
                      </div>
                      <span className="rounded-full bg-surface-low px-3 py-1 text-sm font-bold text-primary">
                        {Math.round(area.score)}
                      </span>
                    </div>
                    <p className="mt-2 text-xs leading-5 text-text-secondary">{area.reason}</p>
                    <div className="mt-3 h-2 rounded-full bg-surface-low">
                      <div
                        className="h-2 rounded-full bg-linear-to-r from-tertiary via-secondary to-primary"
                        style={{
                          width: `${Math.min(
                            100,
                            Math.max(8, (area.score / Math.max(priorityAreas[0]?.score ?? 1, 1)) * 100),
                          )}%`,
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
                {priorityDistrict ? (
                  <p className="mt-1 text-sm text-primary">Đang lọc khu vực: {priorityDistrict}</p>
                ) : null}
              </div>
              <p className="text-sm text-text-secondary">
                {loading ? "Đang tải dữ liệu..." : `${filteredIncidents.length} / ${incidents.length} sự cố`}
              </p>
            </div>

            <div className="mt-5 grid gap-3 xl:grid-cols-[minmax(0,1.25fr)_180px_180px_180px]">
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

            <div className="mt-3 grid gap-3 xl:grid-cols-[180px_180px_200px_1fr_auto]">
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
              <label className="flex items-center gap-2 rounded-xl border border-outline-variant/40 bg-surface-high px-3 py-2 text-sm text-foreground">
                <input
                  type="checkbox"
                  checked={openOnly}
                  onChange={(event) => setOpenOnly(event.target.checked)}
                />
                Chỉ hiện sự cố đang mở
              </label>
              <button
                type="button"
                onClick={() => void handleExportServerCsv()}
                disabled={exportingCsv}
                className="rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-[#04152d] transition hover:brightness-110 disabled:opacity-60"
              >
                {exportingCsv ? "Đang xuất..." : "Xuất CSV"}
              </button>
            </div>

            {selectedIds.length > 0 ? (
              <div className="mt-4 flex flex-wrap items-center gap-3 rounded-2xl border border-primary/40 bg-primary/10 px-4 py-3 text-xs">
                <span className="font-bold text-primary">Đã chọn {selectedIds.length} sự cố</span>
                <select
                  className="rounded-lg border border-outline-variant/40 bg-surface-card px-2.5 py-1.5 text-xs"
                  value={bulkStatus}
                  onChange={(event) => setBulkStatus(event.target.value as ApiIncidentStatus)}
                >
                  {nextStatuses.map((status) => (
                    <option key={status} value={status}>
                      {statusLabels[status.toLowerCase() as UiIncidentStatus]}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={bulkLoading}
                  onClick={() => void handleBulkStatus()}
                  className="rounded-lg bg-primary px-3 py-1.5 font-semibold text-[#04152d] disabled:opacity-60"
                >
                  Đổi trạng thái hàng loạt
                </button>
                {assignableUsers.length > 0 ? (
                  <>
                    <select
                      className="rounded-lg border border-outline-variant/40 bg-surface-card px-2.5 py-1.5 text-xs"
                      value={bulkAssigneeId}
                      onChange={(event) => setBulkAssigneeId(event.target.value)}
                    >
                      <option value="">Chọn cán bộ phụ trách...</option>
                      {assignableUsers.map((user) => (
                        <option key={user.id} value={user.id}>
                          {user.fullName} ({roleLabels[user.role]})
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={bulkLoading || !bulkAssigneeId}
                      onClick={() => void handleBulkAssign()}
                      className="rounded-lg border border-primary/50 bg-surface-card px-3 py-1.5 font-semibold text-primary disabled:opacity-60"
                    >
                      Giao hàng loạt
                    </button>
                  </>
                ) : null}
                <button
                  type="button"
                  onClick={() => setSelectedIds([])}
                  className="ml-auto text-text-secondary hover:text-foreground"
                >
                  Bỏ chọn
                </button>
              </div>
            ) : null}

            <div className="mt-5 overflow-x-auto">
              <table className="min-w-full text-left text-sm">
                <thead>
                  <tr className="text-xs uppercase tracking-[0.14em] text-text-secondary">
                    <th className="px-2 py-2">
                      <input
                        type="checkbox"
                        aria-label="Chọn tất cả sự cố"
                        checked={allFilteredSelected}
                        onChange={(event) => {
                          if (event.target.checked) {
                            setSelectedIds(filteredIncidents.map((item) => item.id));
                          } else {
                            setSelectedIds([]);
                          }
                        }}
                      />
                    </th>
                    <th className="px-3 py-2">Ưu tiên</th>
                    <th className="px-3 py-2">Sự cố</th>
                    <th className="px-3 py-2">Khu vực</th>
                    <th className="px-3 py-2">Phụ trách</th>
                    <th className="px-3 py-2">Trạng thái</th>
                    <th className="px-3 py-2">Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredIncidents.map((incident) => {
                    const checked = selectedIds.includes(incident.id);
                    return (
                      <tr key={incident.id} className="border-t border-outline-variant/25">
                        <td className="px-2 py-3">
                          <input
                            type="checkbox"
                            aria-label={`Chọn ${incident.title}`}
                            checked={checked}
                            onChange={(event) => {
                              setSelectedIds((current) =>
                                event.target.checked
                                  ? [...current, incident.id]
                                  : current.filter((id) => id !== incident.id),
                              );
                            }}
                          />
                        </td>
                        <td className="px-3 py-3">
                          <span className="rounded-full bg-surface-low px-3 py-1 text-xs font-bold text-primary">
                            {Math.round(getIncidentPriorityScore(incident))}
                          </span>
                        </td>
                        <td className="px-3 py-3">
                          <Link
                            href={`/incidents/${incident.id}`}
                            className="font-medium text-foreground hover:text-primary"
                          >
                            {incident.title}
                          </Link>
                          <p className="mt-1 text-xs text-text-secondary">
                            {formatCategoryLabel(incident.category)} · {severityLabels[incident.severity]} ·{" "}
                            {incident.votes} lượt quan tâm · {incident.comments} bình luận
                          </p>
                          {incident.slaStatus ? (
                            <p className="mt-0.5 text-[11px] text-secondary">
                              SLA: {slaStatusLabels[incident.slaStatus] ?? incident.slaStatus}
                            </p>
                          ) : null}
                        </td>
                        <td className="px-3 py-3">{incident.district}</td>
                        <td className="px-3 py-3">
                          <div className="space-y-1">
                            <p className="text-xs text-foreground">
                              {incident.assignedToName ?? "Chưa phân công"}
                            </p>
                            <button
                              type="button"
                              onClick={() => {
                                setAssignTarget(incident);
                                setAssignUserId(incident.assignedToId ?? assignableUsers[0]?.id ?? "");
                                setAssignNote("");
                              }}
                              className="rounded-lg border border-outline-variant/40 px-2.5 py-1 text-xs font-medium text-primary hover:border-primary/60"
                            >
                              Phân công
                            </button>
                          </div>
                        </td>
                        <td className="px-3 py-3">
                          <StatusPill tone={incident.status}>{statusLabels[incident.status]}</StatusPill>
                        </td>
                        <td className="px-3 py-3">
                          <div className="flex flex-col gap-1.5">
                            <select
                              className="rounded-xl border border-outline-variant/40 bg-surface-high px-2.5 py-1.5 text-xs"
                              value={incident.status.toUpperCase()}
                              disabled={activeIncidentId === incident.id}
                              onChange={(event) =>
                                void handleStatusChange(incident, event.target.value as ApiIncidentStatus)
                              }
                            >
                              {nextStatuses.map((status) => (
                                <option key={status} value={status}>
                                  {statusLabels[status.toLowerCase() as UiIncidentStatus]}
                                </option>
                              ))}
                            </select>
                            <button
                              type="button"
                              onClick={() => {
                                setProofTarget(incident);
                                setProofFiles([]);
                                setProofNote(incident.resolutionNote ?? "");
                              }}
                              className="rounded-lg border border-success/40 bg-success/10 px-2.5 py-1 text-[11px] font-semibold text-success hover:bg-success/20"
                            >
                              Ảnh minh chứng xử lý
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {!loading && filteredIncidents.length === 0 ? (
                <div className="px-3 py-6 text-sm text-text-secondary">
                  Chưa có sự cố nào phù hợp bộ lọc.
                </div>
              ) : null}
            </div>
          </section>
        </section>
      ) : null}

      {activeTab === "users" && role === "ADMIN" ? (
        <section className="panel rounded-3xl p-6">
          <h2 className="headline text-2xl font-bold">Nhân sự & Phân quyền tài khoản</h2>
          <p className="mt-1 text-sm text-text-secondary">
            Quản lý vai trò vận hành (Người dân / Điều phối viên / Cán bộ xử lý / Quản trị viên) và trạng thái hoạt động.
          </p>
          <div className="mt-5 overflow-x-auto">
            <table className="min-w-full text-left text-sm">
              <thead>
                <tr className="text-xs uppercase tracking-[0.14em] text-text-secondary">
                  <th className="px-3 py-2">Họ tên</th>
                  <th className="px-3 py-2">Email</th>
                  <th className="px-3 py-2">Điểm XP</th>
                  <th className="px-3 py-2">Vai trò</th>
                  <th className="px-3 py-2">Trạng thái</th>
                  <th className="px-3 py-2">Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {adminUsers.map((user) => {
                  const isActive = user.active !== false;
                  return (
                    <tr key={user.id} className="border-t border-outline-variant/25">
                      <td className="px-3 py-3 font-medium text-foreground">{user.fullName}</td>
                      <td className="px-3 py-3 text-text-secondary">{user.email}</td>
                      <td className="px-3 py-3 text-secondary">{user.civicXp ?? 0} XP</td>
                      <td className="px-3 py-3">
                        <select
                          className="rounded-xl border border-outline-variant/40 bg-surface-high px-2.5 py-1.5 text-xs"
                          value={user.role}
                          disabled={busyUserId === user.id}
                          onChange={(event) => void handleRoleChange(user.id, event.target.value as Role)}
                        >
                          {(Object.keys(roleLabels) as Role[]).map((r) => (
                            <option key={r} value={r}>
                              {roleLabels[r]}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="px-3 py-3">
                        <span
                          className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                            isActive ? "bg-success/15 text-success" : "bg-tertiary/20 text-tertiary"
                          }`}
                        >
                          {isActive ? "Đang hoạt động" : "Đã khóa"}
                        </span>
                      </td>
                      <td className="px-3 py-3">
                        <button
                          type="button"
                          disabled={busyUserId === user.id}
                          onClick={() => void handleToggleActive(user)}
                          className={`rounded-xl border px-3 py-1.5 text-xs font-semibold ${
                            isActive
                              ? "border-tertiary/40 text-tertiary hover:bg-tertiary/15"
                              : "border-success/40 text-success hover:bg-success/15"
                          }`}
                        >
                          {isActive ? "Khóa tài khoản" : "Mở khóa"}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {adminUsers.length === 0 ? (
              <p className="mt-4 text-sm text-text-secondary">Chưa có danh sách người dùng.</p>
            ) : null}
          </div>
        </section>
      ) : null}

      {activeTab === "audit" ? (
        <section className="panel rounded-3xl p-6">
          <h2 className="headline text-2xl font-bold">Nhật ký kiểm toán hệ thống</h2>
          <p className="mt-1 text-sm text-text-secondary">
            Theo dõi mọi thay đổi trạng thái, phân công, kiểm chứng và chỉnh sửa sự cố.
          </p>
          <div className="mt-5 space-y-3">
            {auditLogs.length === 0 ? (
              <p className="text-sm text-text-secondary">Chưa ghi nhận nhật ký hoạt động nào.</p>
            ) : (
              auditLogs.map((log) => (
                <div
                  key={log.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-outline-variant/30 bg-surface-high px-4 py-3 text-sm"
                >
                  <div>
                    <p className="font-semibold text-foreground">{log.summary}</p>
                    <p className="mt-1 text-xs text-text-secondary">
                      Hành động: {log.action}
                      {log.actorName ? ` · Thực hiện bởi: ${log.actorName}` : ""}
                    </p>
                  </div>
                  <div className="text-right text-xs text-text-secondary">
                    <p>{new Date(log.createdAt).toLocaleString("vi-VN")}</p>
                    {log.incidentId ? (
                      <Link href={`/incidents/${log.incidentId}`} className="text-primary hover:underline">
                        Mở sự cố
                      </Link>
                    ) : null}
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      ) : null}

      {activeTab === "outbox" && role === "ADMIN" ? (
        <section className="panel rounded-3xl p-6">
          <h2 className="headline text-2xl font-bold">Hàng đợi thông báo (Email & Push)</h2>
          <p className="mt-1 text-sm text-text-secondary">
            Nhật ký gửi thông báo ra bên ngoài hoặc chế độ mô phỏng cục bộ (mã đặt lại mật khẩu đã được ẩn).
          </p>
          <div className="mt-5 space-y-3">
            {outboxEntries.length === 0 ? (
              <p className="text-sm text-text-secondary">Chưa có bản ghi gửi thông báo nào.</p>
            ) : (
              outboxEntries.map((entry) => (
                <div
                  key={entry.id}
                  className="rounded-2xl border border-outline-variant/30 bg-surface-high p-4 text-sm"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="rounded-full bg-primary/15 px-2.5 py-0.5 text-xs font-bold text-primary">
                        {entry.channel}
                      </span>
                      <span className="font-semibold text-foreground">{entry.subject}</span>
                    </div>
                    <span className="rounded-full bg-surface-low px-2.5 py-0.5 text-xs text-secondary">
                      {entry.status === "SENT"
                        ? "Đã gửi"
                        : entry.status === "SIMULATED"
                          ? "Mô phỏng cục bộ"
                          : entry.status === "FAILED"
                            ? "Thất bại"
                            : entry.status}
                    </span>
                  </div>
                  <p className="mt-2 text-xs text-text-secondary">Người nhận: {entry.recipient}</p>
                  <p className="mt-1 text-xs leading-5 text-foreground/85">{entry.body}</p>
                  <p className="mt-2 text-[11px] text-text-secondary">
                    {new Date(entry.createdAt).toLocaleString("vi-VN")}
                  </p>
                </div>
              ))
            )}
          </div>
        </section>
      ) : null}

      {assignTarget ? (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="panel w-full max-w-md rounded-3xl p-6">
            <h3 className="headline text-xl font-bold">Phân công xử lý sự cố</h3>
            <p className="mt-1 text-xs text-text-secondary">{assignTarget.title}</p>
            <form className="mt-4 space-y-3" onSubmit={handleAssignSubmit}>
              <div>
                <label className="text-xs text-text-secondary">Cán bộ / Điều phối viên phụ trách</label>
                <select
                  className="mt-1 w-full rounded-xl border border-outline-variant/40 bg-surface-high px-3 py-2 text-sm"
                  value={assignUserId}
                  onChange={(event) => setAssignUserId(event.target.value)}
                >
                  <option value="">Chọn người phụ trách...</option>
                  {assignableUsers.map((user) => (
                    <option key={user.id} value={user.id}>
                      {user.fullName} ({roleLabels[user.role]})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs text-text-secondary">Ghi chú phân công (không bắt buộc)</label>
                <textarea
                  rows={2}
                  className="mt-1 w-full rounded-xl border border-outline-variant/40 bg-surface-high px-3 py-2 text-sm"
                  placeholder="Hướng dẫn xử lý hiện trường..."
                  value={assignNote}
                  onChange={(event) => setAssignNote(event.target.value)}
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setAssignTarget(null)}
                  className="rounded-xl border border-outline-variant/40 px-4 py-2 text-sm text-text-secondary"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={assigning || !assignUserId}
                  className="rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-[#04152d] disabled:opacity-60"
                >
                  {assigning ? "Đang giao..." : "Xác nhận phân công"}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {proofTarget ? (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="panel w-full max-w-md rounded-3xl p-6">
            <h3 className="headline text-xl font-bold">Hoàn tất & Tải minh chứng sau khắc phục</h3>
            <p className="mt-1 text-xs text-text-secondary">{proofTarget.title}</p>
            <form className="mt-4 space-y-3" onSubmit={handleSubmitResolutionProof}>
              <div>
                <label className="text-xs text-text-secondary">Ảnh minh chứng sau xử lý</label>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  multiple
                  className="mt-1 w-full rounded-xl border border-outline-variant/40 bg-surface-high px-3 py-2 text-xs"
                  onChange={(event) => setProofFiles(Array.from(event.target.files ?? []))}
                />
                <p className="mt-1 text-[11px] text-text-secondary">
                  Khuyến nghị đính kèm ảnh hiện trường sau khi khắc phục để người dân đối chiếu Trước & Sau.
                </p>
              </div>
              <div>
                <label className="text-xs text-text-secondary">Ghi chú kết quả khắc phục</label>
                <textarea
                  rows={3}
                  className="mt-1 w-full rounded-xl border border-outline-variant/40 bg-surface-high px-3 py-2 text-sm"
                  placeholder="Ví dụ: Đã vá mặt đường và thông thoáng cống thoát nước..."
                  value={proofNote}
                  onChange={(event) => setProofNote(event.target.value)}
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setProofTarget(null)}
                  className="rounded-xl border border-outline-variant/40 px-4 py-2 text-sm text-text-secondary"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={uploadingProof}
                  className="rounded-xl bg-success px-4 py-2 text-sm font-semibold text-[#032116] disabled:opacity-60"
                >
                  {uploadingProof ? "Đang cập nhật..." : "Đánh dấu Đã xử lý"}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </AdminShell>
  );
}
