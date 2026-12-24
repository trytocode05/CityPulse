"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChangeEvent, FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AiBoundingBoxImage } from "@/components/ai-bounding-box-image";
import { StatusPill } from "@/components/status-pill";
import { StudentShell } from "@/components/student-shell";
import {
  AUTH_CHANGED_EVENT,
  AUTH_EXPIRED_EVENT,
  createIncidentComment,
  deleteIncident,
  fetchIncidentWatchStatus,
  getApiBaseUrl,
  getIncident,
  getIncidentComments,
  getIncidentHistory,
  getMediaUrl,
  readAuthSession,
  setCommentReaction,
  subscribeIncidentStream,
  unwatchIncident,
  updateIncident,
  verifyResolution,
  voteForIncident,
  watchIncident,
  type ApiIncidentStatus,
  type AuthSession,
  type Comment,
  type CommentReactionType,
  type Incident,
  type Severity,
  type StatusHistoryEntry,
  type UiIncidentStatus,
} from "@/lib/api";
import { buildAppleMapsDirectionsUrl, buildGoogleMapsDirectionsUrl, formatDistanceMeters } from "@/lib/navigation";
import {
  categoryLabels,
  formatCategoryLabel,
  severityLabels,
  slaStatusLabels,
  statusLabels,
} from "@/lib/site-data";

type IncidentDetailClientProps = {
  incidentId: string;
};

type CommentNode = Comment & {
  replies: CommentNode[];
};

type RawNearbyIncident = Omit<Incident, "status" | "images"> & {
  status: ApiIncidentStatus;
  images?: Incident["images"];
};

const commentReactionOptions: Array<{
  type: CommentReactionType;
  icon: string;
  label: string;
}> = [
  { type: "LIKE", icon: "👍", label: "Thích" },
  { type: "LOVE", icon: "❤️", label: "Yêu thích" },
  { type: "CARE", icon: "🤝", label: "Đồng cảm" },
  { type: "HAHA", icon: "😄", label: "Haha" },
  { type: "WOW", icon: "😮", label: "Ngạc nhiên" },
  { type: "SAD", icon: "😢", label: "Buồn" },
  { type: "ANGRY", icon: "😡", label: "Bức xúc" },
];

const quickCommentIcons = ["📸", "🚧", "⚠️", "👏", "🙏", "💡", "🔥", "❤️"];

function getInitials(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2);

  if (parts.length === 0) {
    return "CP";
  }

  return parts.map((part) => part[0]?.toUpperCase() ?? "").join("");
}

function formatCount(count: number, noun: string): string {
  return `${count} ${noun}`;
}

function formatSlaCountdown(slaDueAt?: string | null, status?: UiIncidentStatus): string | null {
  if (!slaDueAt || status === "resolved" || status === "rejected") {
    return null;
  }
  const diffMs = new Date(slaDueAt).getTime() - Date.now();
  if (Number.isNaN(diffMs)) {
    return null;
  }
  const absHours = Math.floor(Math.abs(diffMs) / 3_600_000);
  const absMinutes = Math.floor((Math.abs(diffMs) % 3_600_000) / 60_000);
  if (diffMs < 0) {
    return `Đã quá hạn ${absHours} giờ ${absMinutes} phút`;
  }
  return `Còn ${absHours} giờ ${absMinutes} phút`;
}

function computeDistanceMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const earthRadiusMeters = 6_371_000;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
  return earthRadiusMeters * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

async function fetchNearbyIncidents(
  latitude: number,
  longitude: number,
  radiusMeters = 3000,
): Promise<Incident[]> {
  const params = new URLSearchParams({
    latitude: String(latitude),
    longitude: String(longitude),
    radiusMeters: String(radiusMeters),
  });
  const response = await fetch(`${getApiBaseUrl()}/api/incidents/nearby?${params.toString()}`, {
    cache: "no-store",
  });
  if (!response.ok) {
    throw new Error("Không thể tải danh sách sự cố lân cận.");
  }
  const rawList = (await response.json()) as RawNearbyIncident[];
  return rawList.map((item) => ({
    ...item,
    status: item.status.toLowerCase() as UiIncidentStatus,
    images: item.images ?? [],
  }));
}

function buildCommentTree(comments: Comment[]): CommentNode[] {
  const nodes = new Map<string, CommentNode>();

  comments.forEach((comment) => {
    nodes.set(comment.id, {
      ...comment,
      replies: [],
    });
  });

  const roots: CommentNode[] = [];
  comments.forEach((comment) => {
    const node = nodes.get(comment.id);
    if (!node) {
      return;
    }

    if (comment.parentCommentId) {
      const parent = nodes.get(comment.parentCommentId);
      if (parent) {
        parent.replies.push(node);
        return;
      }
    }

    roots.push(node);
  });

  return roots;
}

