"use client";

import Link from "next/link";
import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { AuthGuard } from "@/components/auth-guard";
import { StatusPill } from "@/components/status-pill";
import { StudentShell } from "@/components/student-shell";
import {
  createIncident,
  deleteIncident,
  fetchWatchedIncidents,
  getMediaUrl,
  getMyGamification,
  getMyIncidents,
  readAuthSession,
  unwatchIncident,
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

type FilterTab = "All" | "Active" | "Resolved" | "Rejected" | "Watching";

const filterLabels: Record<FilterTab, string> = {
  All: "Tất cả",
  Active: "Đang xử lý",
  Resolved: "Đã xử lý",
  Rejected: "Từ chối",
  Watching: "Đang theo dõi",
};

function MyReportsContent() {
  const [activeTab, setActiveTab] = useState<FilterTab>("All");
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [watchedIncidents, setWatchedIncidents] = useState<Incident[]>([]);
  const [gamification, setGamification] = useState<MyGamification | null>(null);
  const [offlineQueue, setOfflineQueue] = useState<OfflineQueuedReport[]>([]);
  const [syncingId, setSyncingId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [unwatchingId, setUnwatchingId] = useState<string | null>(null);

  const [editingIncident, setEditingIncident] = useState<Incident | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [editCategory, setEditCategory] = useState("pothole");
  const [editSeverity, setEditSeverity] = useState<Severity>("MEDIUM");
  const [editDistrict, setEditDistrict] = useState("");
  const [editAddress, setEditAddress] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const loadReports = useCallback(async () => {
    const session = readAuthSession();
    if (!session?.token) {
      setLoading(false);
      setError("Vui lòng đăng nhập để xem các báo cáo của bạn.");
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const [mineResponse, watchedResponse, gamificationData] = await Promise.all([
        getMyIncidents(session.token),
        fetchWatchedIncidents(session.token).catch(() => [] as Incident[]),
        getMyGamification(session.token).catch(() => null),
      ]);
      setIncidents(mineResponse);
      setWatchedIncidents(watchedResponse);
      setGamification(gamificationData);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Không thể tải danh sách báo cáo.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    setOfflineQueue(readOfflineQueue());
    void loadReports();
  }, [loadReports]);

  const tabCounts = useMemo(() => {
    return {
      All: incidents.length,
      Active: incidents.filter((i) => i.status === "reported" || i.status === "confirmed" || i.status === "in_progress").length,
      Resolved: incidents.filter((i) => i.status === "resolved").length,
      Rejected: incidents.filter((i) => i.status === "rejected").length,
      Watching: watchedIncidents.length,
    };
  }, [incidents, watchedIncidents]);

  const filteredIncidents = useMemo(() => {
    if (activeTab === "Watching") {
      return watchedIncidents;
    }
    const statusSet: Record<Exclude<FilterTab, "All" | "Watching">, UiIncidentStatus[]> = {
      Active: ["reported", "confirmed", "in_progress"],
      Resolved: ["resolved"],
      Rejected: ["rejected"],
    };

    if (activeTab === "All") {
      return incidents;
    }

    return incidents.filter((incident) => statusSet[activeTab].includes(incident.status));
  }, [activeTab, incidents, watchedIncidents]);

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
      setWatchedIncidents((current) => current.map((item) => (item.id === updated.id ? updated : item)));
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
      setWatchedIncidents((current) => current.filter((item) => item.id !== incident.id));
      setFeedback("Đã xóa báo cáo sự cố.");
      setError(null);
    } catch (delError) {
      setError(delError instanceof Error ? delError.message : "Không thể xóa báo cáo.");
    } finally {
      setDeletingId(null);
    }
  }

  async function handleUnwatch(incident: Incident): Promise<void> {
    const token = readAuthSession()?.token;
    if (!token) return;
    try {
      setUnwatchingId(incident.id);
      await unwatchIncident(incident.id, token);
      setWatchedIncidents((current) => current.filter((item) => item.id !== incident.id));
      setFeedback(`Đã hủy theo dõi sự cố "${incident.title}".`);
      setError(null);
    } catch (unwatchError) {
      setError(unwatchError instanceof Error ? unwatchError.message : "Không thể hủy theo dõi sự cố.");
    } finally {
      setUnwatchingId(null);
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
      title="Báo cáo & Theo dõi của tôi"
      subtitle="Quản lý báo cáo bạn đã gửi, theo dõi những sự cố quan tâm, đồng bộ hàng đợi ngoại tuyến và tích lũy điểm công dân."
      actions={
        <div className="flex flex-wrap gap-2">
          <Link
            href="/report"
            className="rounded-xl bg-primary px-4 py-2 text-sm font-bold text-[#06090f] transition hover:brightness-110"
          >
            + Tạo báo cáo mới
          </Link>
          <button
            type="button"
            onClick={() => void loadReports()}
            className="rounded-xl border border-white/[0.1] bg-[#151e2c] px-4 py-2 text-sm font-semibold text-slate-200 transition hover:border-primary/50 hover:text-white"
          >
            Làm mới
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
              onClick={() => void loadReports()}
              className="rounded-lg border border-white/15 bg-[#151e2c] px-3 py-1.5 text-xs font-bold text-white hover:border-primary/50"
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

        {gamification ? (
          <section className="rounded-3xl border border-white/[0.09] bg-[#0d131d] p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.18em] text-primary">
                  Tác động công dân
                </p>
                <div className="mt-2 flex flex-wrap items-baseline gap-3">
                  <span className="text-3xl font-extrabold text-white">{gamification.civicXp} XP</span>
                  <span className="rounded-full border border-amber-400/30 bg-amber-400/15 px-3 py-1 text-xs font-bold text-amber-300">
                    Hạng #{gamification.rank} ·{" "}
                    {gamification.badges.find((b) => b.earned)?.name ?? "Công dân tích cực"}
                  </span>
                </div>
                <p className="mt-1.5 text-xs text-text-secondary">
                  {gamification.reportsCount} báo cáo · {gamification.votesCount} xác nhận ·{" "}
                  {gamification.verificationsCount} nghiệm thu
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {gamification.badges
                  .filter((b) => b.earned)
                  .slice(0, 3)
                  .map((badge) => (
                    <span
                      key={badge.code}
                      className="rounded-full border border-amber-400/35 bg-amber-400/12 px-3 py-1 text-xs font-semibold text-amber-200"
                      title={badge.description}
                    >
                      🏅 {badge.name}
                    </span>
                  ))}
                <Link
                  href="/profile"
                  className="rounded-full border border-white/[0.12] bg-[#151e2c] px-3.5 py-1.5 text-xs font-semibold text-white transition hover:border-primary/60"
                >
                  Hồ sơ &amp; Khu vực theo dõi
                </Link>
              </div>
            </div>
          </section>
        ) : null}

        {offlineQueue.length > 0 ? (
          <section className="rounded-3xl border border-amber-400/30 bg-[#0d131d] p-5">
            <h2 className="text-lg font-bold text-amber-300">
              Hàng đợi ngoại tuyến ({offlineQueue.length})
            </h2>
            <p className="mt-1 text-xs text-text-secondary">
              Các báo cáo được lưu tạm trên trình duyệt khi mất mạng. Bấm gửi đồng bộ khi kết nối ổn định.
            </p>
            <div className="mt-4 space-y-3">
              {offlineQueue.map((item) => (
                <div
                  key={item.localId}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/[0.08] bg-[#151e2c] p-4"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-white">{item.title}</p>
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
                      className="rounded-xl bg-primary px-3.5 py-1.5 text-xs font-bold text-[#06090f] disabled:opacity-60"
                    >
                      {syncingId === item.localId ? "Đang gửi..." : "Gửi đồng bộ"}
                    </button>
                    <button
                      type="button"
                      onClick={() => setOfflineQueue(removeOfflineReport(item.localId))}
                      className="rounded-xl border border-white/[0.1] bg-[#0d131d] px-3 py-1.5 text-xs font-semibold text-text-secondary hover:text-rose-300"
                    >
                      Xóa
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        ) : null}

        <section className="rounded-3xl border border-white/[0.09] bg-[#0d131d] p-5 sm:p-6">
          <div className="flex flex-wrap gap-2" role="tablist" aria-label="Bộ lọc báo cáo">
            {(["All", "Active", "Resolved", "Rejected", "Watching"] as const).map((tab) => {
              const active = activeTab === tab;
              return (
                <button
                  key={tab}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setActiveTab(tab)}
                  className={
                    active
                      ? "inline-flex items-center gap-2 rounded-full border border-primary/50 bg-primary/15 px-4 py-2 text-sm font-bold text-primary"
                      : "inline-flex items-center gap-2 rounded-full border border-white/[0.08] bg-[#151e2c] px-4 py-2 text-sm font-medium text-text-secondary transition hover:border-primary/45 hover:text-white"
                  }
                >
                  <span>{filterLabels[tab]}</span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                      active ? "bg-primary/25 text-primary" : "bg-[#0d131d] text-slate-300"
                    }`}
                  >
                    {tabCounts[tab]}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="mt-5 space-y-3">
            {loading ? (
              <div className="space-y-3" aria-busy="true" aria-label="Đang tải danh sách báo cáo">
                {[0, 1, 2].map((index) => (
                  <div
                    key={index}
                    className="h-24 w-full animate-pulse rounded-2xl border border-white/[0.07] bg-[#151e2c]"
                  />
                ))}
              </div>
            ) : null}

            {!loading && filteredIncidents.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-white/[0.12] bg-[#151e2c]/60 p-6 text-center">
                <p className="text-base font-bold text-white">
                  {activeTab === "Watching"
                    ? "Bạn chưa theo dõi sự cố nào."
                    : "Không có báo cáo nào phù hợp bộ lọc này."}
                </p>
                <p className="mx-auto mt-2 max-w-lg text-sm leading-6 text-text-secondary">
                  {activeTab === "Watching"
                    ? "Khi xem bản đồ hoặc trang chi tiết sự cố, hãy bấm \"Theo dõi sự cố\" để nhận thông báo mỗi khi trạng thái xử lý thay đổi."
                    : "Hãy gửi báo cáo sự cố mới để theo dõi tiến độ xử lý trên bản đồ thành phố."}
                </p>
                <div className="mt-4 flex flex-wrap justify-center gap-3">
                  {activeTab === "Watching" ? (
                    <Link
                      href="/"
                      className="rounded-xl bg-primary px-4 py-2 text-sm font-bold text-[#06090f]"
                    >
                      Khám phá bản đồ sự cố
                    </Link>
                  ) : (
                    <Link
                      href="/report"
                      className="rounded-xl bg-primary px-4 py-2 text-sm font-bold text-[#06090f]"
                    >
                      Gửi báo cáo mới
                    </Link>
                  )}
                </div>
              </div>
            ) : null}

            {!loading &&
              filteredIncidents.map((incident) => (
                <article
                  key={incident.id}
                  className="rounded-2xl border border-white/[0.08] bg-[#151e2c] p-4 transition hover:border-white/[0.16]"
                >
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div className="flex min-w-0 flex-1 items-start gap-3.5">
                      {incident.images[0] ? (
                        <div
                          className="h-20 w-24 shrink-0 rounded-xl border border-white/[0.1] bg-cover bg-center"
                          style={{
                            backgroundImage: `url(${getMediaUrl(incident.images[0].imageUrl)})`,
                          }}
                        />
                      ) : (
                        <div className="flex h-20 w-24 shrink-0 items-center justify-center rounded-xl border border-white/[0.08] bg-[#0d131d] text-xs font-semibold text-text-secondary">
                          Không ảnh
                        </div>
                      )}
                      <div className="min-w-0">
                        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-text-secondary">
                          {formatCategoryLabel(incident.category)} · {incident.district}
                        </p>
                        <h3 className="mt-1 truncate text-base font-bold text-white">{incident.title}</h3>
                        <p className="mt-1 text-xs leading-5 text-text-secondary">
                          {incident.votes} lượt xác nhận · {incident.comments} bình luận ·{" "}
                          {new Date(incident.createdAt).toLocaleString("vi-VN")}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <StatusPill tone={incident.status}>{statusLabels[incident.status]}</StatusPill>

                      {activeTab === "Watching" ? (
                        <button
                          type="button"
                          disabled={unwatchingId === incident.id}
                          onClick={() => void handleUnwatch(incident)}
                          className="rounded-xl border border-amber-400/35 bg-amber-400/12 px-3 py-2 text-xs font-bold text-amber-200 transition hover:bg-amber-400/20 disabled:opacity-60"
                        >
                          {unwatchingId === incident.id ? "Đang hủy..." : "Bỏ theo dõi"}
                        </button>
                      ) : incident.status === "reported" ? (
                        <>
                          <button
                            type="button"
                            onClick={() => openEditModal(incident)}
                            className="rounded-xl border border-primary/40 bg-primary/12 px-3 py-2 text-xs font-bold text-primary hover:bg-primary/20"
                          >
                            Sửa
                          </button>
                          <button
                            type="button"
                            disabled={deletingId === incident.id}
                            onClick={() => void handleDelete(incident)}
                            className="rounded-xl border border-rose-500/35 bg-rose-500/12 px-3 py-2 text-xs font-bold text-rose-300 hover:bg-rose-500/20 disabled:opacity-60"
                          >
                            {deletingId === incident.id ? "Đang xóa..." : "Xóa"}
                          </button>
                        </>
                      ) : null}

                      <Link
                        href={`/?incident=${incident.id}&route=1`}
                        className="rounded-xl border border-white/[0.1] bg-[#0d131d] px-3 py-2 text-xs font-semibold text-slate-200 transition hover:border-primary/50 hover:text-white"
                      >
                        Chỉ đường
                      </Link>
                      <Link
                        href={`/incidents/${incident.id}`}
                        className="rounded-xl border border-white/[0.12] bg-[#0d131d] px-3 py-2 text-xs font-semibold text-white transition hover:border-primary/60"
                      >
                        Xem chi tiết
                      </Link>
                    </div>
                  </div>
                </article>
              ))}
          </div>
        </section>
      </div>

      {editingIncident ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-report-title"
          className="fixed inset-0 z-50 grid place-items-center bg-black/75 p-4 backdrop-blur-sm"
        >
          <div className="w-full max-w-lg rounded-3xl border border-white/[0.1] bg-[#0d131d] p-6 shadow-2xl">
            <h3 id="edit-report-title" className="text-xl font-bold text-white">
              Chỉnh sửa báo cáo
            </h3>
            <form className="mt-4 space-y-3" onSubmit={handleSaveEdit}>
              <div>
                <label className="text-xs font-semibold text-text-secondary">Tiêu đề</label>
                <input
                  className="mt-1.5 h-10 w-full rounded-xl border border-white/[0.1] bg-[#151e2c] px-3 text-sm text-white outline-none focus:border-primary/60"
                  value={editTitle}
                  onChange={(event) => setEditTitle(event.target.value)}
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-text-secondary">Mô tả chi tiết</label>
                <textarea
                  rows={3}
                  className="mt-1.5 w-full rounded-xl border border-white/[0.1] bg-[#151e2c] px-3 py-2 text-sm text-white outline-none focus:border-primary/60"
                  value={editDescription}
                  onChange={(event) => setEditDescription(event.target.value)}
                />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="text-xs font-semibold text-text-secondary">Loại sự cố</label>
                  <select
                    className="mt-1.5 h-10 w-full rounded-xl border border-white/[0.1] bg-[#151e2c] px-3 text-sm text-white outline-none focus:border-primary/60"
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
                  <label className="text-xs font-semibold text-text-secondary">Mức độ</label>
                  <select
                    className="mt-1.5 h-10 w-full rounded-xl border border-white/[0.1] bg-[#151e2c] px-3 text-sm text-white outline-none focus:border-primary/60"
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
                  <label className="text-xs font-semibold text-text-secondary">Khu vực</label>
                  <input
                    className="mt-1.5 h-10 w-full rounded-xl border border-white/[0.1] bg-[#151e2c] px-3 text-sm text-white outline-none focus:border-primary/60"
                    value={editDistrict}
                    onChange={(event) => setEditDistrict(event.target.value)}
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-text-secondary">Địa chỉ</label>
                  <input
                    className="mt-1.5 h-10 w-full rounded-xl border border-white/[0.1] bg-[#151e2c] px-3 text-sm text-white outline-none focus:border-primary/60"
                    value={editAddress}
                    onChange={(event) => setEditAddress(event.target.value)}
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingIncident(null)}
                  className="rounded-xl border border-white/[0.1] bg-[#151e2c] px-4 py-2 text-sm font-semibold text-text-secondary hover:text-white"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="rounded-xl bg-primary px-4 py-2 text-sm font-bold text-[#06090f] disabled:opacity-60"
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

export default function MyReportsPage() {
  return (
    <AuthGuard loadingLabel="Đang tải danh sách báo cáo và theo dõi của bạn...">
      <MyReportsContent />
    </AuthGuard>
  );
}
