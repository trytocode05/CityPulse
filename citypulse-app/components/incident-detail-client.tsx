"use client";

import { useRouter } from "next/navigation";
import { ChangeEvent, FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { AiBoundingBoxImage } from "@/components/ai-bounding-box-image";
import { StatusPill } from "@/components/status-pill";
import { StudentShell } from "@/components/student-shell";
import {
  createIncidentComment,
  deleteIncident,
  getIncident,
  getIncidentComments,
  getIncidentHistory,
  getMediaUrl,
  readAuthSession,
  setCommentReaction,
  subscribeIncidentStream,
  updateIncident,
  verifyResolution,
  voteForIncident,
  type Comment,
  type CommentReactionType,
  type Incident,
  type Severity,
  type StatusHistoryEntry,
  type UiIncidentStatus,
} from "@/lib/api";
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
  const [incident, setIncident] = useState<Incident | null>(null);
  const [comments, setComments] = useState<Comment[]>([]);
  const [history, setHistory] = useState<StatusHistoryEntry[]>([]);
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
  const session = readAuthSession();

  useEffect(() => {
    let active = true;

    async function syncIncidentDetail(): Promise<void> {
      try {
        const [incidentResponse, commentResponse, historyResponse] = await Promise.all([
          getIncident(incidentId),
          getIncidentComments(incidentId, session?.token),
          getIncidentHistory(incidentId),
        ]);
        if (!active) {
          return;
        }
        setIncident(incidentResponse);
        setComments(commentResponse);
        setHistory(historyResponse);
        setError(null);
      } catch (loadError) {
        if (!active) {
          return;
        }
        setError(loadError instanceof Error ? loadError.message : "Không thể tải chi tiết sự cố.");
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    void syncIncidentDetail();

    const refreshDetails = () => {
      void Promise.all([getIncidentComments(incidentId, session?.token), getIncidentHistory(incidentId)])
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
                status: payload.status ? (payload.status.toLowerCase() as UiIncidentStatus) : current.status,
              }
            : current,
        );
      },
    });

    return () => {
      active = false;
      stream.close();
    };
  }, [incidentId, router, session?.token]);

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
      ((incident.reporterId === session.userId && incident.status === "reported") || session.role === "ADMIN"),
  );

  const canVerifyResolution = Boolean(
    incident &&
      session &&
      incident.status === "resolved" &&
      (incident.reporterId === session.userId || session.role === "ADMIN"),
  );

  async function handleVote(): Promise<void> {
    const token = session?.token;
    if (!token) {
      setError("Vui lòng đăng nhập trước khi xác nhận sự cố.");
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
      setError("Vui lòng đăng nhập trước khi gửi bình luận.");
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
      setError("Vui lòng đăng nhập trước khi thả cảm xúc.");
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
      <div key={comment.id} className={depth > 0 ? "ml-6 border-l border-outline-variant/20 pl-4" : ""}>
        <div className="flex gap-3 rounded-[1.6rem] border border-outline-variant/18 bg-[rgba(255,255,255,0.03)] p-4">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[rgba(133,173,255,0.18)] text-xs font-bold text-primary">
            {getInitials(comment.authorName)}
          </div>
          <div className="min-w-0 flex-1">
            <div className="rounded-[1.25rem] bg-surface-high px-4 py-3">
              <div className="flex flex-wrap items-center gap-2">
                <p className="font-semibold text-foreground">{comment.authorName}</p>
                {depth > 0 ? (
                  <span className="rounded-full bg-[rgba(133,173,255,0.14)] px-2 py-0.5 text-[11px] font-semibold text-primary">
                    Trả lời
                  </span>
                ) : null}
                <span className="text-xs text-text-secondary/70">•</span>
                <p className="text-xs text-text-secondary">{new Date(comment.createdAt).toLocaleString("vi-VN")}</p>
              </div>

              {comment.body ? <p className="mt-2 text-sm leading-6 text-text-secondary">{comment.body}</p> : null}

              {iconAttachments.length > 0 ? (
                <div className="mt-3 flex flex-wrap gap-2">
                  {iconAttachments.map((attachment) => (
                    <span
                      key={attachment.id}
                      className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-[rgba(254,203,0,0.14)] text-2xl"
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
                        className="min-h-40 rounded-[1.2rem] border border-outline-variant/20 bg-cover bg-center"
                        style={{ backgroundImage: `url(${getMediaUrl(attachment.mediaUrl)})` }}
                        aria-label={attachment.originalFilename ?? "Ảnh bình luận"}
                      />
                    ) : null,
                  )}
                </div>
              ) : null}
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setReplyTarget(comment)}
                className="rounded-full border border-outline-variant/20 px-3 py-1 text-xs font-semibold text-text-secondary transition-colors hover:border-primary/35 hover:text-primary"
              >
                Trả lời
              </button>

              {commentReactionOptions.map((option) => {
                const reaction = comment.reactions.find((item) => item.reactionType === option.type);
                const active = Boolean(reaction?.reactedByCurrentUser);

                return (
                  <button
                    key={option.type}
                    type="button"
                    onClick={() => handleReaction(comment.id, option.type)}
                    disabled={reactingCommentId === comment.id}
                    className={`rounded-full border px-3 py-1 text-xs font-semibold transition-colors ${
                      active
                        ? "border-primary/40 bg-[rgba(133,173,255,0.14)] text-primary"
                        : "border-outline-variant/20 text-text-secondary hover:border-primary/35 hover:text-primary"
                    }`}
                    title={option.label}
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

  return (
    <StudentShell
      activeHref="/my-reports"
      title="Chi tiết sự cố"
      subtitle="Theo dõi đầy đủ hình ảnh hiện trường, nhận diện AI, tiến độ SLA, nghiệm thu sau sửa chữa và thảo luận cộng đồng."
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

      {loading || !incident ? (
        <section className="panel rounded-3xl p-6 text-sm text-text-secondary">Đang tải chi tiết sự cố...</section>
      ) : (
        <section className="grid gap-5 lg:grid-cols-12">
          <article className="panel rounded-[2rem] p-6 lg:col-span-8">
            <div className="flex items-start gap-4">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[linear-gradient(135deg,rgba(133,173,255,0.9),rgba(254,203,0,0.82))] text-sm font-extrabold text-[#08111f]">
                {getInitials(incident.reporterName)}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="headline text-3xl font-bold">{incident.title}</h2>
                    <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-text-secondary">
                      <span className="font-semibold text-foreground">{incident.reporterName}</span>
                      <span className="text-text-secondary/70">•</span>
                      <span>{new Date(incident.createdAt).toLocaleString("vi-VN")}</span>
                      <span className="text-text-secondary/70">•</span>
                      <span>{incident.district}</span>
                    </div>
                  </div>
                  <StatusPill tone={incident.status}>{statusLabels[incident.status]}</StatusPill>
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-2 text-xs font-bold uppercase tracking-[0.16em] text-text-secondary">
                  <span className="rounded-full bg-surface-high px-3 py-1">
                    {formatCategoryLabel(incident.category)}
                  </span>
                  <span className="rounded-full bg-surface-high px-3 py-1">
                    {severityLabels[incident.severity]}
                  </span>
                  {incident.slaStatus ? (
                    <span
                      className={`rounded-full px-3 py-1 ${
                        incident.slaStatus === "BREACHED"
                          ? "bg-[rgba(255,113,98,0.18)] text-tertiary"
                          : incident.slaStatus === "AT_RISK"
                            ? "bg-[rgba(254,203,0,0.16)] text-secondary"
                            : "bg-[rgba(16,185,129,0.16)] text-success"
                      }`}
                    >
                      {slaStatusLabels[incident.slaStatus] ?? incident.slaStatus}
                    </span>
                  ) : null}
                  {typeof incident.reopenCount === "number" && incident.reopenCount > 0 ? (
                    <span className="rounded-full bg-[rgba(254,203,0,0.15)] px-3 py-1 text-secondary">
                      Mở lại {incident.reopenCount} lần
                    </span>
                  ) : null}
                </div>

                <div className="mt-4 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => void handleCopyAccountabilitySummary()}
                    className="rounded-xl border border-outline-variant/40 bg-surface-high px-3 py-1.5 text-xs font-semibold text-foreground transition hover:border-primary/60"
                  >
                    {copiedSummary ? "Đã sao chép tóm tắt minh bạch ✓" : "Sao chép tóm tắt chia sẻ"}
                  </button>
                  {canModifyIncident ? (
                    <>
                      <button
                        type="button"
                        onClick={openEditModal}
                        className="rounded-xl border border-primary/40 bg-primary/10 px-3 py-1.5 text-xs font-semibold text-primary transition hover:bg-primary/20"
                      >
                        Chỉnh sửa báo cáo
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteIncident()}
                        disabled={deleting}
                        className="rounded-xl border border-tertiary/40 bg-[rgba(255,113,98,0.12)] px-3 py-1.5 text-xs font-semibold text-tertiary transition hover:bg-[rgba(255,113,98,0.2)] disabled:opacity-60"
                      >
                        {deleting ? "Đang xóa..." : "Xóa báo cáo"}
                      </button>
                    </>
                  ) : null}
                </div>
              </div>
            </div>

            <div className="mt-5 rounded-[1.75rem] border border-outline-variant/25 bg-[radial-gradient(circle_at_top,rgba(133,173,255,0.14),transparent_48%),linear-gradient(130deg,#181818,#101010)] p-6">
              <p className="text-base leading-8 text-foreground">{incident.description}</p>
              <div className="mt-4 flex flex-wrap gap-3 text-sm text-text-secondary">
                <span className="rounded-full bg-black/20 px-3 py-1">{incident.address}</span>
                <span className="rounded-full bg-black/20 px-3 py-1">
                  Tọa độ: {incident.latitude}, {incident.longitude}
                </span>
                {incident.assignedToName ? (
                  <span className="rounded-full bg-black/20 px-3 py-1">
                    Phụ trách: {incident.assignedToName}
                  </span>
                ) : null}
              </div>
            </div>

            {/* Trước & Sau khi xử lý */}
            {(beforeImages.length > 0 || afterImages.length > 0) ? (
              <section className="mt-5 space-y-4">
                {afterImages.length > 0 && beforeImages.length > 0 ? (
                  <div className="rounded-[1.75rem] border border-success/30 bg-[rgba(16,185,129,0.06)] p-4">
                    <h3 className="text-sm font-bold uppercase tracking-[0.16em] text-success">
                      Đối chiếu Trước & Sau khi khắc phục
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

            {/* Nghiệm thu của người dân */}
            {incident.status === "resolved" ? (
              <section className="mt-5 rounded-[1.75rem] border border-primary/25 bg-[rgba(133,173,255,0.08)] p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="headline text-lg font-bold text-foreground">Nghiệm thu kết quả khắc phục</h3>
                  {incident.citizenVerified === true ? (
                    <span className="rounded-full bg-success/20 px-3 py-1 text-xs font-bold text-success">
                      Người dân đã xác nhận đạt
                    </span>
                  ) : incident.citizenVerified === false ? (
                    <span className="rounded-full bg-tertiary/20 px-3 py-1 text-xs font-bold text-tertiary">
                      Đã yêu cầu xử lý lại
                    </span>
                  ) : (
                    <span className="rounded-full bg-secondary/20 px-3 py-1 text-xs font-bold text-secondary">
                      Chờ người dân xác nhận
                    </span>
                  )}
                </div>

                {incident.resolutionNote ? (
                  <p className="mt-2 text-sm text-text-secondary">
                    Ghi chú từ đơn vị xử lý: <span className="text-foreground">{incident.resolutionNote}</span>
                  </p>
                ) : null}
                {incident.citizenVerificationNote ? (
                  <p className="mt-2 text-sm text-text-secondary">
                    Phản hồi nghiệm thu:{" "}
                    <span className="text-foreground">{incident.citizenVerificationNote}</span>
                  </p>
                ) : null}

                {canVerifyResolution && incident.citizenVerified !== true ? (
                  <div className="mt-4 space-y-3 border-t border-outline-variant/25 pt-4">
                    <textarea
                      rows={2}
                      className="w-full rounded-xl border border-outline-variant/35 bg-surface-high px-3 py-2 text-sm"
                      placeholder="Nhập nhận xét sau khi kiểm tra thực tế (không bắt buộc)..."
                      value={verifyNote}
                      onChange={(event) => setVerifyNote(event.target.value)}
                    />
                    <div className="flex flex-wrap gap-3">
                      <button
                        type="button"
                        disabled={verifying}
                        onClick={() => void handleVerifyResolution(true)}
                        className="rounded-xl bg-success px-4 py-2 text-sm font-semibold text-[#032116] transition hover:brightness-110 disabled:opacity-60"
                      >
                        {verifying ? "Đang gửi..." : "Xác nhận đã khắc phục"}
                      </button>
                      {(incident.reopenCount ?? 0) < 3 ? (
                        <button
                          type="button"
                          disabled={verifying}
                          onClick={() => void handleVerifyResolution(false)}
                          className="rounded-xl border border-tertiary/50 bg-[rgba(255,113,98,0.14)] px-4 py-2 text-sm font-semibold text-tertiary transition hover:bg-[rgba(255,113,98,0.22)] disabled:opacity-60"
                        >
                          Chưa đạt, mở lại
                        </button>
                      ) : (
                        <span className="text-xs text-text-secondary">
                          Đã chạm giới hạn mở lại tự động (3 lần). Vui lòng liên hệ quản trị viên để rà soát.
                        </span>
                      )}
                    </div>
                  </div>
                ) : null}
              </section>
            ) : null}

            <div className="mt-6 rounded-[1.75rem] border border-outline-variant/25 bg-[rgba(255,255,255,0.02)] p-4">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-outline-variant/20 px-2 pb-4 text-sm">
                <div className="flex items-center gap-2 text-foreground">
                  <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[rgba(133,173,255,0.24)] text-primary">
                    ↑
                  </span>
                  <span className="font-semibold">{formatCount(incident.votes, "lượt xác nhận")}</span>
                </div>
                <div className="text-text-secondary">{formatCount(incident.comments, "bình luận")}</div>
              </div>

              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <button
                  onClick={handleVote}
                  disabled={voting}
                  className="flex items-center justify-center gap-2 rounded-2xl border border-[rgba(133,173,255,0.28)] bg-[rgba(133,173,255,0.12)] px-4 py-3 font-semibold text-primary transition-transform hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-70"
                >
                  <span className="text-lg leading-none">↑</span>
                  <span>{voting ? "Đang ghi nhận..." : "Xác nhận sự cố"}</span>
                </button>
                <div className="flex items-center justify-center gap-2 rounded-2xl border border-[rgba(255,255,255,0.08)] bg-surface-high px-4 py-3 font-semibold text-text-secondary">
                  <span className="text-lg leading-none">💬</span>
                  <span>{formatCount(comments.length, "bình luận")}</span>
                </div>
              </div>
            </div>

            <section className="mt-6 rounded-[1.75rem] border border-outline-variant/20 bg-[linear-gradient(180deg,rgba(255,255,255,0.03),rgba(255,255,255,0.01))] p-5">
              <div className="flex items-center gap-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[rgba(254,203,0,0.18)] text-sm font-bold text-secondary">
                  {getInitials(session?.fullName ?? "Bạn")}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-foreground">Thảo luận cộng đồng</p>
                  <p className="text-xs text-text-secondary">
                    Gửi nội dung, biểu tượng hoặc nhiều ảnh thực tế tại hiện trường.
                  </p>
                </div>
              </div>

              <form className="mt-4 space-y-3" onSubmit={handleCommentSubmit}>
                {replyTarget ? (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-[1.2rem] border border-primary/20 bg-[rgba(133,173,255,0.1)] px-4 py-3 text-sm">
                    <span className="text-foreground">
                      Đang trả lời <strong>{replyTarget.authorName}</strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => setReplyTarget(null)}
                      className="rounded-full border border-primary/25 px-3 py-1 text-xs font-semibold text-primary"
                    >
                      Hủy trả lời
                    </button>
                  </div>
                ) : null}

                <textarea
                  rows={3}
                  className="w-full rounded-[1.5rem] border border-outline-variant/35 bg-surface-high px-4 py-3 text-sm leading-6 outline-none transition-colors focus:border-primary/60"
                  placeholder="Viết bình luận, cập nhật tình hình, xác nhận, hoặc đính kèm ảnh minh họa..."
                  value={commentBody}
                  onChange={(event) => setCommentBody(event.target.value)}
                />

                <div className="flex flex-wrap gap-2">
                  {quickCommentIcons.map((icon) => (
                    <button
                      key={icon}
                      type="button"
                      onClick={() => setCommentIcon((current) => (current === icon ? null : icon))}
                      className={`rounded-2xl border px-3 py-2 text-xl transition-colors ${
                        commentIcon === icon
                          ? "border-secondary/40 bg-[rgba(254,203,0,0.14)]"
                          : "border-outline-variant/20 bg-surface-high"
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
                    className="rounded-full border border-outline-variant/20 bg-surface-high px-4 py-2 text-sm font-semibold text-text-secondary"
                  >
                    Thêm ảnh
                  </button>
                  {commentImages.length > 0 ? (
                    <div className="flex flex-wrap gap-2">
                      {commentImages.map((image) => (
                        <span
                          key={`${image.name}-${image.size}`}
                          className="rounded-full bg-[rgba(133,173,255,0.12)] px-3 py-1 text-xs text-primary"
                        >
                          {image.name}
                        </span>
                      ))}
                    </div>
                  ) : null}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="text-xs text-text-secondary">
                    Lượt xác nhận, bình luận, trả lời và cảm xúc đều đang đồng bộ theo thời gian thực.
                  </p>
                  <button
                    type="submit"
                    disabled={submittingComment}
                    className="rounded-full bg-linear-to-r from-primary to-primary-dim px-5 py-3 text-sm font-bold text-[#00183f] transition-transform hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-70"
                  >
                    {submittingComment ? "Đang gửi..." : replyTarget ? "Gửi trả lời" : "Đăng bình luận"}
                  </button>
                </div>
              </form>
            </section>

            <section className="mt-6">
              <div className="mb-4 flex items-center justify-between gap-3">
                <h3 className="headline text-xl font-bold">Bình luận</h3>
                <p className="text-sm text-text-secondary">{formatCount(comments.length, "phản hồi")}</p>
              </div>

              <div className="space-y-4">
                {comments.length === 0 ? (
                  <div className="rounded-[1.5rem] border border-dashed border-outline-variant/35 bg-surface-high/40 px-5 py-6 text-sm text-text-secondary">
                    Chưa có bình luận nào. Hãy mở đầu cuộc thảo luận.
                  </div>
                ) : null}

                {commentTree.map((comment) => renderComment(comment))}
              </div>
            </section>
          </article>

          <aside className="space-y-5 lg:col-span-4">
            <article className="panel rounded-[2rem] p-5">
              <div className="flex items-center justify-between gap-3">
                <h3 className="headline text-xl font-bold">Tổng quan</h3>
                <span className="rounded-full bg-surface-high px-3 py-1 text-xs font-bold uppercase tracking-[0.16em] text-primary">
                  Trực tiếp
                </span>
              </div>

              <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-1">
                <div className="rounded-[1.4rem] bg-[rgba(133,173,255,0.12)] p-4">
                  <p className="text-xs uppercase tracking-[0.16em] text-primary">Xác nhận</p>
                  <p className="mt-2 text-2xl font-extrabold text-foreground">{incident.votes}</p>
                  <p className="mt-1 text-sm text-text-secondary">Mức độ quan tâm của cộng đồng</p>
                </div>
                <div className="rounded-[1.4rem] bg-[rgba(255,113,98,0.12)] p-4">
                  <p className="text-xs uppercase tracking-[0.16em] text-tertiary">Bình luận</p>
                  <p className="mt-2 text-2xl font-extrabold text-foreground">{incident.comments}</p>
                  <p className="mt-1 text-sm text-text-secondary">Trao đổi và cập nhật mới nhất</p>
                </div>
                {incident.slaDueAt ? (
                  <div className="rounded-[1.4rem] bg-[rgba(254,203,0,0.12)] p-4">
                    <p className="text-xs uppercase tracking-[0.16em] text-secondary">Cam kết xử lý (SLA)</p>
                    <p className="mt-2 text-base font-bold text-foreground">
                      {incident.slaStatus ? slaStatusLabels[incident.slaStatus] : "Đang theo dõi"}
                    </p>
                    <p className="mt-1 text-xs text-text-secondary">
                      Hạn chót: {new Date(incident.slaDueAt).toLocaleString("vi-VN")}
                    </p>
                    {slaCountdown ? (
                      <p className="mt-1 text-xs font-semibold text-secondary">{slaCountdown}</p>
                    ) : null}
                  </div>
                ) : null}
              </div>
            </article>

            <article className="panel rounded-[2rem] p-5">
              <h3 className="headline text-xl font-bold">Tiến trình xử lý</h3>
              <div className="mt-4 space-y-4">
                {history.length === 0 ? <p className="text-sm text-text-secondary">Chưa có lịch sử cập nhật.</p> : null}
                {history.map((entry, index) => (
                  <div key={entry.id} className="flex gap-3">
                    <div className="flex flex-col items-center">
                      <span className="mt-1 h-3 w-3 rounded-full bg-primary" />
                      {index < history.length - 1 ? <span className="mt-2 min-h-8 w-px bg-outline-variant/25" /> : null}
                    </div>
                    <div className="min-w-0 flex-1 rounded-[1.25rem] bg-surface-high px-4 py-3">
                      <p className="text-sm font-semibold text-foreground">
                        {statusLabels[entry.newStatus]}
                        {entry.changedByName ? ` - ${entry.changedByName}` : ""}
                      </p>
                      {entry.note ? <p className="mt-1 text-sm leading-6 text-text-secondary">{entry.note}</p> : null}
                      <p className="mt-2 text-xs text-text-secondary">{new Date(entry.createdAt).toLocaleString("vi-VN")}</p>
                    </div>
                  </div>
                ))}
              </div>
            </article>
          </aside>
        </section>
      )}

      {editOpen ? (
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
                  onClick={() => setEditOpen(false)}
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