export function IncidentDetailClient({ incidentId }: IncidentDetailClientProps) {
  const router = useRouter();
  const [session, setSession] = useState<AuthSession | null>(null);
  const [incident, setIncident] = useState<Incident | null>(null);
  const [comments, setComments] = useState<Comment[]>([]);
  const [history, setHistory] = useState<StatusHistoryEntry[]>([]);
  const [nearbyIncidents, setNearbyIncidents] = useState<Incident[]>([]);
  const [nearbyLoading, setNearbyLoading] = useState(false);
  const [nearbyError, setNearbyError] = useState<string | null>(null);

  const [watching, setWatching] = useState(false);
  const [watcherCount, setWatcherCount] = useState(0);
  const [watchBusy, setWatchBusy] = useState(false);
  const [userOrigin, setUserOrigin] = useState<{ lat: number; lng: number } | null>(null);

  const [commentBody, setCommentBody] = useState("");
  const [commentIcon, setCommentIcon] = useState<string | null>(null);
  const [commentImages, setCommentImages] = useState<File[]>([]);
  const [replyTarget, setReplyTarget] = useState<Comment | null>(null);
  const [loading, setLoading] = useState(true);
  const [submittingComment, setSubmittingComment] = useState(false);
  const [voting, setVoting] = useState(false);
  const [reactingCommentId, setReactingCommentId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [copiedSummary, setCopiedSummary] = useState(false);
  const [verifyNote, setVerifyNote] = useState("");
  const [verifying, setVerifying] = useState(false);

  const [editOpen, setEditOpen] = useState(false);
  const [editTitle, setEditTitle] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [editCategory, setEditCategory] = useState("pothole");
  const [editSeverity, setEditSeverity] = useState<Severity>("MEDIUM");
  const [editDistrict, setEditDistrict] = useState("");
  const [editAddress, setEditAddress] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const commentTree = useMemo(() => buildCommentTree(comments), [comments]);
  const loginNextHref = `/login?next=${encodeURIComponent(`/incidents/${incidentId}`)}`;

  useEffect(() => {
    const syncSession = () => setSession(readAuthSession());
    syncSession();
    window.addEventListener("storage", syncSession);
    window.addEventListener(AUTH_CHANGED_EVENT, syncSession);
    window.addEventListener(AUTH_EXPIRED_EVENT, syncSession);
    return () => {
      window.removeEventListener("storage", syncSession);
      window.removeEventListener(AUTH_CHANGED_EVENT, syncSession);
      window.removeEventListener(AUTH_EXPIRED_EVENT, syncSession);
    };
  }, []);

  useEffect(() => {
    if (typeof navigator === "undefined" || !("permissions" in navigator) || !navigator.geolocation) {
      return;
    }
    let active = true;
    void navigator.permissions
      .query({ name: "geolocation" })
      .then((status) => {
        if (!active || status.state !== "granted") {
          return;
        }
        navigator.geolocation.getCurrentPosition(
          (pos) => {
            if (!active) return;
            setUserOrigin({
              lat: Number(pos.coords.latitude.toFixed(6)),
              lng: Number(pos.coords.longitude.toFixed(6)),
            });
          },
          () => {},
          { enableHighAccuracy: true, timeout: 8000, maximumAge: 300_000 },
        );
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const loadNearby = useCallback(
    async (lat: number, lon: number) => {
      setNearbyLoading(true);
      setNearbyError(null);
      try {
        const list = await fetchNearbyIncidents(lat, lon, 3000);
        setNearbyIncidents(list.filter((item) => item.id !== incidentId).slice(0, 6));
      } catch (err) {
        setNearbyError(
          err instanceof Error ? err.message : "Không thể tải danh sách sự cố lân cận.",
        );
      } finally {
        setNearbyLoading(false);
      }
    },
    [incidentId],
  );

  const syncIncidentDetail = useCallback(async () => {
    setLoading(true);
    setError(null);
    const currentSession = readAuthSession();
    try {
      const [incidentResponse, commentResponse, historyResponse] = await Promise.all([
        getIncident(incidentId),
        getIncidentComments(incidentId, currentSession?.token),
        getIncidentHistory(incidentId),
      ]);
      setIncident(incidentResponse);
      setComments(commentResponse);
      setHistory(historyResponse);

      void loadNearby(incidentResponse.latitude, incidentResponse.longitude);

      if (currentSession?.token) {
        fetchIncidentWatchStatus(incidentId, currentSession.token)
          .then((watchStatus) => {
            setWatching(watchStatus.watching);
            setWatcherCount(watchStatus.watcherCount);
          })
          .catch(() => {});
      } else {
        setWatching(false);
      }
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Không thể tải chi tiết sự cố.");
    } finally {
      setLoading(false);
    }
  }, [incidentId, loadNearby]);

  useEffect(() => {
    let active = true;
    void syncIncidentDetail();

    const refreshDetails = () => {
      const token = readAuthSession()?.token;
      void Promise.all([getIncidentComments(incidentId, token), getIncidentHistory(incidentId)])
        .then(([commentResponse, historyResponse]) => {
          if (!active) return;
          setComments(commentResponse);
          setHistory(historyResponse);
        })
        .catch(() => {});
    };

    const stream = subscribeIncidentStream({
      onIncidentChanged: (changedIncident) => {
        if (!active || changedIncident.id !== incidentId) return;
        setIncident(changedIncident);
        refreshDetails();
      },
      onIncidentDeleted: (deletedId) => {
        if (!active || deletedId !== incidentId) return;
        router.replace("/my-reports");
      },
      onCommentCreated: (payload) => {
        if (!active || payload.incidentId !== incidentId) return;
        refreshDetails();
      },
      onVoteUpdated: (payload) => {
        if (!active || payload.incidentId !== incidentId) return;
        setIncident((current) =>
          current
            ? {
                ...current,
                votes: payload.votes,
                status: payload.status
                  ? (payload.status.toLowerCase() as UiIncidentStatus)
                  : current.status,
              }
            : current,
        );
      },
    });

    return () => {
      active = false;
      stream.close();
    };
  }, [incidentId, router, syncIncidentDetail]);

  const beforeImages = useMemo(
    () => (incident?.images ?? []).filter((img) => img.imageRole !== "AFTER_PROOF"),
    [incident?.images],
  );
  const afterImages = useMemo(
    () => (incident?.images ?? []).filter((img) => img.imageRole === "AFTER_PROOF"),
    [incident?.images],
  );

  const canModifyIncident = Boolean(
    incident &&
      session &&
      ((incident.reporterId === session.userId && incident.status === "reported") ||
        session.role === "ADMIN"),
  );

  const canVerifyResolution = Boolean(
    incident &&
      session &&
      incident.status === "resolved" &&
      (incident.reporterId === session.userId || session.role === "ADMIN"),
  );

  async function handleToggleWatch(): Promise<void> {
    const token = session?.token;
    if (!token) {
      router.push(loginNextHref);
      return;
    }
    try {
      setWatchBusy(true);
      setError(null);
      const next = watching
        ? await unwatchIncident(incidentId, token)
        : await watchIncident(incidentId, token);
      setWatching(next.watching);
      setWatcherCount(next.watcherCount);
      setFeedback(
        next.watching
          ? "Đã bật theo dõi sự cố. Bạn sẽ nhận thông báo khi trạng thái xử lý thay đổi."
          : "Đã tắt theo dõi sự cố này.",
      );
    } catch (watchErr) {
      setError(watchErr instanceof Error ? watchErr.message : "Không thể cập nhật theo dõi sự cố.");
    } finally {
      setWatchBusy(false);
    }
  }

  async function handleVote(): Promise<void> {
    const token = session?.token;
    if (!token) {
      router.push(loginNextHref);
      return;
    }
    try {
      setVoting(true);
      const result = await voteForIncident(incidentId, token);
      setIncident((current) =>
        current
          ? {
              ...current,
              votes: result.votes,
              status: result.status,
            }
          : current,
      );
      setHistory(await getIncidentHistory(incidentId));
      setError(null);
    } catch (voteError) {
      setError(voteError instanceof Error ? voteError.message : "Không thể ghi nhận lượt xác nhận.");
    } finally {
      setVoting(false);
    }
  }

  async function handleCommentSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const token = session?.token;
    if (!token) {
      router.push(loginNextHref);
      return;
    }

    if (!commentBody.trim() && !commentIcon && commentImages.length === 0) {
      setError("Bình luận cần có nội dung, biểu tượng hoặc ảnh đính kèm.");
      return;
    }

    try {
      setSubmittingComment(true);
      const comment = await createIncidentComment(
        incidentId,
        {
          body: commentBody,
          icon: commentIcon,
          parentCommentId: replyTarget?.id ?? null,
          images: commentImages,
        },
        token,
      );
      setComments((current) => [...current, comment]);
      setIncident((current) =>
        current
          ? {
              ...current,
              comments: current.comments + 1,
            }
          : current,
      );
      setCommentBody("");
      setCommentIcon(null);
      setCommentImages([]);
      setReplyTarget(null);
      if (imageInputRef.current) {
        imageInputRef.current.value = "";
      }
      setError(null);
    } catch (commentError) {
      setError(commentError instanceof Error ? commentError.message : "Không thể gửi bình luận.");
    } finally {
      setSubmittingComment(false);
    }
  }

  async function handleReaction(commentId: string, reactionType: CommentReactionType): Promise<void> {
    const token = session?.token;
    if (!token) {
      router.push(loginNextHref);
      return;
    }

    try {
      setReactingCommentId(commentId);
      const reactions = await setCommentReaction(incidentId, commentId, reactionType, token);
      setComments((current) =>
        current.map((comment) =>
          comment.id === commentId
            ? {
                ...comment,
                reactions,
              }
            : comment,
        ),
      );
      setError(null);
    } catch (reactionError) {
      setError(reactionError instanceof Error ? reactionError.message : "Không thể cập nhật cảm xúc.");
    } finally {
      setReactingCommentId(null);
    }
  }

  async function handleVerifyResolution(confirmed: boolean): Promise<void> {
    if (!session?.token || !incident) {
      router.push(loginNextHref);
      return;
    }
    try {
      setVerifying(true);
      setError(null);
      const updated = await verifyResolution(
        incident.id,
        { confirmed, note: verifyNote.trim() || undefined },
        session.token,
      );
      setIncident(updated);
      setHistory(await getIncidentHistory(incident.id));
      setVerifyNote("");
      setFeedback(
        confirmed
          ? "Cảm ơn bạn đã xác nhận sự cố đã được khắc phục hoàn chỉnh!"
          : "Đã mở lại yêu cầu xử lý để đơn vị tiếp tục khắc phục.",
      );
    } catch (verifyError) {
      setError(verifyError instanceof Error ? verifyError.message : "Không thể gửi kết quả kiểm chứng.");
    } finally {
      setVerifying(false);
    }
  }

  async function handleCopyAccountabilitySummary(): Promise<void> {
    if (!incident) {
      return;
    }
    const shareUrl = typeof window !== "undefined" ? window.location.href : "";
    const summary = [
      `[CityPulse] Theo dõi xử lý sự cố: ${incident.title}`,
      `- Phân loại: ${formatCategoryLabel(incident.category)} (${severityLabels[incident.severity]})`,
      `- Trạng thái: ${statusLabels[incident.status]}`,
      `- Khu vực: ${incident.address}, ${incident.district}`,
      `- Lượt xác nhận cộng đồng: ${incident.votes} | Bình luận: ${incident.comments}`,
      incident.slaStatus ? `- Tiến độ SLA: ${slaStatusLabels[incident.slaStatus]}` : null,
      incident.citizenVerified === true
        ? "- Nghiệm thu công dân: Đã xác nhận khắc phục đạt"
        : incident.citizenVerified === false
          ? "- Nghiệm thu công dân: Chưa đạt, đã yêu cầu mở lại"
          : null,
      shareUrl ? `- Liên kết: ${shareUrl}` : null,
    ]
      .filter(Boolean)
      .join("\n");

    try {
      await navigator.clipboard.writeText(summary);
      setCopiedSummary(true);
      window.setTimeout(() => setCopiedSummary(false), 2500);
    } catch {
      setError("Trình duyệt không cho phép sao chép tự động.");
    }
  }

  function openEditModal(): void {
    if (!incident) return;
    setEditTitle(incident.title);
    setEditDescription(incident.description);
    setEditCategory(incident.category);
    setEditSeverity(incident.severity);
    setEditDistrict(incident.district);
    setEditAddress(incident.address);
    setEditOpen(true);
  }

  async function handleSaveEdit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (!incident || !session?.token) return;
    try {
      setSavingEdit(true);
      const updated = await updateIncident(
        incident.id,
        {
          title: editTitle.trim(),
          description: editDescription.trim(),
          category: editCategory,
          severity: editSeverity,
          district: editDistrict.trim(),
          address: editAddress.trim(),
          latitude: incident.latitude,
          longitude: incident.longitude,
        },
        session.token,
      );
      setIncident(updated);
      setEditOpen(false);
      setFeedback("Đã cập nhật nội dung báo cáo.");
      setError(null);
    } catch (editError) {
      setError(editError instanceof Error ? editError.message : "Không thể cập nhật báo cáo.");
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleDeleteIncident(): Promise<void> {
    if (!incident || !session?.token) return;
    if (!window.confirm("Bạn có chắc muốn xóa báo cáo sự cố này? Thao tác không thể hoàn tác.")) {
      return;
    }
    try {
      setDeleting(true);
      await deleteIncident(incident.id, session.token);
      router.replace("/my-reports");
    } catch (delError) {
      setError(delError instanceof Error ? delError.message : "Không thể xóa báo cáo.");
      setDeleting(false);
    }
  }

  function handleImageSelection(event: ChangeEvent<HTMLInputElement>): void {
    const selectedFiles = Array.from(event.target.files ?? []);
    setCommentImages(selectedFiles);
  }

  function renderComment(comment: CommentNode, depth = 0) {
    const iconAttachments = comment.attachments.filter((attachment) => attachment.type === "ICON");
    const imageAttachments = comment.attachments.filter((attachment) => attachment.type === "IMAGE");

    return (
      <div key={comment.id} className={depth > 0 ? "ml-5 border-l border-white/[0.1] pl-4 sm:ml-6" : ""}>
        <div className="flex gap-3 rounded-2xl border border-white/[0.08] bg-[#151e2c]/70 p-4">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/15 text-xs font-bold text-primary">
            {getInitials(comment.authorName)}
          </div>
          <div className="min-w-0 flex-1">
            <div className="rounded-2xl border border-white/[0.06] bg-[#0d131d] px-4 py-3">
              <div className="flex flex-wrap items-center gap-2">
                <p className="font-bold text-white">{comment.authorName}</p>
                {depth > 0 ? (
                  <span className="rounded-full bg-primary/15 px-2 py-0.5 text-[11px] font-bold text-primary">
                    Trả lời
                  </span>
                ) : null}
                <span className="text-xs text-text-secondary">•</span>
                <p className="text-xs text-text-secondary">
                  {new Date(comment.createdAt).toLocaleString("vi-VN")}
                </p>
              </div>

              {comment.body ? (
                <p className="mt-2 text-sm leading-6 text-slate-200">{comment.body}</p>
              ) : null}

              {iconAttachments.length > 0 ? (
                <div className="mt-3 flex flex-wrap gap-2">
                  {iconAttachments.map((attachment) => (
                    <span
                      key={attachment.id}
                      className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-amber-400/15 text-2xl"
                    >
                      {attachment.icon}
                    </span>
                  ))}
                </div>
              ) : null}

              {imageAttachments.length > 0 ? (
                <div className="mt-3 grid gap-2 sm:grid-cols-2">
                  {imageAttachments.map((attachment) =>
                    attachment.mediaUrl ? (
                      <div
                        key={attachment.id}
                        className="min-h-40 rounded-xl border border-white/[0.1] bg-cover bg-center"
                        style={{ backgroundImage: `url(${getMediaUrl(attachment.mediaUrl)})` }}
                        aria-label={attachment.originalFilename ?? "Ảnh bình luận"}
                      />
                    ) : null,
                  )}
                </div>
              ) : null}
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-2">
              {session?.token ? (
                <button
                  type="button"
                  onClick={() => setReplyTarget(comment)}
                  className="rounded-full border border-white/[0.1] bg-[#0d131d] px-3 py-1 text-xs font-semibold text-text-secondary transition hover:border-primary/45 hover:text-primary"
                >
                  Trả lời
                </button>
              ) : null}

              {commentReactionOptions.map((option) => {
                const reaction = comment.reactions.find((item) => item.reactionType === option.type);
                const active = Boolean(reaction?.reactedByCurrentUser);

                return (
                  <button
                    key={option.type}
                    type="button"
                    onClick={() => void handleReaction(comment.id, option.type)}
                    disabled={reactingCommentId === comment.id}
                    className={`rounded-full border px-3 py-1 text-xs font-semibold transition ${
                      active
                        ? "border-primary/45 bg-primary/15 text-primary"
                        : "border-white/[0.08] bg-[#0d131d] text-text-secondary hover:border-primary/40 hover:text-white"
                    }`}
                    title={session?.token ? option.label : `Đăng nhập để ${option.label.toLowerCase()}`}
                  >
                    {option.icon} {reaction?.count ?? 0}
                  </button>
                );
              })}
            </div>

            {comment.replies.length > 0 ? (
              <div className="mt-4 space-y-3">
                {comment.replies.map((reply) => renderComment(reply, depth + 1))}
              </div>
            ) : null}
          </div>
        </div>
      </div>
    );
  }

  const slaCountdown = formatSlaCountdown(incident?.slaDueAt, incident?.status);
  const googleMapsUrl = incident
    ? buildGoogleMapsDirectionsUrl(
        incident.latitude,
        incident.longitude,
        userOrigin?.lat,
        userOrigin?.lng,
      )
    : "#";
  const appleMapsUrl = incident
    ? buildAppleMapsDirectionsUrl(
        incident.latitude,
        incident.longitude,
        userOrigin?.lat,
        userOrigin?.lng,
      )
    : "#";

  return (
    <StudentShell
      activeHref="/my-reports"
      title="Chi tiết sự cố đô thị"
      subtitle="Xem hình ảnh hiện trường, nhận diện AI, chỉ đường tới vị trí sự cố, theo dõi cập nhật và khám phá sự cố liên quan quanh đây."
      actions={
        incident ? (
          <div className="flex flex-wrap gap-2">
            <Link
              href={`/?incident=${incident.id}&route=1`}
              className="rounded-xl bg-primary px-4 py-2 text-sm font-bold text-[#06090f] transition hover:brightness-110"
            >
              Xem tuyến đường trên bản đồ
            </Link>
            <button
              type="button"
              onClick={() => void handleToggleWatch()}
              disabled={watchBusy}
              className={
                watching
                  ? "rounded-xl border border-amber-400/45 bg-amber-400/15 px-4 py-2 text-sm font-bold text-amber-200 transition hover:bg-amber-400/25 disabled:opacity-60"
                  : "rounded-xl border border-white/[0.12] bg-[#151e2c] px-4 py-2 text-sm font-bold text-white transition hover:border-primary/50 disabled:opacity-60"
              }
            >
              {watchBusy
                ? "Đang xử lý..."
                : watching
                  ? `Đang theo dõi (${watcherCount})`
                  : `Theo dõi sự cố${watcherCount > 0 ? ` (${watcherCount})` : ""}`}
            </button>
          </div>
        ) : undefined
      }
    >
      <div className="space-y-5">
        {!session?.token ? (
          <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-primary/30 bg-primary/10 px-4 py-3 text-sm text-slate-100">
            <span>
              Bạn đang xem ở chế độ công khai. Đăng nhập để{" "}
              <strong>xác nhận, theo dõi sự cố, bình luận</strong> và <strong>nghiệm thu kết quả</strong>.
            </span>
            <Link
              href={loginNextHref}
              className="rounded-xl bg-primary px-4 py-2 text-xs font-bold text-[#06090f] transition hover:brightness-110"
            >
              Đăng nhập để tương tác
            </Link>
          </section>
        ) : null}

        {error ? (
          <section
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-500/35 bg-rose-500/12 px-4 py-3 text-sm text-rose-100"
          >
            <span>{error}</span>
            <button
              type="button"
              onClick={() => void syncIncidentDetail()}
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

        {loading ? (
          <section className="grid gap-5 lg:grid-cols-12" aria-busy="true">
            <div className="space-y-4 lg:col-span-8">
              <div className="h-64 animate-pulse rounded-3xl border border-white/[0.08] bg-[#0d131d]" />
              <div className="h-56 animate-pulse rounded-3xl border border-white/[0.08] bg-[#0d131d]" />
            </div>
            <div className="space-y-4 lg:col-span-4">
              <div className="h-56 animate-pulse rounded-3xl border border-white/[0.08] bg-[#0d131d]" />
              <div className="h-64 animate-pulse rounded-3xl border border-white/[0.08] bg-[#0d131d]" />
            </div>
          </section>
        ) : !incident ? (
          <section className="rounded-3xl border border-white/[0.09] bg-[#0d131d] p-8 text-center">
            <h2 className="text-xl font-bold text-white">Không tìm thấy thông tin sự cố</h2>
            <p className="mt-2 text-sm text-text-secondary">
              Sự cố có thể đã bị xóa hoặc đường dẫn không còn hợp lệ.
            </p>
            <Link
              href="/"
              className="mt-5 inline-flex rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-[#06090f]"
            >
              Quay về bản đồ chính
            </Link>
          </section>
        ) : (
          <section className="grid gap-5 lg:grid-cols-12">
            <article className="min-w-0 rounded-3xl border border-white/[0.09] bg-[#0d131d] p-5 sm:p-6 lg:col-span-8">
              <div className="flex items-start gap-4">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-linear-to-br from-primary to-amber-300 text-sm font-extrabold text-[#06090f]">
                  {getInitials(incident.reporterName)}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h2 className="text-2xl font-extrabold text-white sm:text-3xl">
                        {incident.title}
                      </h2>
                      <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-text-secondary sm:text-sm">
                        <span className="font-semibold text-white">{incident.reporterName}</span>
                        <span>•</span>
                        <span>{new Date(incident.createdAt).toLocaleString("vi-VN")}</span>
                        <span>•</span>
                        <span>{incident.district}</span>
                      </div>
                    </div>
                    <StatusPill tone={incident.status}>{statusLabels[incident.status]}</StatusPill>
                  </div>

                  <div className="mt-3 flex flex-wrap items-center gap-2 text-xs font-bold uppercase tracking-[0.14em] text-text-secondary">
                    <span className="rounded-full border border-white/[0.08] bg-[#151e2c] px-3 py-1 text-slate-200">
                      {formatCategoryLabel(incident.category)}
                    </span>
                    <span className="rounded-full border border-white/[0.08] bg-[#151e2c] px-3 py-1 text-slate-200">
                      Mức độ: {severityLabels[incident.severity]}
                    </span>
                    {incident.slaStatus ? (
                      <span
                        className={`rounded-full px-3 py-1 ${
                          incident.slaStatus === "BREACHED"
                            ? "bg-rose-500/15 text-rose-300"
                            : incident.slaStatus === "AT_RISK"
                              ? "bg-amber-400/15 text-amber-300"
                              : "bg-emerald-500/15 text-emerald-300"
                        }`}
                      >
                        {slaStatusLabels[incident.slaStatus] ?? incident.slaStatus}
                      </span>
                    ) : null}
                    {typeof incident.reopenCount === "number" && incident.reopenCount > 0 ? (
                      <span className="rounded-full bg-amber-400/15 px-3 py-1 text-amber-200">
                        Mở lại {incident.reopenCount} lần
                      </span>
                    ) : null}
                  </div>

                  <div className="mt-4 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => void handleCopyAccountabilitySummary()}
                      className="rounded-xl border border-white/[0.1] bg-[#151e2c] px-3 py-1.5 text-xs font-semibold text-white transition hover:border-primary/50"
                    >
                      {copiedSummary ? "Đã sao chép tóm tắt ✓" : "Sao chép tóm tắt chia sẻ"}
                    </button>
                    {canModifyIncident ? (
                      <>
                        <button
                          type="button"
                          onClick={openEditModal}
                          className="rounded-xl border border-primary/40 bg-primary/12 px-3 py-1.5 text-xs font-bold text-primary transition hover:bg-primary/20"
                        >
                          Chỉnh sửa báo cáo
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteIncident()}
                          disabled={deleting}
                          className="rounded-xl border border-rose-500/35 bg-rose-500/12 px-3 py-1.5 text-xs font-bold text-rose-300 transition hover:bg-rose-500/20 disabled:opacity-60"
                        >
                          {deleting ? "Đang xóa..." : "Xóa báo cáo"}
                        </button>
                      </>
                    ) : null}
                  </div>
                </div>
              </div>

              <div className="mt-5 rounded-2xl border border-white/[0.08] bg-[#151e2c] p-5">
                <p className="text-sm leading-7 text-slate-100 sm:text-base">{incident.description}</p>
                <div className="mt-4 flex flex-wrap gap-2.5 text-xs text-text-secondary">
                  <span className="rounded-full border border-white/[0.08] bg-[#0d131d] px-3 py-1.5 text-slate-200">
                    📍 {incident.address}
                  </span>
                  <span className="rounded-full border border-white/[0.08] bg-[#0d131d] px-3 py-1.5">
                    Tọa độ: {incident.latitude}, {incident.longitude}
                  </span>
                  {incident.assignedToName ? (
                    <span className="rounded-full border border-white/[0.08] bg-[#0d131d] px-3 py-1.5 text-primary">
                      Phụ trách: {incident.assignedToName}
                    </span>
                  ) : null}
                </div>
              </div>

              {beforeImages.length > 0 || afterImages.length > 0 ? (
                <section className="mt-5 space-y-4">
                  {afterImages.length > 0 && beforeImages.length > 0 ? (
                    <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/8 p-4">
                      <h3 className="text-xs font-bold uppercase tracking-[0.16em] text-emerald-300">
                        Đối chiếu Trước &amp; Sau khi khắc phục
                      </h3>
                      <div className="mt-3 grid gap-4 sm:grid-cols-2">
                        <AiBoundingBoxImage
                          src={getMediaUrl(beforeImages[0].imageUrl)}
                          alt={beforeImages[0].originalFilename ?? "Ảnh hiện trường ban đầu"}
                          aiDetectionsJson={beforeImages[0].aiDetectionsJson}
                          imageWidth={beforeImages[0].imageWidth}
                          imageHeight={beforeImages[0].imageHeight}
                          modelVersion={beforeImages[0].aiModelVersion}
                          latencyMs={beforeImages[0].aiLatencyMs}
                          badgeLabel="Trước xử lý"
                        />
                        <AiBoundingBoxImage
                          src={getMediaUrl(afterImages[0].imageUrl)}
                          alt={afterImages[0].originalFilename ?? "Ảnh minh chứng sau khắc phục"}
                          badgeLabel="Sau khắc phục"
                        />
                      </div>
                    </div>
                  ) : null}

                  <div className="grid gap-3 sm:grid-cols-2">
                    {beforeImages.map((image) => (
                      <AiBoundingBoxImage
                        key={image.id}
                        src={getMediaUrl(image.imageUrl)}
                        alt={image.originalFilename ?? "Hình ảnh hiện trường"}
                        aiDetectionsJson={image.aiDetectionsJson}
                        imageWidth={image.imageWidth}
                        imageHeight={image.imageHeight}
                        modelVersion={image.aiModelVersion}
                        latencyMs={image.aiLatencyMs}
                        badgeLabel="Ảnh hiện trường"
                      />
                    ))}
                    {afterImages.map((image) => (
                      <AiBoundingBoxImage
                        key={image.id}
                        src={getMediaUrl(image.imageUrl)}
                        alt={image.originalFilename ?? "Minh chứng sau khắc phục"}
                        badgeLabel="Minh chứng đã xử lý"
                      />
                    ))}
                  </div>
                </section>
              ) : null}

              {incident.status === "resolved" ? (
                <section className="mt-5 rounded-2xl border border-primary/25 bg-primary/8 p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-lg font-bold text-white">Nghiệm thu kết quả khắc phục</h3>
                    {incident.citizenVerified === true ? (
                      <span className="rounded-full bg-emerald-500/20 px-3 py-1 text-xs font-bold text-emerald-300">
                        Người dân đã xác nhận đạt
                      </span>
                    ) : incident.citizenVerified === false ? (
                      <span className="rounded-full bg-rose-500/20 px-3 py-1 text-xs font-bold text-rose-300">
                        Đã yêu cầu xử lý lại
                      </span>
                    ) : (
                      <span className="rounded-full bg-amber-400/20 px-3 py-1 text-xs font-bold text-amber-200">
                        Chờ người dân xác nhận
                      </span>
                    )}
                  </div>

                  {incident.resolutionNote ? (
                    <p className="mt-2 text-sm text-text-secondary">
                      Ghi chú từ đơn vị xử lý: <span className="text-white">{incident.resolutionNote}</span>
                    </p>
                  ) : null}
                  {incident.citizenVerificationNote ? (
                    <p className="mt-2 text-sm text-text-secondary">
                      Phản hồi nghiệm thu:{" "}
                      <span className="text-white">{incident.citizenVerificationNote}</span>
                    </p>
                  ) : null}

                  {canVerifyResolution && incident.citizenVerified !== true ? (
                    <div className="mt-4 space-y-3 border-t border-white/[0.08] pt-4">
                      <textarea
                        rows={2}
                        className="w-full rounded-xl border border-white/[0.1] bg-[#151e2c] px-3 py-2 text-sm text-white outline-none focus:border-primary/60"
                        placeholder="Nhập nhận xét sau khi kiểm tra thực tế (không bắt buộc)..."
                        value={verifyNote}
                        onChange={(event) => setVerifyNote(event.target.value)}
                      />
                      <div className="flex flex-wrap gap-3">
                        <button
                          type="button"
                          disabled={verifying}
                          onClick={() => void handleVerifyResolution(true)}
                          className="rounded-xl bg-emerald-400 px-4 py-2 text-sm font-bold text-[#051a11] transition hover:brightness-110 disabled:opacity-60"
                        >
                          {verifying ? "Đang gửi..." : "Xác nhận đã khắc phục"}
                        </button>
                        {(incident.reopenCount ?? 0) < 3 ? (
                          <button
                            type="button"
                            disabled={verifying}
                            onClick={() => void handleVerifyResolution(false)}
                            className="rounded-xl border border-rose-500/40 bg-rose-500/12 px-4 py-2 text-sm font-bold text-rose-300 transition hover:bg-rose-500/20 disabled:opacity-60"
                          >
                            Chưa đạt, mở lại
                          </button>
                        ) : (
                          <span className="text-xs text-text-secondary">
                            Đã chạm giới hạn mở lại tự động (3 lần). Vui lòng liên hệ quản trị viên.
                          </span>
                        )}
                      </div>
                    </div>
                  ) : null}
                </section>
              ) : null}

              <div className="mt-6 rounded-2xl border border-white/[0.08] bg-[#151e2c]/70 p-4">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] pb-3.5 text-sm">
                  <div className="flex items-center gap-2 text-white">
                    <span className="flex h-7 w-7 items-center justify-center rounded-full bg-primary/20 text-primary">
                      ↑
                    </span>
                    <span className="font-bold">{formatCount(incident.votes, "lượt xác nhận")}</span>
                  </div>
                  <div className="text-text-secondary">{formatCount(incident.comments, "bình luận")}</div>
                </div>

                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => void handleVote()}
                    disabled={voting}
                    className="flex items-center justify-center gap-2 rounded-xl border border-primary/35 bg-primary/12 px-4 py-3 text-sm font-bold text-primary transition hover:bg-primary/20 disabled:cursor-not-allowed disabled:opacity-70"
                  >
                    <span className="text-base leading-none">↑</span>
                    <span>
                      {voting
                        ? "Đang ghi nhận..."
                        : session?.token
                          ? "Xác nhận sự cố"
                          : "Đăng nhập để xác nhận"}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleToggleWatch()}
                    disabled={watchBusy}
                    className="flex items-center justify-center gap-2 rounded-xl border border-white/[0.1] bg-[#0d131d] px-4 py-3 text-sm font-bold text-white transition hover:border-amber-400/50 disabled:opacity-60"
                  >
                    <span>{watching ? "★ Đang theo dõi" : "☆ Theo dõi sự cố"}</span>
                    {watcherCount > 0 ? (
                      <span className="rounded-full bg-[#151e2c] px-2 py-0.5 text-xs text-text-secondary">
                        {watcherCount}
                      </span>
                    ) : null}
                  </button>
                </div>
              </div>

              <section className="mt-6 rounded-2xl border border-white/[0.08] bg-[#151e2c]/50 p-5">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-amber-400/15 text-xs font-bold text-amber-300">
                    {getInitials(session?.fullName ?? "Khách")}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold text-white">Thảo luận cộng đồng</p>
                    <p className="text-xs text-text-secondary">
                      {session?.token
                        ? "Gửi bình luận, biểu tượng hoặc ảnh cập nhật tại hiện trường."
                        : "Đăng nhập để tham gia thảo luận và thả cảm xúc về sự cố này."}
                    </p>
                  </div>
                </div>

                {session?.token ? (
                  <form className="mt-4 space-y-3" onSubmit={handleCommentSubmit}>
                    {replyTarget ? (
                      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary/25 bg-primary/10 px-4 py-2.5 text-sm">
                        <span className="text-white">
                          Đang trả lời <strong>{replyTarget.authorName}</strong>
                        </span>
                        <button
                          type="button"
                          onClick={() => setReplyTarget(null)}
                          className="rounded-full border border-primary/30 px-3 py-1 text-xs font-bold text-primary"
                        >
                          Hủy trả lời
                        </button>
                      </div>
                    ) : null}

                    <textarea
                      rows={3}
                      className="w-full rounded-2xl border border-white/[0.1] bg-[#0d131d] px-4 py-3 text-sm leading-6 text-white outline-none transition placeholder:text-slate-500 focus:border-primary/60"
                      placeholder="Viết bình luận, cập nhật tình hình, hoặc đính kèm ảnh minh họa..."
                      value={commentBody}
                      onChange={(event) => setCommentBody(event.target.value)}
                    />

                    <div className="flex flex-wrap gap-2">
                      {quickCommentIcons.map((icon) => (
                        <button
                          key={icon}
                          type="button"
                          onClick={() => setCommentIcon((current) => (current === icon ? null : icon))}
                          className={`rounded-xl border px-3 py-1.5 text-lg transition ${
                            commentIcon === icon
                              ? "border-amber-400/50 bg-amber-400/15"
                              : "border-white/[0.08] bg-[#0d131d]"
                          }`}
                        >
                          {icon}
                        </button>
                      ))}
                    </div>

                    <div className="flex flex-wrap items-center gap-3">
                      <input
                        ref={imageInputRef}
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        multiple
                        onChange={handleImageSelection}
                        className="hidden"
                      />
                      <button
                        type="button"
                        onClick={() => imageInputRef.current?.click()}
                        className="rounded-full border border-white/[0.1] bg-[#0d131d] px-4 py-2 text-xs font-bold text-slate-200 hover:border-primary/50"
                      >
                        + Thêm ảnh
                      </button>
                      {commentImages.length > 0 ? (
                        <div className="flex flex-wrap gap-2">
                          {commentImages.map((image) => (
                            <span
                              key={`${image.name}-${image.size}`}
                              className="rounded-full bg-primary/15 px-3 py-1 text-xs font-semibold text-primary"
                            >
                              {image.name}
                            </span>
                          ))}
                        </div>
                      ) : null}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <p className="text-xs text-text-secondary">
                        Cập nhật bình luận và cảm xúc được đồng bộ theo thời gian thực.
                      </p>
                      <button
                        type="submit"
                        disabled={submittingComment}
                        className="rounded-full bg-primary px-5 py-2.5 text-sm font-bold text-[#06090f] transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-70"
                      >
                        {submittingComment
                          ? "Đang gửi..."
                          : replyTarget
                            ? "Gửi trả lời"
                            : "Đăng bình luận"}
                      </button>
                    </div>
                  </form>
                ) : (
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-[#0d131d] px-4 py-3">
                    <p className="text-xs text-text-secondary">
                      Đăng nhập tài khoản công dân để gửi bình luận hoặc đính kèm ảnh thực tế.
                    </p>
                    <Link
                      href={loginNextHref}
                      className="rounded-xl bg-primary px-4 py-2 text-xs font-bold text-[#06090f]"
                    >
                      Đăng nhập ngay
                    </Link>
                  </div>
                )}
              </section>

              <section className="mt-6">
                <div className="mb-4 flex items-center justify-between gap-3">
                  <h3 className="text-xl font-bold text-white">Bình luận</h3>
                  <p className="text-sm text-text-secondary">{formatCount(comments.length, "phản hồi")}</p>
                </div>

                <div className="space-y-4">
                  {comments.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-white/[0.1] bg-[#151e2c]/40 px-5 py-6 text-center text-sm text-text-secondary">
                      Chưa có bình luận nào. Hãy mở đầu cuộc thảo luận.
                    </div>
                  ) : null}

                  {commentTree.map((comment) => renderComment(comment))}
                </div>
              </section>
            </article>

            <aside className="space-y-5 lg:col-span-4">
              <article className="rounded-3xl border border-white/[0.09] bg-[#0d131d] p-5">
                <p className="text-xs font-bold uppercase tracking-[0.18em] text-primary">
                  Điều hướng hiện trường
                </p>
                <h3 className="mt-1 text-xl font-bold text-white">Chỉ đường tới sự cố</h3>
                <p className="mt-1.5 text-xs leading-5 text-text-secondary">
                  Mở lộ trình trực tiếp trên bản đồ CityPulse hoặc chuyển sang ứng dụng dẫn đường ngoài.
                </p>
                <div className="mt-4 space-y-2.5">
                  <Link
                    href={`/?incident=${incident.id}&route=1`}
                    className="flex w-full items-center justify-center rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-[#06090f] transition hover:brightness-110"
                  >
                    Xem tuyến đường trên bản đồ
                  </Link>
                  <div className="grid grid-cols-2 gap-2.5">
                    <a
                      href={googleMapsUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center justify-center rounded-xl border border-white/[0.12] bg-[#151e2c] px-3 py-2.5 text-xs font-bold text-white transition hover:border-primary/50"
                    >
                      Google Maps ↗
                    </a>
                    <a
                      href={appleMapsUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center justify-center rounded-xl border border-white/[0.12] bg-[#151e2c] px-3 py-2.5 text-xs font-bold text-white transition hover:border-primary/50"
                    >
                      Apple Maps ↗
                    </a>
                  </div>
                </div>
              </article>

              <article className="rounded-3xl border border-white/[0.09] bg-[#0d131d] p-5">
                <div className="flex items-center justify-between gap-3">
                  <h3 className="text-xl font-bold text-white">Tổng quan chỉ số</h3>
                  <span className="rounded-full border border-primary/25 bg-primary/12 px-3 py-1 text-xs font-bold uppercase tracking-[0.14em] text-primary">
                    Trực tiếp
                  </span>
                </div>

                <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-1">
                  <div className="rounded-2xl border border-primary/20 bg-primary/10 p-4">
                    <p className="text-xs font-bold uppercase tracking-[0.14em] text-primary">Xác nhận</p>
                    <p className="mt-1.5 text-2xl font-extrabold text-white">{incident.votes}</p>
                    <p className="mt-1 text-xs text-text-secondary">Mức độ quan tâm của cộng đồng</p>
                  </div>
                  <div className="rounded-2xl border border-rose-500/20 bg-rose-500/10 p-4">
                    <p className="text-xs font-bold uppercase tracking-[0.14em] text-rose-300">Bình luận</p>
                    <p className="mt-1.5 text-2xl font-extrabold text-white">{incident.comments}</p>
                    <p className="mt-1 text-xs text-text-secondary">Trao đổi và cập nhật mới nhất</p>
                  </div>
                  {incident.slaDueAt ? (
                    <div className="rounded-2xl border border-amber-400/25 bg-amber-400/10 p-4">
                      <p className="text-xs font-bold uppercase tracking-[0.14em] text-amber-300">
                        Cam kết xử lý (SLA)
                      </p>
                      <p className="mt-1.5 text-base font-bold text-white">
                        {incident.slaStatus ? slaStatusLabels[incident.slaStatus] : "Đang theo dõi"}
                      </p>
                      <p className="mt-1 text-xs text-text-secondary">
                        Hạn chót: {new Date(incident.slaDueAt).toLocaleString("vi-VN")}
                      </p>
                      {slaCountdown ? (
                        <p className="mt-1 text-xs font-bold text-amber-200">{slaCountdown}</p>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              </article>

              <article className="rounded-3xl border border-white/[0.09] bg-[#0d131d] p-5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-[0.16em] text-primary">
                      Cụm không gian (3 km)
                    </p>
                    <h3 className="mt-1 text-xl font-bold text-white">Sự cố liên quan quanh đây</h3>
                  </div>
                  {nearbyLoading ? (
                    <span className="h-4 w-4 animate-spin rounded-full border-2 border-primary/30 border-t-primary" />
                  ) : null}
                </div>

                <div className="mt-4 space-y-2.5">
                  {nearbyLoading ? (
                    <div className="space-y-2">
                      <div className="h-16 animate-pulse rounded-2xl bg-[#151e2c]" />
                      <div className="h-16 animate-pulse rounded-2xl bg-[#151e2c]" />
                    </div>
                  ) : nearbyError ? (
                    <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-3.5 text-xs text-rose-200">
                      <p>{nearbyError}</p>
                      <button
                        type="button"
                        onClick={() => void loadNearby(incident.latitude, incident.longitude)}
                        className="mt-2 font-bold underline"
                      >
                        Thử lại
                      </button>
                    </div>
                  ) : nearbyIncidents.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-white/[0.1] bg-[#151e2c]/50 p-4 text-xs leading-5 text-text-secondary">
                      Không có sự cố nào khác được ghi nhận trong bán kính 3 km quanh vị trí này.
                    </div>
                  ) : (
                    nearbyIncidents.map((item) => {
                      const distance = computeDistanceMeters(
                        incident.latitude,
                        incident.longitude,
                        item.latitude,
                        item.longitude,
                      );
                      return (
                        <Link
                          key={item.id}
                          href={`/incidents/${item.id}`}
                          className="block rounded-2xl border border-white/[0.08] bg-[#151e2c] p-3.5 transition hover:border-primary/50"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <p className="line-clamp-1 text-sm font-bold text-white">{item.title}</p>
                            <span className="shrink-0 rounded-full bg-[#0d131d] px-2 py-0.5 text-[11px] font-bold text-primary">
                              {formatDistanceMeters(distance)}
                            </span>
                          </div>
                          <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                            <span className="text-xs text-text-secondary">
                              {formatCategoryLabel(item.category)} · {item.district}
                            </span>
                            <StatusPill tone={item.status}>{statusLabels[item.status]}</StatusPill>
                          </div>
                        </Link>
                      );
                    })
                  )}
                </div>
              </article>

              <article className="rounded-3xl border border-white/[0.09] bg-[#0d131d] p-5">
                <h3 className="text-xl font-bold text-white">Tiến trình xử lý</h3>
                <div className="mt-4 space-y-4">
                  {history.length === 0 ? (
                    <p className="text-sm text-text-secondary">Chưa có lịch sử cập nhật.</p>
                  ) : null}
                  {history.map((entry, index) => (
                    <div key={entry.id} className="flex gap-3">
                      <div className="flex flex-col items-center">
                        <span className="mt-1 h-3 w-3 rounded-full bg-primary" />
                        {index < history.length - 1 ? (
                          <span className="mt-2 min-h-8 w-px bg-white/[0.12]" />
                        ) : null}
                      </div>
                      <div className="min-w-0 flex-1 rounded-2xl border border-white/[0.07] bg-[#151e2c] px-4 py-3">
                        <p className="text-sm font-bold text-white">
                          {statusLabels[entry.newStatus]}
                          {entry.changedByName ? ` · ${entry.changedByName}` : ""}
                        </p>
                        {entry.note ? (
                          <p className="mt-1 text-xs leading-5 text-slate-200">{entry.note}</p>
                        ) : null}
                        <p className="mt-2 text-[11px] text-text-secondary">
                          {new Date(entry.createdAt).toLocaleString("vi-VN")}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </article>
            </aside>
          </section>
        )}
      </div>

      {editOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="detail-edit-title"
          className="fixed inset-0 z-50 grid place-items-center bg-black/75 p-4 backdrop-blur-sm"
        >
          <div className="w-full max-w-lg rounded-3xl border border-white/[0.1] bg-[#0d131d] p-6 shadow-2xl">
            <h3 id="detail-edit-title" className="text-xl font-bold text-white">
              Chỉnh sửa báo cáo
            </h3>
            <form className="mt-4 space-y-3" onSubmit={handleSaveEdit}>
              <div>
                <label className="text-xs font-semibold text-text-secondary">Tiêu đề</label>
                <input
                  className="mt-1.5 h-10 w-full rounded-xl border border-white/[0.1] bg-[#151e2c] px-3 text-sm text-white"
                  value={editTitle}
                  onChange={(event) => setEditTitle(event.target.value)}
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-text-secondary">Mô tả chi tiết</label>
                <textarea
                  rows={3}
                  className="mt-1.5 w-full rounded-xl border border-white/[0.1] bg-[#151e2c] px-3 py-2 text-sm text-white"
                  value={editDescription}
                  onChange={(event) => setEditDescription(event.target.value)}
                />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="text-xs font-semibold text-text-secondary">Loại sự cố</label>
                  <select
                    className="mt-1.5 h-10 w-full rounded-xl border border-white/[0.1] bg-[#151e2c] px-3 text-sm text-white"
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
                    className="mt-1.5 h-10 w-full rounded-xl border border-white/[0.1] bg-[#151e2c] px-3 text-sm text-white"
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
                    className="mt-1.5 h-10 w-full rounded-xl border border-white/[0.1] bg-[#151e2c] px-3 text-sm text-white"
                    value={editDistrict}
                    onChange={(event) => setEditDistrict(event.target.value)}
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-text-secondary">Địa chỉ</label>
                  <input
                    className="mt-1.5 h-10 w-full rounded-xl border border-white/[0.1] bg-[#151e2c] px-3 text-sm text-white"
                    value={editAddress}
                    onChange={(event) => setEditAddress(event.target.value)}
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditOpen(false)}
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
