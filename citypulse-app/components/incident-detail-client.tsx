"use client";

import { ChangeEvent, FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { StatusPill } from "@/components/status-pill";
import { StudentShell } from "@/components/student-shell";
import {
  createIncidentComment,
  getIncident,
  getIncidentComments,
  getIncidentHistory,
  getMediaUrl,
  readAuthSession,
  setCommentReaction,
  subscribeIncidentEvents,
  voteForIncident,
  type Comment,
  type CommentReactionType,
  type Incident,
  type StatusHistoryEntry,
  type UiIncidentStatus,
} from "@/lib/api";

type IncidentDetailClientProps = {
  incidentId: string;
};

type CommentNode = Comment & {
  replies: CommentNode[];
};

const statusLabels: Record<UiIncidentStatus, string> = {
  reported: "Mới báo cáo",
  confirmed: "Đã xác nhận",
  in_progress: "Đang xử lý",
  resolved: "Đã xử lý",
  rejected: "Từ chối",
};

const severityLabels = {
  LOW: "Thấp",
  MEDIUM: "Trung bình",
  HIGH: "Cao",
  CRITICAL: "Khẩn cấp",
} as const;

const commentReactionOptions: Array<{
  type: CommentReactionType;
  icon: string;
  label: string;
}> = [
  { type: "LIKE", icon: "👍", label: "Thích" },
  { type: "LOVE", icon: "❤️", label: "Yêu thích" },
  { type: "CARE", icon: "🤝", label: "Đồng cảm" },
  { type: "HAHA", icon: "😄", label: "Haha" },
  { type: "WOW", icon: "😮", label: "Wow" },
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

    const stream = subscribeIncidentEvents((changedIncident) => {
      if (!active || changedIncident.id !== incidentId) {
        return;
      }

      setIncident(changedIncident);
      void Promise.all([getIncidentComments(incidentId, session?.token), getIncidentHistory(incidentId)])
        .then(([commentResponse, historyResponse]) => {
          if (!active) {
            return;
          }
          setComments(commentResponse);
          setHistory(historyResponse);
          setError(null);
        })
        .catch((streamError) => {
          if (!active) {
            return;
          }
          setError(streamError instanceof Error ? streamError.message : "Không thể đồng bộ dữ liệu sự cố.");
        });
    });

    return () => {
      active = false;
      stream.close();
    };
  }, [incidentId, session?.token]);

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
      setError("Bình luận cần có nội dung, icon hoặc ảnh đính kèm.");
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

  return (
    <StudentShell
      activeHref="/my-reports"
      title="Chi tiết sự cố"
      subtitle="Theo dõi một sự cố như đang xem bài đăng: có nội dung, hình ảnh, lượt xác nhận, bình luận và cập nhật xử lý theo thời gian thực."
    >
      {error ? (
        <section className="rounded-2xl border border-[rgba(255,113,98,0.35)] bg-[rgba(255,113,98,0.12)] px-4 py-3 text-sm text-foreground">
          {error}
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

                <div className="mt-3 flex flex-wrap gap-2 text-xs font-bold uppercase tracking-[0.16em] text-text-secondary">
                  <span className="rounded-full bg-surface-high px-3 py-1">{incident.category}</span>
                  <span className="rounded-full bg-surface-high px-3 py-1">{severityLabels[incident.severity]}</span>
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
              </div>
            </div>

            {incident.images.length > 0 ? (
              <div className="mt-5 grid gap-3 sm:grid-cols-2">
                {incident.images.map((image) => (
                  <div
                    key={image.id}
                    className="min-h-72 rounded-[1.75rem] border border-outline-variant/30 bg-cover bg-center shadow-[0_18px_50px_rgba(0,0,0,0.24)]"
                    style={{ backgroundImage: `url(${getMediaUrl(image.imageUrl)})` }}
                    aria-label={image.originalFilename ?? "Hình ảnh sự cố"}
                  />
                ))}
              </div>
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
                    Gửi text, icon hoặc nhiều ảnh như một luồng bình luận mạng xã hội thu nhỏ.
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
                      Hủy reply
                    </button>
                  </div>
                ) : null}

                <textarea
                  rows={3}
                  className="w-full rounded-[1.5rem] border border-outline-variant/35 bg-surface-high px-4 py-3 text-sm leading-6 outline-none transition-colors focus:border-primary/60"
                  placeholder="Viết bình luận, cập nhật tình hình, xác nhận, hoặc chỉ cần gửi icon/ảnh minh họa..."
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
                    Vote, bình luận, reply và cảm xúc đều đang đồng bộ realtime.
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
                <span className="rounded-full bg-surface-high px-3 py-1 text-xs font-bold uppercase tracking-[0.16em] text-text-secondary">
                  Live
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
    </StudentShell>
  );
}
