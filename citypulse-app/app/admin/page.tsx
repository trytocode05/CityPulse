"use client";

import Link from "next/link";
import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { AdminShell } from "@/components/admin-shell";
import { AuthGuard } from "@/components/auth-guard";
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
        [...openItems].sort((a, b) => getIncidentPriorityScore(b) - getIncidentPriorityScore(a))[0] ??
        null;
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

function AdminPageContent() {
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

  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"ALL" | UiIncidentStatus>("ALL");
  const [severityFilter, setSeverityFilter] = useState<"ALL" | Severity>("ALL");
  const [priorityDistrict, setPriorityDistrict] = useState<string | null>(null);
  const [dateWindow, setDateWindow] = useState<DateWindow>("ALL");
  const [minimumVotes, setMinimumVotes] = useState("0");
  const [minimumComments, setMinimumComments] = useState("0");
  const [openOnly, setOpenOnly] = useState(false);

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkStatus, setBulkStatus] = useState<ApiIncidentStatus>("CONFIRMED");
  const [bulkAssigneeId, setBulkAssigneeId] = useState("");
  const [bulkLoading, setBulkLoading] = useState(false);

  const [assignTarget, setAssignTarget] = useState<Incident | null>(null);
  const [assignUserId, setAssignUserId] = useState("");
  const [assignNote, setAssignNote] = useState("");
  const [assigning, setAssigning] = useState(false);

  const [proofTarget, setProofTarget] = useState<Incident | null>(null);
  const [proofFiles, setProofFiles] = useState<File[]>([]);
  const [proofNote, setProofNote] = useState("");
  const [uploadingProof, setUploadingProof] = useState(false);

  const [busyUserId, setBusyUserId] = useState<string | null>(null);

  const loadOperationalData = useCallback(async () => {
    const session = readAuthSession();
    if (
      !session ||
      (session.role !== "ADMIN" && session.role !== "MODERATOR" && session.role !== "OFFICIAL")
    ) {
      setLoading(false);
      setError(
        "Bạn cần tài khoản Điều phối viên, Cán bộ xử lý hoặc Quản trị viên để truy cập trung tâm vận hành.",
      );
      return;
    }

    setRole(session.role);
    setLoading(true);
    setError(null);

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
      } else {
        setAdminUsers([]);
        setOutboxEntries([]);
      }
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
          return exists
            ? current.map((item) => (item.id === incident.id ? incident : item))
            : [incident, ...current];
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
                  status: payload.status
                    ? (payload.status.toLowerCase() as UiIncidentStatus)
                    : item.status,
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

  function handleTabChange(nextTab: AdminTab): void {
    if ((nextTab === "users" || nextTab === "outbox") && role !== "ADMIN") {
      setError(
        "Chỉ Quản trị viên (ADMIN) mới có quyền quản lý nhân sự, phân quyền và hàng đợi thông báo.",
      );
      return;
    }
    setError(null);
    setActiveTab(nextTab);
  }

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
      setFeedback(
        `Đã chuyển trạng thái sự cố "${incident.title}" sang ${statusLabels[updatedIncident.status]}.`,
      );
      setError(null);
      const areas = await getPriorityAreas(token).catch(() => null);
      if (areas) setBackendPriorityAreas(areas);
    } catch (updateError) {
      setError(
        updateError instanceof Error ? updateError.message : "Không thể cập nhật trạng thái sự cố.",
      );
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
      setError(
        proofError instanceof Error
          ? proofError.message
          : "Không thể hoàn tất xử lý và tải minh chứng.",
      );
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
      setFeedback(
        `Đã phân công sự cố "${updated.title}" cho ${updated.assignedToName ?? "cán bộ xử lý"}.`,
      );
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
    if (role !== "ADMIN") {
      setError("Chỉ Quản trị viên (ADMIN) mới có quyền thay đổi vai trò tài khoản.");
      return;
    }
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
    if (role !== "ADMIN") {
      setError("Chỉ Quản trị viên (ADMIN) mới có quyền khóa hoặc mở khóa tài khoản.");
      return;
    }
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
      setError(
        toggleError instanceof Error ? toggleError.message : "Không thể thay đổi trạng thái tài khoản.",
      );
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
      setError(
        exportError instanceof Error ? exportError.message : "Không thể xuất tệp CSV từ máy chủ.",
      );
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
      critical: incidents.filter((incident) => isOpenIncident(incident) && incident.severity === "CRITICAL")
        .length,
      breachedSla: incidents.filter(
        (incident) => isOpenIncident(incident) && incident.slaStatus === "BREACHED",
      ).length,
      resolved: incidents.filter((incident) => incident.status === "resolved").length,
    }),
    [incidents],
  );

  const allFilteredSelected =
    filteredIncidents.length > 0 && filteredIncidents.every((item) => selectedIds.includes(item.id));

  return (
    <AdminShell
      activeHref="/admin"
      title="Trung tâm điều phối vận hành"
      subtitle="Phân công cán bộ xử lý, đính kèm ảnh minh chứng sau khắc phục, quản lý phân quyền người dùng và giám sát nhật ký kiểm toán."
      actions={
        <div className="flex flex-wrap items-center gap-2">
          {role ? (
            <span className="rounded-full border border-primary/30 bg-primary/12 px-3 py-1.5 text-xs font-bold text-primary">
              Quyền hiện tại: {roleLabels[role]}
            </span>
          ) : null}
          <button
            type="button"
            onClick={() => void loadOperationalData()}
            className="rounded-xl border border-white/[0.1] bg-[#151e2c] px-3.5 py-2 text-xs font-bold text-white transition hover:border-primary/50"
          >
            Làm mới dữ liệu
          </button>
        </div>
      }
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
              onClick={() => void loadOperationalData()}
              className="rounded-lg border border-white/15 bg-[#151e2c] px-3 py-1.5 text-xs font-bold text-white"
            >
              Thử lại
            </button>
          </section>
        ) : null}

        {feedback ? (
          <section className="rounded-2xl border border-emerald-500/35 bg-emerald-500/12 px-4 py-3 text-sm text-emerald-100">
            {feedback}
          </section>
        ) : null}

        <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[
            ["Đang mở", queueStats.open, "text-white"],
            ["Khẩn cấp", queueStats.critical, "text-rose-300"],
            ["Quá hạn SLA", queueStats.breachedSla, "text-amber-300"],
            ["Đã xử lý", queueStats.resolved, "text-emerald-300"],
          ].map(([label, value, accent]) => (
            <article
              key={String(label)}
              className="rounded-3xl border border-white/[0.09] bg-[#0d131d] p-5"
            >
              <p className="text-xs font-bold uppercase tracking-[0.16em] text-text-secondary">{label}</p>
              <p className={`mt-2 text-3xl font-extrabold ${accent}`}>{value}</p>
            </article>
          ))}
        </section>

        <section className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-2" role="tablist" aria-label="Phân hệ vận hành">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "incidents"}
              onClick={() => handleTabChange("incidents")}
              className={
                activeTab === "incidents"
                  ? "rounded-full bg-primary px-4 py-2 text-sm font-bold text-[#06090f]"
                  : "rounded-full border border-white/[0.1] bg-[#0d131d] px-4 py-2 text-sm font-medium text-text-secondary hover:text-white"
              }
            >
              Điều phối sự cố
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "audit"}
              onClick={() => handleTabChange("audit")}
              className={
                activeTab === "audit"
                  ? "rounded-full bg-primary px-4 py-2 text-sm font-bold text-[#06090f]"
                  : "rounded-full border border-white/[0.1] bg-[#0d131d] px-4 py-2 text-sm font-medium text-text-secondary hover:text-white"
              }
            >
              Nhật ký kiểm toán
            </button>

            {role === "ADMIN" ? (
              <>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === "users"}
                  onClick={() => handleTabChange("users")}
                  className={
                    activeTab === "users"
                      ? "rounded-full bg-primary px-4 py-2 text-sm font-bold text-[#06090f]"
                      : "rounded-full border border-white/[0.1] bg-[#0d131d] px-4 py-2 text-sm font-medium text-text-secondary hover:text-white"
                  }
                >
                  Nhân sự &amp; Phân quyền
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === "outbox"}
                  onClick={() => handleTabChange("outbox")}
                  className={
                    activeTab === "outbox"
                      ? "rounded-full bg-primary px-4 py-2 text-sm font-bold text-[#06090f]"
                      : "rounded-full border border-white/[0.1] bg-[#0d131d] px-4 py-2 text-sm font-medium text-text-secondary hover:text-white"
                  }
                >
                  Hàng đợi thông báo
                </button>
              </>
            ) : (
              <span className="inline-flex items-center rounded-full border border-white/[0.08] bg-[#0d131d] px-3.5 py-2 text-xs text-text-secondary">
                Quản lý nhân sự &amp; Outbox chỉ dành cho Quản trị viên (ADMIN)
              </span>
            )}
          </div>
        </section>

        {loading ? (
          <div className="space-y-4" aria-busy="true">
            <div className="h-44 animate-pulse rounded-3xl border border-white/[0.08] bg-[#0d131d]" />
            <div className="h-80 animate-pulse rounded-3xl border border-white/[0.08] bg-[#0d131d]" />
          </div>
        ) : null}

        {!loading && activeTab === "incidents" ? (
          <section className="grid gap-5 xl:grid-cols-[minmax(0,0.85fr)_minmax(0,1.45fr)]">
            <article className="rounded-3xl border border-white/[0.09] bg-[#0d131d] p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-bold uppercase tracking-[0.18em] text-text-secondary">
                    Ưu tiên điều phối
                  </p>
                  <h2 className="mt-1.5 text-xl font-bold text-white sm:text-2xl">
                    Khu vực cần xử lý trước
                  </h2>
                </div>
                {priorityDistrict ? (
                  <button
                    type="button"
                    onClick={() => setPriorityDistrict(null)}
                    className="rounded-xl border border-white/[0.1] bg-[#151e2c] px-3 py-1.5 text-xs font-semibold text-slate-200 transition hover:border-primary/60"
                  >
                    Xóa lọc khu vực
                  </button>
                ) : null}
              </div>

              {topPriorityArea ? (
                <div className="mt-5 rounded-2xl border border-rose-500/35 bg-rose-500/12 p-4">
                  <p className="text-xs font-bold uppercase tracking-[0.18em] text-rose-300">
                    {topPriorityArea.priorityLevel}
                  </p>
                  <div className="mt-3 flex flex-wrap items-end justify-between gap-3">
                    <div>
                      <h3 className="text-xl font-bold text-white">{topPriorityArea.district}</h3>
                      <p className="mt-1.5 text-xs leading-5 text-text-secondary">{topPriorityArea.reason}</p>
                    </div>
                    <div className="text-right">
                      <p className="text-3xl font-extrabold text-rose-300">
                        {Math.round(topPriorityArea.score)}
                      </p>
                      <p className="text-[11px] uppercase tracking-[0.14em] text-text-secondary">
                        điểm ưu tiên
                      </p>
                    </div>
                  </div>
                  {topPriorityArea.topIncidentTitle ? (
                    <p className="mt-3 rounded-xl border border-white/[0.08] bg-[#151e2c] px-3 py-2 text-xs font-medium text-white">
                      Sự cố nổi bật: {topPriorityArea.topIncidentTitle}
                    </p>
                  ) : null}
                </div>
              ) : (
                <div className="mt-5 rounded-2xl border border-dashed border-white/[0.1] bg-[#151e2c]/50 p-4 text-sm text-text-secondary">
                  Chưa có khu vực nào cần ưu tiên. Các sự cố đang mở sẽ hiển thị tại đây.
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
                          ? "block w-full rounded-2xl border border-primary/60 bg-primary/15 p-4 text-left"
                          : "block w-full rounded-2xl border border-white/[0.08] bg-[#151e2c] p-4 text-left transition hover:border-primary/50"
                      }
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <p className="text-xs uppercase tracking-[0.14em] text-text-secondary">
                            #{index + 1} · {area.priorityLevel}
                          </p>
                          <h3 className="mt-1 text-base font-bold text-white">{area.district}</h3>
                        </div>
                        <span className="rounded-full bg-[#0d131d] px-3 py-1 text-xs font-bold text-primary">
                          {Math.round(area.score)}
                        </span>
                      </div>
                      <p className="mt-1.5 text-xs leading-5 text-text-secondary">{area.reason}</p>
                      <div className="mt-3 h-2 rounded-full bg-[#0d131d]">
                        <div
                          className="h-2 rounded-full bg-linear-to-r from-rose-400 via-amber-300 to-primary"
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

            <section className="min-w-0 rounded-3xl border border-white/[0.09] bg-[#0d131d] p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-xl font-bold text-white sm:text-2xl">Danh sách sự cố</h2>
                  {priorityDistrict ? (
                    <p className="mt-1 text-xs font-semibold text-primary">
                      Đang lọc khu vực: {priorityDistrict}
                    </p>
                  ) : null}
                </div>
                <p className="text-sm font-medium text-text-secondary">
                  {filteredIncidents.length} / {incidents.length} sự cố
                </p>
              </div>

              <div className="mt-5 grid gap-3 xl:grid-cols-[minmax(0,1.25fr)_170px_170px_170px]">
                <input
                  className="h-10 rounded-xl border border-white/[0.1] bg-[#151e2c] px-3 text-sm text-white outline-none focus:border-primary/60"
                  placeholder="Tìm theo tiêu đề, loại, quận/huyện, địa chỉ..."
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                />
                <select
                  className="h-10 rounded-xl border border-white/[0.1] bg-[#151e2c] px-3 text-sm text-white outline-none focus:border-primary/60"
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
                  className="h-10 rounded-xl border border-white/[0.1] bg-[#151e2c] px-3 text-sm text-white outline-none focus:border-primary/60"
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
                  className="h-10 rounded-xl border border-white/[0.1] bg-[#151e2c] px-3 text-sm text-white outline-none focus:border-primary/60"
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

              <div className="mt-3 grid gap-3 xl:grid-cols-[160px_160px_190px_1fr_auto]">
                <input
                  type="number"
                  min="0"
                  className="h-10 rounded-xl border border-white/[0.1] bg-[#151e2c] px-3 text-sm text-white outline-none focus:border-primary/60"
                  placeholder="Tối thiểu xác nhận"
                  value={minimumVotes}
                  onChange={(event) => setMinimumVotes(event.target.value)}
                />
                <input
                  type="number"
                  min="0"
                  className="h-10 rounded-xl border border-white/[0.1] bg-[#151e2c] px-3 text-sm text-white outline-none focus:border-primary/60"
                  placeholder="Tối thiểu bình luận"
                  value={minimumComments}
                  onChange={(event) => setMinimumComments(event.target.value)}
                />
                <select
                  className="h-10 rounded-xl border border-white/[0.1] bg-[#151e2c] px-3 text-sm text-white outline-none focus:border-primary/60"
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
                <label className="flex h-10 items-center gap-2 rounded-xl border border-white/[0.1] bg-[#151e2c] px-3 text-sm text-slate-200">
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
                  className="h-10 rounded-xl bg-primary px-4 text-sm font-bold text-[#06090f] transition hover:brightness-110 disabled:opacity-60"
                >
                  {exportingCsv ? "Đang xuất..." : "Xuất CSV"}
                </button>
              </div>

              {selectedIds.length > 0 ? (
                <div className="mt-4 flex flex-wrap items-center gap-3 rounded-2xl border border-primary/35 bg-primary/12 px-4 py-3 text-xs">
                  <span className="font-bold text-primary">Đã chọn {selectedIds.length} sự cố</span>
                  <select
                    className="h-8 rounded-lg border border-white/[0.1] bg-[#0d131d] px-2.5 text-xs text-white"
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
                    className="h-8 rounded-lg bg-primary px-3 font-bold text-[#06090f] disabled:opacity-60"
                  >
                    Đổi trạng thái hàng loạt
                  </button>
                  {assignableUsers.length > 0 ? (
                    <>
                      <select
                        className="h-8 rounded-lg border border-white/[0.1] bg-[#0d131d] px-2.5 text-xs text-white"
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
                        className="h-8 rounded-lg border border-primary/45 bg-[#0d131d] px-3 font-bold text-primary disabled:opacity-60"
                      >
                        Giao hàng loạt
                      </button>
                    </>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => setSelectedIds([])}
                    className="ml-auto text-text-secondary hover:text-white"
                  >
                    Bỏ chọn
                  </button>
                </div>
              ) : null}

              <div className="mt-5 overflow-x-auto">
                <table className="min-w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-white/[0.08] text-xs uppercase tracking-[0.14em] text-text-secondary">
                      <th className="px-2 py-2.5">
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
                      <th className="px-3 py-2.5">Ưu tiên</th>
                      <th className="px-3 py-2.5">Sự cố</th>
                      <th className="px-3 py-2.5">Khu vực</th>
                      <th className="px-3 py-2.5">Phụ trách</th>
                      <th className="px-3 py-2.5">Trạng thái</th>
                      <th className="px-3 py-2.5">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredIncidents.map((incident) => {
                      const checked = selectedIds.includes(incident.id);
                      return (
                        <tr key={incident.id} className="border-b border-white/[0.06] last:border-b-0">
                          <td className="px-2 py-3.5 align-top">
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
                          <td className="px-3 py-3.5 align-top">
                            <span className="rounded-full bg-[#151e2c] px-3 py-1 text-xs font-bold text-primary">
                              {Math.round(getIncidentPriorityScore(incident))}
                            </span>
                          </td>
                          <td className="px-3 py-3.5 align-top">
                            <Link
                              href={`/incidents/${incident.id}`}
                              className="font-bold text-white hover:text-primary"
                            >
                              {incident.title}
                            </Link>
                            <p className="mt-1 text-xs text-text-secondary">
                              {formatCategoryLabel(incident.category)} · {severityLabels[incident.severity]} ·{" "}
                              {incident.votes} lượt quan tâm · {incident.comments} bình luận
                            </p>
                            {incident.slaStatus ? (
                              <p className="mt-0.5 text-[11px] font-semibold text-amber-300">
                                SLA: {slaStatusLabels[incident.slaStatus] ?? incident.slaStatus}
                              </p>
                            ) : null}
                          </td>
                          <td className="px-3 py-3.5 align-top text-slate-200">{incident.district}</td>
                          <td className="px-3 py-3.5 align-top">
                            <div className="space-y-1.5">
                              <p className="text-xs text-white">
                                {incident.assignedToName ?? "Chưa phân công"}
                              </p>
                              <button
                                type="button"
                                onClick={() => {
                                  setAssignTarget(incident);
                                  setAssignUserId(incident.assignedToId ?? assignableUsers[0]?.id ?? "");
                                  setAssignNote("");
                                }}
                                className="rounded-lg border border-white/[0.1] bg-[#151e2c] px-2.5 py-1 text-xs font-semibold text-primary hover:border-primary/60"
                              >
                                Phân công
                              </button>
                            </div>
                          </td>
                          <td className="px-3 py-3.5 align-top">
                            <StatusPill tone={incident.status}>{statusLabels[incident.status]}</StatusPill>
                          </td>
                          <td className="px-3 py-3.5 align-top">
                            <div className="flex flex-col gap-1.5">
                              <select
                                className="h-8 rounded-xl border border-white/[0.1] bg-[#151e2c] px-2.5 text-xs text-white outline-none focus:border-primary/60"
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
                                className="rounded-lg border border-emerald-500/35 bg-emerald-500/12 px-2.5 py-1 text-[11px] font-bold text-emerald-300 hover:bg-emerald-500/20"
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

                {filteredIncidents.length === 0 ? (
                  <div className="mt-4 rounded-2xl border border-dashed border-white/[0.1] bg-[#151e2c]/50 p-6 text-center text-sm text-text-secondary">
                    Không có sự cố nào phù hợp bộ lọc hiện tại.
                  </div>
                ) : null}
              </div>
            </section>
          </section>
        ) : null}

        {!loading && activeTab === "users" && role === "ADMIN" ? (
          <section className="rounded-3xl border border-white/[0.09] bg-[#0d131d] p-6">
            <h2 className="text-xl font-bold text-white sm:text-2xl">
              Nhân sự &amp; Phân quyền tài khoản
            </h2>
            <p className="mt-1 text-sm text-text-secondary">
              Quản lý vai trò vận hành (Người dân / Điều phối viên / Cán bộ xử lý / Quản trị viên) và trạng thái hoạt động. Thay đổi vai trò hoặc khóa tài khoản sẽ thu hồi phiên đăng nhập hiện có ngay lập tức.
            </p>
            <div className="mt-5 overflow-x-auto">
              <table className="min-w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-white/[0.08] text-xs uppercase tracking-[0.14em] text-text-secondary">
                    <th className="px-3 py-2.5">Họ tên</th>
                    <th className="px-3 py-2.5">Email</th>
                    <th className="px-3 py-2.5">Điểm XP</th>
                    <th className="px-3 py-2.5">Vai trò</th>
                    <th className="px-3 py-2.5">Trạng thái</th>
                    <th className="px-3 py-2.5">Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  {adminUsers.map((user) => {
                    const isActive = user.active !== false;
                    return (
                      <tr key={user.id} className="border-b border-white/[0.06] last:border-b-0">
                        <td className="px-3 py-3 font-bold text-white">{user.fullName}</td>
                        <td className="px-3 py-3 text-text-secondary">{user.email}</td>
                        <td className="px-3 py-3 font-semibold text-amber-300">{user.civicXp ?? 0} XP</td>
                        <td className="px-3 py-3">
                          <select
                            className="h-9 rounded-xl border border-white/[0.1] bg-[#151e2c] px-2.5 text-xs text-white"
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
                            className={`rounded-full px-2.5 py-1 text-xs font-bold ${
                              isActive
                                ? "bg-emerald-500/15 text-emerald-300"
                                : "bg-rose-500/15 text-rose-300"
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
                            className={`rounded-xl border px-3 py-1.5 text-xs font-bold ${
                              isActive
                                ? "border-rose-500/35 text-rose-300 hover:bg-rose-500/15"
                                : "border-emerald-500/35 text-emerald-300 hover:bg-emerald-500/15"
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

        {!loading && activeTab === "audit" ? (
          <section className="rounded-3xl border border-white/[0.09] bg-[#0d131d] p-6">
            <h2 className="text-xl font-bold text-white sm:text-2xl">Nhật ký kiểm toán hệ thống</h2>
            <p className="mt-1 text-sm text-text-secondary">
              Theo dõi mọi thay đổi trạng thái, phân công, kiểm chứng và chỉnh sửa sự cố.
            </p>
            <div className="mt-5 space-y-3">
              {auditLogs.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-white/[0.1] bg-[#151e2c]/50 p-6 text-center text-sm text-text-secondary">
                  Chưa ghi nhận nhật ký hoạt động nào.
                </div>
              ) : (
                auditLogs.map((log) => (
                  <div
                    key={log.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/[0.08] bg-[#151e2c] px-4 py-3 text-sm"
                  >
                    <div>
                      <p className="font-bold text-white">{log.summary}</p>
                      <p className="mt-1 text-xs text-text-secondary">
                        Hành động: {log.action}
                        {log.actorName ? ` · Thực hiện bởi: ${log.actorName}` : ""}
                      </p>
                    </div>
                    <div className="text-right text-xs text-text-secondary">
                      <p>{new Date(log.createdAt).toLocaleString("vi-VN")}</p>
                      {log.incidentId ? (
                        <Link
                          href={`/incidents/${log.incidentId}`}
                          className="font-semibold text-primary hover:underline"
                        >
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

        {!loading && activeTab === "outbox" && role === "ADMIN" ? (
          <section className="rounded-3xl border border-white/[0.09] bg-[#0d131d] p-6">
            <h2 className="text-xl font-bold text-white sm:text-2xl">
              Hàng đợi thông báo (Email &amp; Push)
            </h2>
            <p className="mt-1 text-sm text-text-secondary">
              Nhật ký gửi thông báo ra bên ngoài hoặc chế độ mô phỏng cục bộ (mã đặt lại mật khẩu đã được ẩn).
            </p>
            <div className="mt-5 space-y-3">
              {outboxEntries.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-white/[0.1] bg-[#151e2c]/50 p-6 text-center text-sm text-text-secondary">
                  Chưa có bản ghi gửi thông báo nào.
                </div>
              ) : (
                outboxEntries.map((entry) => (
                  <div
                    key={entry.id}
                    className="rounded-2xl border border-white/[0.08] bg-[#151e2c] p-4 text-sm"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="rounded-full bg-primary/15 px-2.5 py-0.5 text-xs font-bold text-primary">
                          {entry.channel}
                        </span>
                        <span className="font-bold text-white">{entry.subject}</span>
                      </div>
                      <span className="rounded-full bg-[#0d131d] px-2.5 py-0.5 text-xs font-semibold text-amber-300">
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
                    <p className="mt-1 text-xs leading-5 text-slate-200">{entry.body}</p>
                    <p className="mt-2 text-[11px] text-text-secondary">
                      {new Date(entry.createdAt).toLocaleString("vi-VN")}
                    </p>
                  </div>
                ))
              )}
            </div>
          </section>
        ) : null}
      </div>

      {assignTarget ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="assign-modal-title"
          className="fixed inset-0 z-50 grid place-items-center bg-black/75 p-4 backdrop-blur-sm"
        >
          <div className="w-full max-w-md rounded-3xl border border-white/[0.1] bg-[#0d131d] p-6 shadow-2xl">
            <h3 id="assign-modal-title" className="text-xl font-bold text-white">
              Phân công xử lý sự cố
            </h3>
            <p className="mt-1 text-xs text-text-secondary">{assignTarget.title}</p>
            <form className="mt-4 space-y-3" onSubmit={handleAssignSubmit}>
              <div>
                <label className="text-xs font-semibold text-text-secondary">
                  Cán bộ / Điều phối viên phụ trách
                </label>
                <select
                  className="mt-1.5 h-10 w-full rounded-xl border border-white/[0.1] bg-[#151e2c] px-3 text-sm text-white"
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
                <label className="text-xs font-semibold text-text-secondary">
                  Ghi chú phân công (không bắt buộc)
                </label>
                <textarea
                  rows={2}
                  className="mt-1.5 w-full rounded-xl border border-white/[0.1] bg-[#151e2c] px-3 py-2 text-sm text-white"
                  placeholder="Hướng dẫn xử lý hiện trường..."
                  value={assignNote}
                  onChange={(event) => setAssignNote(event.target.value)}
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setAssignTarget(null)}
                  className="rounded-xl border border-white/[0.1] bg-[#151e2c] px-4 py-2 text-sm font-semibold text-text-secondary hover:text-white"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={assigning || !assignUserId}
                  className="rounded-xl bg-primary px-4 py-2 text-sm font-bold text-[#06090f] disabled:opacity-60"
                >
                  {assigning ? "Đang giao..." : "Xác nhận phân công"}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {proofTarget ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="proof-modal-title"
          className="fixed inset-0 z-50 grid place-items-center bg-black/75 p-4 backdrop-blur-sm"
        >
          <div className="w-full max-w-md rounded-3xl border border-white/[0.1] bg-[#0d131d] p-6 shadow-2xl">
            <h3 id="proof-modal-title" className="text-xl font-bold text-white">
              Hoàn tất &amp; Tải minh chứng sau khắc phục
            </h3>
            <p className="mt-1 text-xs text-text-secondary">{proofTarget.title}</p>
            <form className="mt-4 space-y-3" onSubmit={handleSubmitResolutionProof}>
              <div>
                <label className="text-xs font-semibold text-text-secondary">
                  Ảnh minh chứng sau xử lý
                </label>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  multiple
                  className="mt-1.5 w-full rounded-xl border border-white/[0.1] bg-[#151e2c] px-3 py-2 text-xs text-slate-200"
                  onChange={(event) => setProofFiles(Array.from(event.target.files ?? []))}
                />
                <p className="mt-1 text-[11px] leading-4 text-text-secondary">
                  Khuyến nghị đính kèm ảnh hiện trường sau khi khắc phục để người dân đối chiếu Trước &amp; Sau.
                </p>
              </div>
              <div>
                <label className="text-xs font-semibold text-text-secondary">
                  Ghi chú kết quả khắc phục
                </label>
                <textarea
                  rows={3}
                  className="mt-1.5 w-full rounded-xl border border-white/[0.1] bg-[#151e2c] px-3 py-2 text-sm text-white"
                  placeholder="Ví dụ: Đã vá mặt đường và thông thoáng cống thoát nước..."
                  value={proofNote}
                  onChange={(event) => setProofNote(event.target.value)}
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setProofTarget(null)}
                  className="rounded-xl border border-white/[0.1] bg-[#151e2c] px-4 py-2 text-sm font-semibold text-text-secondary hover:text-white"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={uploadingProof}
                  className="rounded-xl bg-emerald-400 px-4 py-2 text-sm font-bold text-[#051a11] disabled:opacity-60"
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

export default function AdminPage() {
  return (
    <AuthGuard
      allowedRoles={["MODERATOR", "OFFICIAL", "ADMIN"]}
      loadingLabel="Đang kiểm tra quyền điều phối vận hành..."
    >
      <AdminPageContent />
    </AuthGuard>
  );
}
