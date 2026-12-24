"use client";

import Link from "next/link";
import { FormEvent, useEffect, useMemo, useState } from "react";
import { StatusPill } from "@/components/status-pill";
import { StudentShell } from "@/components/student-shell";
import {
  createIncident,
  deleteIncident,
  getMediaUrl,
  getMyGamification,
  getMyIncidents,
  readAuthSession,
  updateIncident,
  type Incident,
  type MyGamification,
  type Severity,
  type UiIncidentStatus,
} from "@/lib/api";
import { dataUrlToFile } from "@/lib/image-compress";
import {
  readOfflineQueue,
  removeOfflineReport,
  type OfflineQueuedReport,
} from "@/lib/offline-reports";
import { categoryLabels, formatCategoryLabel, severityLabels, statusLabels } from "@/lib/site-data";

type FilterTab = "All" | "Active" | "Resolved" | "Rejected";

const filterLabels: Record<FilterTab, string> = {
  All: "Tất cả",
  Active: "Đang xử lý",
  Resolved: "Đã xử lý",
  Rejected: "Từ chối",
};

export default function MyReportsPage() {
  const [activeTab, setActiveTab] = useState<FilterTab>("All");
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [gamification, setGamification] = useState<MyGamification | null>(null);
  const [offlineQueue, setOfflineQueue] = useState<OfflineQueuedReport[]>([]);
  const [syncingId, setSyncingId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [editingIncident, setEditingIncident] = useState<Incident | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [editCategory, setEditCategory] = useState("pothole");
  const [editSeverity, setEditSeverity] = useState<Severity>("MEDIUM");
  const [editDistrict, setEditDistrict] = useState("");
  const [editAddress, setEditAddress] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  useEffect(() => {
    setOfflineQueue(readOfflineQueue());
    let active = true;

    async function loadReports(): Promise<void> {
      const session = readAuthSession();
      if (!session?.token) {
        if (!active) return;
        setLoading(false);
        setError("Vui lòng đăng nhập để xem các báo cáo bạn đã gửi.");
        return;
      }

      try {
        const [response, gamificationData] = await Promise.all([
          getMyIncidents(session.token),
          getMyGamification(session.token).catch(() => null),
        ]);
        if (!active) return;
        setIncidents(response);
        setGamification(gamificationData);
        setError(null);
      } catch (loadError) {
        if (!active) return;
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

  function openEditModal(incident: Incident): void {
    setEditingIncident(incident);
    setEditTitle(incident.title);
    setEditDescription(incident.description);
    setEditCategory(incident.category);
    setEditSeverity(incident.severity);
    setEditDistrict(incident.district);
    setEditAddress(incident.address);
  }

  async function handleSaveEdit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const token = readAuthSession()?.token;
    if (!editingIncident || !token) return;

    try {
      setSavingEdit(true);
      const updated = await updateIncident(
        editingIncident.id,
        {
          title: editTitle.trim(),
          description: editDescription.trim(),
          category: editCategory,
          severity: editSeverity,
          district: editDistrict.trim(),
          address: editAddress.trim(),
          latitude: editingIncident.latitude,
          longitude: editingIncident.longitude,
        },
        token,
      );
      setIncidents((current) => current.map((item) => (item.id === updated.id ? updated : item)));
      setEditingIncident(null);
      setFeedback("Đã cập nhật thông tin báo cáo.");
      setError(null);
    } catch (editError) {
      setError(editError instanceof Error ? editError.message : "Không thể cập nhật báo cáo.");
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleDelete(incident: Incident): Promise<void> {
    const token = readAuthSession()?.token;
    if (!token) return;
    if (!window.confirm(`Bạn có chắc muốn xóa báo cáo "${incident.title}"?`)) {
      return;
    }
    try {
      setDeletingId(incident.id);
      await deleteIncident(incident.id, token);
      setIncidents((current) => current.filter((item) => item.id !== incident.id));
      setFeedback("Đã xóa báo cáo sự cố.");
      setError(null);
    } catch (delError) {
      setError(delError instanceof Error ? delError.message : "Không thể xóa báo cáo.");
    } finally {
      setDeletingId(null);
    }
  }

  async function handleRetryQueuedReport(item: OfflineQueuedReport): Promise<void> {
    const token = readAuthSession()?.token;
    if (!token) {
      setError("Vui lòng đăng nhập để đồng bộ báo cáo ngoại tuyến.");
      return;
    }
    try {
      setSyncingId(item.localId);
      const files: File[] = [];
      if (item.imageDataUrl) {
        files.push(await dataUrlToFile(item.imageDataUrl, item.imageName || "offline-report.jpg"));
      }
      const created = await createIncident(
        {
          title: item.title,
          description: item.description,
          category: item.category,
          severity: item.severity,
          district: item.district,
          address: item.address,
          latitude: item.latitude,
          longitude: item.longitude,
          images: files,
          aiCategory: item.aiCategory,
          aiSeverity: item.aiSeverity,
          aiConfidence: item.aiConfidence,
          aiDetectionsJson: item.aiDetectionsJson,
          imageWidth: item.imageWidth,
          imageHeight: item.imageHeight,
        },
        token,
      );
      setOfflineQueue(removeOfflineReport(item.localId));
      setIncidents((current) => [created, ...current]);
      setFeedback(`Đã gửi đồng bộ báo cáo "${created.title}".`);
      setError(null);
    } catch (syncError) {
      setError(syncError instanceof Error ? syncError.message : "Chưa thể đồng bộ báo cáo này.");
    } finally {
      setSyncingId(null);
    }
  }

  return (
    <StudentShell
      activeHref="/my-reports"
      title="Báo cáo của tôi"
      subtitle="Theo dõi các báo cáo đã gửi, chỉnh sửa khi mới báo cáo, đồng bộ hàng đợi ngoại tuyến và xem điểm đóng góp công dân."
    >
      {error ? (
        <section className="rounded-2xl border border-[rgba(255,113,98,0.35)] bg-[rgba(255,113,98,0.12)] px-4 py-3 text-sm text-foreground">
          {error}{" "}
          <Link href="/login" className="font-semibold text-primary">
            Đăng nhập
          </Link>
        </section>
      ) : null}

      {feedback ? (
        <section className="rounded-2xl border border-[rgba(16,185,129,0.35)] bg-[rgba(16,185,129,0.12)] px-4 py-3 text-sm text-foreground">
          {feedback}
        </section>
      ) : null}

      {gamification ? (
        <section className="panel rounded-3xl p-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.18em] text-primary">Tác động công dân</p>
              <div className="mt-2 flex flex-wrap items-baseline gap-3">
                <span className="headline text-3xl font-extrabold text-foreground">
                  {gamification.civicXp} XP
                </span>
                <span className="rounded-full bg-secondary/18 px-3 py-1 text-xs font-bold text-secondary">
                  Hạng #{gamification.rank} ·{" "}
                  {gamification.badges.find((b) => b.earned)?.name ?? "Công dân tích cực"}
                </span>
              </div>
              <p className="mt-1 text-xs text-text-secondary">
                {gamification.reportsCount} báo cáo · {gamification.votesCount} xác nhận ·{" "}
                {gamification.verificationsCount} nghiệm thu
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {gamification.badges
                .filter((b) => b.earned)
                .map((badge) => (
                  <span
                    key={badge.code}
                    className="rounded-full border border-secondary/40 bg-[rgba(254,203,0,0.12)] px-3 py-1 text-xs font-semibold text-secondary"
                    title={badge.description}
                  >
                    🏅 {badge.name}
                  </span>
                ))}
              <Link
                href="/profile"
                className="rounded-full border border-outline-variant/40 px-3 py-1 text-xs font-semibold text-foreground hover:border-primary/60"
              >
                Xem tất cả huy hiệu
              </Link>
            </div>
          </div>
        </section>
      ) : null}

      {offlineQueue.length > 0 ? (
        <section className="panel rounded-3xl p-5">
          <h2 className="headline text-lg font-bold text-secondary">
            Hàng đợi ngoại tuyến ({offlineQueue.length})
          </h2>
          <p className="mt-1 text-xs text-text-secondary">
            Các báo cáo được lưu tạm trên trình duyệt khi mất mạng. Bấm gửi lại khi kết nối ổn định.
          </p>
          <div className="mt-4 space-y-3">
            {offlineQueue.map((item) => (
              <div
                key={item.localId}
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-secondary/35 bg-surface-high p-4"
              >
                <div>
                  <p className="font-semibold text-foreground">{item.title}</p>
                  <p className="mt-1 text-xs text-text-secondary">
                    {formatCategoryLabel(item.category)} · {item.district} · Lưu lúc{" "}
                    {new Date(item.queuedAt).toLocaleString("vi-VN")}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={syncingId === item.localId}
                    onClick={() => void handleRetryQueuedReport(item)}
                    className="rounded-xl bg-primary px-3 py-1.5 text-xs font-semibold text-[#04152d] disabled:opacity-60"
                  >
                    {syncingId === item.localId ? "Đang gửi..." : "Gửi đồng bộ"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setOfflineQueue(removeOfflineReport(item.localId))}
                    className="rounded-xl border border-outline-variant/40 px-3 py-1.5 text-xs text-text-secondary hover:text-tertiary"
                  >
                    Xóa
                  </button>
                </div>
              </div>
            ))}
          </div>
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
                      {formatCategoryLabel(incident.category)} - {incident.district}
                    </p>
                    <h3 className="mt-1 font-semibold">{incident.title}</h3>
                    <p className="mt-1 text-sm text-text-secondary">
                      {incident.votes} lượt quan tâm - {incident.comments} bình luận -{" "}
                      {new Date(incident.createdAt).toLocaleString("vi-VN")}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <StatusPill tone={incident.status}>{statusLabels[incident.status]}</StatusPill>
                  {incident.status === "reported" ? (
                    <>
                      <button
                        type="button"
                        onClick={() => openEditModal(incident)}
                        className="rounded-lg border border-primary/40 bg-primary/10 px-3 py-2 text-xs font-semibold text-primary hover:bg-primary/20"
                      >
                        Sửa
                      </button>
                      <button
                        type="button"
                        disabled={deletingId === incident.id}
                        onClick={() => void handleDelete(incident)}
                        className="rounded-lg border border-tertiary/40 bg-[rgba(255,113,98,0.12)] px-3 py-2 text-xs font-semibold text-tertiary hover:bg-[rgba(255,113,98,0.22)] disabled:opacity-60"
                      >
                        {deletingId === incident.id ? "Đang xóa..." : "Xóa"}
                      </button>
                    </>
                  ) : null}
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

      {editingIncident ? (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="panel w-full max-w-lg rounded-3xl p-6">
            <h3 className="headline text-xl font-bold">Chỉnh sửa báo cáo</h3>
            <form className="mt-4 space-y-3" onSubmit={handleSaveEdit}>
              <div>
                <label className="text-xs text-text-secondary">Tiêu đề</label>
                <input
                  className="mt-1 w-full rounded-xl border border-outline-variant/40 bg-surface-high px-3 py-2 text-sm"
                  value={editTitle}
                  onChange={(event) => setEditTitle(event.target.value)}
                />
              </div>
              <div>
                <label className="text-xs text-text-secondary">Mô tả chi tiết</label>
                <textarea
                  rows={3}
                  className="mt-1 w-full rounded-xl border border-outline-variant/40 bg-surface-high px-3 py-2 text-sm"
                  value={editDescription}
                  onChange={(event) => setEditDescription(event.target.value)}
                />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="text-xs text-text-secondary">Loại sự cố</label>
                  <select
                    className="mt-1 w-full rounded-xl border border-outline-variant/40 bg-surface-high px-3 py-2 text-sm"
                    value={editCategory}
                    onChange={(event) => setEditCategory(event.target.value)}
                  >
                    {Object.entries(categoryLabels).map(([key, label]) => (
                      <option key={key} value={key}>
                        {label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-xs text-text-secondary">Mức độ</label>
                  <select
                    className="mt-1 w-full rounded-xl border border-outline-variant/40 bg-surface-high px-3 py-2 text-sm"
                    value={editSeverity}
                    onChange={(event) => setEditSeverity(event.target.value as Severity)}
                  >
                    {(Object.keys(severityLabels) as Severity[]).map((level) => (
                      <option key={level} value={level}>
                        {severityLabels[level]}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="text-xs text-text-secondary">Khu vực</label>
                  <input
                    className="mt-1 w-full rounded-xl border border-outline-variant/40 bg-surface-high px-3 py-2 text-sm"
                    value={editDistrict}
                    onChange={(event) => setEditDistrict(event.target.value)}
                  />
                </div>
                <div>
                  <label className="text-xs text-text-secondary">Địa chỉ</label>
                  <input
                    className="mt-1 w-full rounded-xl border border-outline-variant/40 bg-surface-high px-3 py-2 text-sm"
                    value={editAddress}
                    onChange={(event) => setEditAddress(event.target.value)}
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingIncident(null)}
                  className="rounded-xl border border-outline-variant/40 px-4 py-2 text-sm text-text-secondary"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-[#04152d] disabled:opacity-60"
                >
                  {savingEdit ? "Đang lưu..." : "Lưu thay đổi"}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </StudentShell>
  );
}
