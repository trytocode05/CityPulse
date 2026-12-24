"use client";

import Link from "next/link";
import { ChangeEvent, FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Brand } from "@/components/brand";
import { IncidentMapSurface, type MapCoordinate, type MapTileStyle } from "@/components/incident-map-surface";
import { AnimatedHeading } from "@/components/landing/AnimatedHeading";
import { FadeIn } from "@/components/landing/FadeIn";
import { NotificationCenter } from "@/components/notification-center";
import { StatusPill } from "@/components/status-pill";
import {
  clearAuthSession,
  createIncidentComment,
  getHeatmapPoints,
  getMediaUrl,
  getIncidentComments,
  getIncidents,
  readAuthSession,
  reverseGeocode,
  setCommentReaction,
  subscribeIncidentStream,
  voteForIncident,
  type AuthSession,
  type Comment,
  type CommentReactionType,
  type HeatmapPoint,
  type Incident,
  type Severity,
  type UiIncidentStatus,
} from "@/lib/api";
import { categoryLabels, formatCategoryLabel, roleLabels, severityLabels, statusLabels } from "@/lib/site-data";

const HERO_VIDEO_URL =
  "https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/hf_20260403_050628_c4e32401-fab4-4a27-b7a8-6e9291cd5959.mp4";

const guestNavigation = [
  { label: "Sản phẩm", href: "/login" },
  { label: "Báo cáo", href: "/register" },
  { label: "Điều phối", href: "/login" },
  { label: "Tổng quan", href: "/login" },
];

const signedInNavigation = [
  { label: "Bản đồ", href: "/" },
  { label: "Báo cáo", href: "/report" },
  { label: "Báo cáo của tôi", href: "/my-reports" },
  { label: "Tổng quan", href: "/dashboard" },
  { label: "Hồ sơ", href: "/profile" },
];

const sidebarReactionOptions: Array<{ type: CommentReactionType; icon: string; label: string }> = [
  { type: "LIKE", icon: "👍", label: "Thích" },
  { type: "LOVE", icon: "❤️", label: "Yêu thích" },
  { type: "CARE", icon: "🤝", label: "Đồng cảm" },
  { type: "HAHA", icon: "😄", label: "Haha" },
];

const sidebarQuickIcons = ["📸", "⚠️", "💡", "👏"];

type HomeState = {
  ready: boolean;
  session: AuthSession | null;
  incidents: Incident[];
  loading: boolean;
  error: string | null;
  selectedIncidentId: string | null;
  selectionMode: "idle" | "auto" | "manual" | "dismissed";
  location: UserLocationState;
};

type UserLocationState = {
  status: "idle" | "requesting" | "granted" | "denied" | "unsupported" | "error";
  coordinate: MapCoordinate | null;
  city: string | null;
  label: string;
  error: string | null;
};

const DEFAULT_LOCATION_STATE: UserLocationState = {
  status: "idle",
  coordinate: null,
  city: null,
  label: "Đang xác định vị trí",
  error: null,
};

function getInitials(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean).slice(0, 2);
  return parts.length === 0 ? "CP" : parts.map((part) => part[0]?.toUpperCase() ?? "").join("");
}

function formatIncidentTime(createdAt: string): string {
  const date = new Date(createdAt);
  if (Number.isNaN(date.getTime())) {
    return "Vừa cập nhật";
  }

  return new Intl.DateTimeFormat("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

function formatTimeAgo(createdAt: string): string {
  const date = new Date(createdAt);
  const diffMs = Date.now() - date.getTime();
  if (Number.isNaN(diffMs) || diffMs < 0) {
    return "Vừa xong";
  }

  const minutes = Math.floor(diffMs / 60_000);
  if (minutes < 1) {
    return "Vừa xong";
  }
  if (minutes < 60) {
    return `${minutes} phút trước`;
  }

  const hours = Math.floor(minutes / 60);
  if (hours < 24) {
    return `${hours} giờ trước`;
  }

  const days = Math.floor(hours / 24);
  return `${days} ngày trước`;
}

function getPositionFromBrowser(): Promise<GeolocationPosition> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error("Trình duyệt này không hỗ trợ định vị."));
      return;
    }

    navigator.geolocation.getCurrentPosition(resolve, reject, {
      enableHighAccuracy: true,
      maximumAge: 60_000,
      timeout: 12_000,
    });
  });
}

async function reverseGeocodeCity(coordinate: MapCoordinate): Promise<string | null> {
  try {
    const result = await reverseGeocode(coordinate.latitude, coordinate.longitude);
    return result.district?.trim() || result.displayName?.trim() || null;
  } catch {
    return null;
  }
}

function getDistanceKm(origin: MapCoordinate, destination: MapCoordinate): number {
  const earthRadiusKm = 6371;
  const latitudeDistance = ((destination.latitude - origin.latitude) * Math.PI) / 180;
  const longitudeDistance = ((destination.longitude - origin.longitude) * Math.PI) / 180;
  const originLatitude = (origin.latitude * Math.PI) / 180;
  const destinationLatitude = (destination.latitude * Math.PI) / 180;
  const halfChord =
    Math.sin(latitudeDistance / 2) ** 2 +
    Math.cos(originLatitude) * Math.cos(destinationLatitude) * Math.sin(longitudeDistance / 2) ** 2;

  return earthRadiusKm * 2 * Math.atan2(Math.sqrt(halfChord), Math.sqrt(1 - halfChord));
}

function getReactionLabel(incident: Incident): string {
  if (incident.severity === "CRITICAL") {
    return "Cần phản hồi gấp";
  }
  if (incident.severity === "HIGH") {
    return "Được cộng đồng quan tâm";
  }
  if (incident.comments > incident.votes) {
    return "Đang có nhiều thảo luận";
  }
  return "Bài đăng sự cố đang hoạt động";
}

function findNearestIncident(incidents: Incident[], coordinate: MapCoordinate | null): Incident | null {
  if (incidents.length === 0) {
    return null;
  }

  const openIncidents = incidents.filter((incident) => incident.status !== "resolved" && incident.status !== "rejected");
  const candidates = openIncidents.length > 0 ? openIncidents : incidents;

  if (!coordinate) {
    return candidates[0] ?? null;
  }

  return [...candidates].sort((left, right) => {
    const leftDistance = getDistanceKm(coordinate, { latitude: left.latitude, longitude: left.longitude });
    const rightDistance = getDistanceKm(coordinate, { latitude: right.latitude, longitude: right.longitude });

    if (leftDistance !== rightDistance) {
      return leftDistance - rightDistance;
    }

    return new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime();
  })[0] ?? null;
}

function GuestLanding() {
  return (
    <main className="bg-black text-white">
      <section className="relative min-h-screen overflow-hidden">
        <video className="absolute inset-0 h-full w-full object-cover" autoPlay loop muted playsInline aria-hidden="true">
          <source src={HERO_VIDEO_URL} type="video/mp4" />
        </video>

        <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(6,10,16,0.06),rgba(6,10,16,0.16)_42%,rgba(6,10,16,0.42)_100%)]" />

        <div className="relative z-10 flex min-h-screen flex-col">
          <header className="px-6 pt-6 md:px-12 lg:px-16">
            <div className="liquid-glass flex items-center justify-between rounded-xl px-4 py-2">
              <div className="relative z-10">
                <Brand />
              </div>

              <nav className="relative z-10 hidden items-center gap-8 text-sm text-white/80 md:flex">
                {guestNavigation.map((item) => (
                  <Link key={item.label} href={item.href} className="transition hover:text-gray-300">
                    {item.label}
                  </Link>
                ))}
              </nav>

              <Link
                href="/login"
                className="relative z-10 rounded-lg bg-primary px-6 py-2 text-sm font-semibold text-[#04152d] transition hover:brightness-110"
              >
                Đăng nhập
              </Link>
            </div>
          </header>

          <div className="flex-1 px-6 pb-12 md:px-12 lg:flex lg:flex-col lg:justify-end lg:px-16 lg:pb-16">
            <div className="lg:grid lg:grid-cols-2 lg:items-end">
              <div className="max-w-4xl pt-24 lg:pt-0">
                <FadeIn delay={150} duration={900}>
                  <div className="inline-flex items-center gap-3 rounded-full border border-white/18 bg-[rgba(255,255,255,0.12)] px-4 py-2 backdrop-blur">
                    <span className="h-2.5 w-2.5 rounded-full bg-secondary" />
                    <span className="text-sm font-medium text-white/82">
                      Dòng báo cáo đô thị cho người dân và đội vận hành
                    </span>
                  </div>
                </FadeIn>

                <AnimatedHeading
                  text={"Báo cáo nhanh hơn\nXử lý rõ ràng hơn"}
                  className="mt-4 text-[1.6rem] font-medium leading-[1.08] md:text-[2.15rem] lg:text-[2.7rem]"
                  initialDelay={200}
                  charDelay={30}
                />

                <FadeIn delay={800} duration={1000}>
                  <p className="mb-4 mt-3 max-w-lg text-sm leading-6 text-gray-300/88 md:text-[0.95rem]">
                    Một bản đồ chung để người dân báo cáo và đội vận hành xử lý rõ ràng hơn.
                  </p>
                </FadeIn>

                <FadeIn delay={1200} duration={1000}>
                  <div className="flex flex-wrap gap-3">
                    <Link
                      href="/login"
                      className="relative z-10 inline-flex items-center justify-center rounded-lg bg-primary px-5 py-2 text-sm font-semibold text-[#04152d] transition hover:brightness-110"
                    >
                      Vào hệ thống
                    </Link>
                    <Link
                      href="/register"
                      className="rounded-lg border border-primary/35 bg-[rgba(8,13,22,0.7)] px-5 py-2 text-sm font-medium text-white transition hover:border-primary hover:bg-primary/12"
                    >
                      Tạo tài khoản mới
                    </Link>
                  </div>
                </FadeIn>
              </div>

              <div className="mt-8 flex items-end justify-start lg:mt-0 lg:justify-end">
                <FadeIn delay={1400} duration={1000}>
                  <div className="liquid-glass rounded-xl border border-white/20 px-6 py-3">
                    <p className="text-lg font-light md:text-xl lg:text-2xl">Báo cáo • Điều phối • Xử lý</p>
                  </div>
                </FadeIn>
              </div>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}

function IncidentPostSidebar({
  incident,
  session,
  isNearestSuggestion,
}: {
  incident: Incident;
  session: AuthSession;
  isNearestSuggestion: boolean;
}) {
  const [comments, setComments] = useState<Comment[]>([]);
  const [commentBody, setCommentBody] = useState("");
  const [commentIcon, setCommentIcon] = useState<string | null>(null);
  const [commentImages, setCommentImages] = useState<File[]>([]);
  const [loadingComments, setLoadingComments] = useState(true);
  const [submittingComment, setSubmittingComment] = useState(false);
  const [voting, setVoting] = useState(false);
  const [reactingCommentId, setReactingCommentId] = useState<string | null>(null);
  const [inlineError, setInlineError] = useState<string | null>(null);
  const [localVotes, setLocalVotes] = useState(incident.votes);
  const [localStatus, setLocalStatus] = useState(incident.status);
  const imageInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setLocalVotes(incident.votes);
    setLocalStatus(incident.status);
  }, [incident.status, incident.votes, incident.id]);

  useEffect(() => {
    let active = true;
    setLoadingComments(true);

    void getIncidentComments(incident.id, session.token)
      .then((response) => {
        if (!active) {
          return;
        }
        setComments(response);
        setInlineError(null);
      })
      .catch((error) => {
        if (!active) {
          return;
        }
        setInlineError(error instanceof Error ? error.message : "Không thể tải bình luận.");
      })
      .finally(() => {
        if (active) {
          setLoadingComments(false);
        }
      });

    return () => {
      active = false;
    };
  }, [incident.id, incident.comments, session.token]);

  async function handleVote(): Promise<void> {
    try {
      setVoting(true);
      const result = await voteForIncident(incident.id, session.token);
      setLocalVotes(result.votes);
      setLocalStatus(result.status);
      setInlineError(null);
    } catch (voteError) {
      setInlineError(voteError instanceof Error ? voteError.message : "Không thể ghi nhận lượt quan tâm.");
    } finally {
      setVoting(false);
    }
  }

  async function handleCommentSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (!commentBody.trim() && !commentIcon && commentImages.length === 0) {
      setInlineError("Bình luận cần có nội dung, icon hoặc ảnh.");
      return;
    }

    try {
      setSubmittingComment(true);
      const comment = await createIncidentComment(
        incident.id,
        {
          body: commentBody.trim(),
          icon: commentIcon,
          images: commentImages,
        },
        session.token,
      );
      setComments((current) => [...current, comment]);
      setCommentBody("");
      setCommentIcon(null);
      setCommentImages([]);
      if (imageInputRef.current) {
        imageInputRef.current.value = "";
      }
      setInlineError(null);
    } catch (commentError) {
      setInlineError(commentError instanceof Error ? commentError.message : "Không thể gửi bình luận.");
    } finally {
      setSubmittingComment(false);
    }
  }

  async function handleReaction(commentId: string, reactionType: CommentReactionType): Promise<void> {
    try {
      setReactingCommentId(commentId);
      const reactions = await setCommentReaction(incident.id, commentId, reactionType, session.token);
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
      setInlineError(null);
    } catch (reactionError) {
      setInlineError(reactionError instanceof Error ? reactionError.message : "Không thể thả cảm xúc.");
    } finally {
      setReactingCommentId(null);
    }
  }

  function handleImageSelection(event: ChangeEvent<HTMLInputElement>): void {
    setCommentImages(Array.from(event.target.files ?? []));
  }

  return (
    <aside
      data-incident-sidebar="true"
      className="rounded-[30px] border border-white/10 bg-[linear-gradient(180deg,#0f141c,#0a0e13)] p-5 shadow-[0_20px_50px_rgba(0,0,0,0.28)] xl:sticky xl:top-24"
    >
      <div className="flex items-start gap-3">
        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[linear-gradient(135deg,rgba(133,173,255,0.9),rgba(254,203,0,0.82))] text-sm font-extrabold text-[#08111f]">
          {getInitials(incident.reporterName)}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-white">{incident.reporterName}</p>
              <p className="mt-1 text-xs text-white/52">
                {formatIncidentTime(incident.createdAt)} • {incident.district}
              </p>
            </div>
            <StatusPill tone={localStatus}>{statusLabels[localStatus]}</StatusPill>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <span className="rounded-full border border-white/10 bg-white/[0.05] px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.08em] text-white/72">
              {formatCategoryLabel(incident.category)}
            </span>
            <span className="rounded-full border border-white/10 bg-white/[0.05] px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.08em] text-white/72">
              {severityLabels[incident.severity]}
            </span>
            {isNearestSuggestion ? (
              <span className="rounded-full border border-[rgba(133,173,255,0.35)] bg-[rgba(133,173,255,0.14)] px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.08em] text-[#cde1ff]">
                Gần bạn nhất
              </span>
            ) : null}
          </div>
        </div>
      </div>

      <h2 className="mt-5 text-2xl font-bold text-white">{incident.title}</h2>
      <p className="mt-3 text-sm leading-7 text-white/74">{incident.description}</p>

      <div className="mt-5 rounded-[24px] border border-white/10 bg-white/[0.04] p-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-sm font-medium text-white/84">
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[rgba(133,173,255,0.2)] text-base">
              👍
            </span>
            <span>{getReactionLabel(incident)}</span>
          </div>
          <span className="text-xs uppercase tracking-[0.12em] text-white/42">Bài đăng sự cố</span>
        </div>

        <div className="mt-4 flex items-center justify-between border-t border-white/10 pt-4 text-sm text-white/62">
          <span>{localVotes} lượt quan tâm</span>
          <span>{comments.length} bình luận</span>
        </div>

        <div className="mt-4 grid grid-cols-3 gap-2">
          <div className="rounded-2xl border border-white/10 bg-white/[0.04] px-3 py-3 text-center">
            <p className="text-[11px] uppercase tracking-[0.12em] text-white/42">Quan tâm</p>
            <p className="mt-1 text-base font-semibold text-white">{localVotes}</p>
          </div>
          <div className="rounded-2xl border border-white/10 bg-white/[0.04] px-3 py-3 text-center">
            <p className="text-[11px] uppercase tracking-[0.12em] text-white/42">Bình luận</p>
            <p className="mt-1 text-base font-semibold text-white">{comments.length}</p>
          </div>
          <div className="rounded-2xl border border-white/10 bg-white/[0.04] px-3 py-3 text-center">
            <p className="text-[11px] uppercase tracking-[0.12em] text-white/42">Trạng thái</p>
            <p className="mt-1 text-sm font-semibold text-white">{statusLabels[localStatus]}</p>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-3 gap-2">
          <button
            type="button"
            onClick={() => void handleVote()}
            disabled={voting}
            className="rounded-2xl border border-white/10 bg-white/[0.04] px-3 py-2 text-xs font-semibold text-white/82 transition hover:bg-white/[0.08] disabled:cursor-not-allowed disabled:opacity-70"
          >
            {voting ? "Đang ghi nhận..." : "👍 Quan tâm"}
          </button>
          <button
            type="button"
            onClick={() => {
              const field = document.getElementById(`comment-box-${incident.id}`);
              field?.focus();
            }}
            className="rounded-2xl border border-white/10 bg-white/[0.04] px-3 py-2 text-xs font-semibold text-white/82 transition hover:bg-white/[0.08]"
          >
            💬 Bình luận
          </button>
          <Link
            href={`/incidents/${incident.id}`}
            className="rounded-2xl border border-white/10 bg-white/[0.04] px-3 py-2 text-center text-xs font-semibold text-white/82 transition hover:bg-white/[0.08]"
          >
            Xem đầy đủ
          </Link>
        </div>
      </div>

      <div className="mt-5 rounded-[24px] border border-white/10 bg-white/[0.03] p-4">
        <p className="text-xs font-semibold uppercase tracking-[0.12em] text-white/42">Địa chỉ</p>
        <p className="mt-2 text-sm leading-6 text-white/74">{incident.address}</p>
      </div>

      <div className="mt-5 rounded-[24px] border border-white/10 bg-white/[0.03] p-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-sm font-semibold text-white">Bình luận mới nhất</p>
            <p className="mt-1 text-xs text-white/48">Trao đổi trực tiếp ngay trên bài đăng này.</p>
          </div>
          <span className="rounded-full bg-white/[0.05] px-3 py-1 text-xs font-semibold text-white/62">
            {comments.length}
          </span>
        </div>

        <form className="mt-4 space-y-3" onSubmit={handleCommentSubmit}>
          <textarea
            id={`comment-box-${incident.id}`}
            rows={3}
            value={commentBody}
            onChange={(event) => setCommentBody(event.target.value)}
            placeholder="Viết bình luận chia sẻ tình hình thực tế..."
            className="w-full rounded-[20px] border border-white/10 bg-[#0b1016] px-4 py-3 text-sm leading-6 text-white outline-none transition focus:border-primary/60"
          />
          <div className="flex flex-wrap gap-2">
            {sidebarQuickIcons.map((icon) => (
              <button
                key={icon}
                type="button"
                onClick={() => setCommentIcon((current) => (current === icon ? null : icon))}
                className={`rounded-2xl border px-3 py-2 text-lg transition ${
                  commentIcon === icon
                    ? "border-primary/50 bg-[rgba(133,173,255,0.14)]"
                    : "border-white/10 bg-white/[0.04]"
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
              className="rounded-full border border-white/10 bg-white/[0.04] px-4 py-2 text-xs font-semibold text-white/82 transition hover:bg-white/[0.08]"
            >
              Thêm ảnh
            </button>
            {commentImages.length > 0 ? (
              <span className="text-xs text-white/55">{commentImages.length} ảnh đã chọn</span>
            ) : null}
            <Link
              href={`/incidents/${incident.id}`}
              className="rounded-full border border-primary/25 bg-[rgba(133,173,255,0.08)] px-4 py-2 text-xs font-semibold text-[#cde1ff]"
            >
              Mở trang phản hồi đầy đủ
            </Link>
          </div>
          <div className="flex items-center justify-between gap-3">
            <p className="text-xs text-white/45">Bình luận mới sẽ tự đồng bộ cho những người đang xem sự cố này.</p>
            <button
              type="submit"
              disabled={submittingComment}
              className="rounded-full bg-primary px-4 py-2 text-sm font-semibold text-[#04152d] transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-70"
            >
              {submittingComment ? "Đang gửi..." : "Đăng bình luận"}
            </button>
          </div>
        </form>

        {inlineError ? (
          <div className="mt-3 rounded-2xl border border-[rgba(255,113,98,0.35)] bg-[rgba(255,113,98,0.12)] px-3 py-2 text-sm text-white">
            {inlineError}
          </div>
        ) : null}

        <div className="mt-4 space-y-3">
          {loadingComments ? <p className="text-sm text-white/52">Đang tải bình luận...</p> : null}
          {!loadingComments && comments.length === 0 ? (
            <div className="rounded-[18px] border border-dashed border-white/10 bg-white/[0.02] px-4 py-4 text-sm text-white/55">
              Chưa có bình luận nào. Hãy là người mở đầu cuộc thảo luận.
            </div>
          ) : null}

          {comments.slice(-3).reverse().map((comment) => (
            <div key={comment.id} className="rounded-[18px] border border-white/10 bg-[#0b1016] px-4 py-3">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-white">{comment.authorName}</p>
                  {comment.parentCommentId ? (
                    <p className="mt-1 text-[11px] uppercase tracking-[0.08em] text-[#cde1ff]">Có trả lời</p>
                  ) : null}
                </div>
                <p className="text-xs text-white/42">{formatTimeAgo(comment.createdAt)}</p>
              </div>
              {comment.body ? <p className="mt-2 text-sm leading-6 text-white/72">{comment.body}</p> : null}
              {comment.attachments.length > 0 ? (
                <div className="mt-3 flex flex-wrap gap-2">
                  {comment.attachments.map((attachment) =>
                    attachment.type === "ICON" ? (
                      <span
                        key={attachment.id}
                        className="inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-[rgba(254,203,0,0.12)] text-2xl"
                      >
                        {attachment.icon}
                      </span>
                    ) : attachment.mediaUrl ? (
                      <div
                        key={attachment.id}
                        className="h-20 w-20 rounded-2xl border border-white/10 bg-cover bg-center"
                        style={{ backgroundImage: `url(${getMediaUrl(attachment.mediaUrl)})` }}
                      />
                    ) : null,
                  )}
                </div>
              ) : null}
              <div className="mt-3 flex flex-wrap items-center gap-2">
                {sidebarReactionOptions.map((option) => {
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
                          ? "border-primary/45 bg-[rgba(133,173,255,0.14)] text-[#cde1ff]"
                          : "border-white/10 bg-white/[0.04] text-white/72 hover:bg-white/[0.08]"
                      }`}
                    >
                      {option.icon} {reaction?.count ?? 0}
                    </button>
                  );
                })}
                <Link
                  href={`/incidents/${incident.id}`}
                  className="rounded-full border border-white/10 px-3 py-1 text-xs font-semibold text-white/62 hover:bg-white/[0.06]"
                >
                  Trả lời
                </Link>
              </div>
            </div>
          ))}
        </div>
      </div>
    </aside>
  );
}

function SignedInHome({
  session,
  incidents,
  allIncidentsCount,
  heatmapPoints,
  showHeatmap,
  onToggleHeatmap,
  tileStyle,
  onTileStyleChange,
  statusFilter,
  onStatusFilterChange,
  categoryFilter,
  onCategoryFilterChange,
  severityFilter,
  onSeverityFilterChange,
  error,
  location = DEFAULT_LOCATION_STATE,
  selectedIncidentId,
  onSelectIncident,
  onVoteIncident,
  onCommentIncident,
  onRequestLocation,
}: {
  session: AuthSession;
  incidents: Incident[];
  allIncidentsCount: number;
  heatmapPoints: HeatmapPoint[];
  showHeatmap: boolean;
  onToggleHeatmap: () => void;
  tileStyle: MapTileStyle;
  onTileStyleChange: (style: MapTileStyle) => void;
  statusFilter: "ALL" | UiIncidentStatus;
  onStatusFilterChange: (status: "ALL" | UiIncidentStatus) => void;
  categoryFilter: string;
  onCategoryFilterChange: (category: string) => void;
  severityFilter: "ALL" | Severity;
  onSeverityFilterChange: (severity: "ALL" | Severity) => void;
  error: string | null;
  location: UserLocationState;
  selectedIncidentId: string | null;
  onSelectIncident: (incidentId: string | null) => void;
  onVoteIncident: (incidentId: string) => void;
  onCommentIncident: (incidentId: string) => void;
  onRequestLocation: () => void;
}) {
  const nearestIncident = useMemo(() => findNearestIncident(incidents, location.coordinate), [incidents, location.coordinate]);
  const selectedIncident = incidents.find((incident) => incident.id === selectedIncidentId) ?? null;
  const selectedIncidentIsNearest = selectedIncident?.id === nearestIncident?.id;

  const activeCount = incidents.filter((incident) => incident.status !== "resolved").length;
  const criticalCount = incidents.filter((incident) => incident.severity === "CRITICAL").length;
  const nearbyCount = location.coordinate
    ? incidents.filter((incident) =>
        getDistanceKm(location.coordinate as MapCoordinate, {
          latitude: incident.latitude,
          longitude: incident.longitude,
        }) <= 30,
      ).length
    : incidents.length;

  const locationLabel =
    location.status === "granted"
      ? location.city ?? "Vị trí của bạn"
      : location.status === "requesting"
        ? "Đang xin quyền vị trí"
        : "Cần cấp quyền vị trí";

  function handleSignOut(): void {
    clearAuthSession();
    window.location.assign("/");
  }

  return (
    <main className="min-h-screen bg-[#05070a] text-white">
      <header className="sticky top-0 z-40 border-b border-white/10 bg-[rgba(5,7,10,0.78)] backdrop-blur-xl">
        <div className="mx-auto flex max-w-[1600px] items-center justify-between gap-4 px-5 py-4 lg:px-8">
          <Brand compact />

          <nav className="hidden items-center gap-6 md:flex">
            {signedInNavigation.map((item) => (
              <Link key={item.href} href={item.href} className="text-sm font-medium text-white/68 transition hover:text-white">
                {item.label}
              </Link>
            ))}
            {(session.role === "ADMIN" || session.role === "MODERATOR" || session.role === "OFFICIAL") && (
              <Link href="/admin" className="text-sm font-medium text-white/68 transition hover:text-white">
                Vận hành
              </Link>
            )}
          </nav>

          <div className="flex items-center gap-3">
            <NotificationCenter />
            <Link
              href="/report"
              className="rounded-full bg-primary px-4 py-2 text-sm font-semibold text-[#04152d] transition hover:brightness-110"
            >
              Tạo báo cáo
            </Link>
            <button
              type="button"
              onClick={handleSignOut}
              className="hidden rounded-full border border-white/12 bg-white/[0.03] px-4 py-2 text-sm text-white/82 transition hover:border-white/25 sm:inline-flex"
            >
              Đăng xuất
            </button>
            <Link href="/profile" className="flex items-center gap-2.5" title="Hồ sơ cá nhân">
              <div className="hidden text-right sm:block">
                <p className="text-sm font-semibold text-white">{session.fullName}</p>
                <p className="text-[11px] uppercase tracking-[0.08em] text-white/55">
                  {roleLabels[session.role] ?? session.role}
                </p>
              </div>
              <div className="flex h-11 w-11 items-center justify-center rounded-full border border-white/15 bg-white/[0.04] text-sm font-semibold text-white transition hover:border-primary/60">
                {getInitials(session.fullName)}
              </div>
            </Link>
          </div>
        </div>
        <nav className="flex gap-2 overflow-x-auto border-t border-white/10 px-5 py-2 md:hidden">
          {signedInNavigation.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="shrink-0 rounded-full border border-white/15 px-3 py-1 text-xs font-medium text-white/78"
            >
              {item.label}
            </Link>
          ))}
          {(session.role === "ADMIN" || session.role === "MODERATOR" || session.role === "OFFICIAL") && (
            <Link
              href="/admin"
              className="shrink-0 rounded-full border border-primary/40 bg-primary/15 px-3 py-1 text-xs font-semibold text-primary"
            >
              Vận hành
            </Link>
          )}
        </nav>
      </header>

      <div className="mx-auto max-w-[1600px] px-5 py-5 lg:px-8">
        <section className="grid gap-4 md:grid-cols-[minmax(0,1.1fr)_minmax(280px,0.9fr)]">
          <article className="rounded-[30px] border border-white/10 bg-[linear-gradient(135deg,#0b1017,#0e1622_48%,#0a0d12)] p-6">
            <p className="eyebrow text-white/56">Bản đồ vận hành</p>
            <h1 className="mt-3 text-3xl font-bold leading-tight">
              {location.status === "granted"
                ? `Bản đồ sự cố đang hiển thị quanh ${location.city ?? "khu vực của bạn"}.`
                : "Hãy cấp quyền vị trí để ưu tiên sự cố quanh bạn."}
            </h1>
            <p className="mt-3 max-w-2xl text-sm leading-7 text-white/68">
              CityPulse dùng vị trí của bạn để ưu tiên các điểm sự cố gần nhất, giúp việc phản hồi và theo dõi thực tế hơn theo từng khu vực.
            </p>
            {location.status !== "granted" ? (
              <button
                type="button"
                onClick={onRequestLocation}
                disabled={location.status === "requesting"}
                className="mt-5 rounded-full bg-white px-4 py-2 text-sm font-semibold text-black transition hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-70"
              >
                {location.status === "requesting" ? "Đang xin quyền..." : "Dùng vị trí của tôi"}
              </button>
            ) : null}
            {location.error ? <p className="mt-3 text-sm text-[#ffb4ad]">{location.error}</p> : null}
          </article>

          <div className="grid gap-4 sm:grid-cols-3 md:grid-cols-1">
            {[
              ["Đang mở", String(activeCount)],
              ["Khẩn cấp", String(criticalCount)],
              ["Gần bạn", String(nearbyCount)],
            ].map(([label, value]) => (
              <article key={label} className="rounded-[24px] border border-white/10 bg-white/[0.03] px-5 py-4">
                <p className="text-xs font-semibold uppercase tracking-[0.08em] text-white/50">{label}</p>
                <p className="mt-2 text-2xl font-bold">{value}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-[24px] border border-white/10 bg-white/[0.03] px-4 py-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <select
              aria-label="Lọc theo trạng thái"
              value={statusFilter}
              onChange={(event) => onStatusFilterChange(event.target.value as "ALL" | UiIncidentStatus)}
              className="rounded-xl border border-white/12 bg-[#0b1016] px-3 py-2 text-xs font-medium text-white outline-none focus:border-primary/60"
            >
              <option value="ALL">Tất cả trạng thái</option>
              {(Object.keys(statusLabels) as UiIncidentStatus[]).map((status) => (
                <option key={status} value={status}>
                  {statusLabels[status]}
                </option>
              ))}
            </select>

            <select
              aria-label="Lọc theo nhóm sự cố"
              value={categoryFilter}
              onChange={(event) => onCategoryFilterChange(event.target.value)}
              className="rounded-xl border border-white/12 bg-[#0b1016] px-3 py-2 text-xs font-medium text-white outline-none focus:border-primary/60"
            >
              <option value="ALL">Tất cả loại sự cố</option>
              {Object.entries(categoryLabels).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>

            <select
              aria-label="Lọc theo mức độ"
              value={severityFilter}
              onChange={(event) => onSeverityFilterChange(event.target.value as "ALL" | Severity)}
              className="rounded-xl border border-white/12 bg-[#0b1016] px-3 py-2 text-xs font-medium text-white outline-none focus:border-primary/60"
            >
              <option value="ALL">Tất cả mức độ</option>
              {(Object.keys(severityLabels) as Severity[]).map((severity) => (
                <option key={severity} value={severity}>
                  {severityLabels[severity]}
                </option>
              ))}
            </select>

            {(statusFilter !== "ALL" || categoryFilter !== "ALL" || severityFilter !== "ALL") && (
              <button
                type="button"
                onClick={() => {
                  onStatusFilterChange("ALL");
                  onCategoryFilterChange("ALL");
                  onSeverityFilterChange("ALL");
                }}
                className="rounded-xl border border-white/12 px-3 py-2 text-xs text-white/70 hover:text-white"
              >
                Xóa bộ lọc
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <span className="text-xs text-white/55">
              Hiển thị {incidents.length} / {allIncidentsCount} sự cố
            </span>
            <button
              type="button"
              onClick={onToggleHeatmap}
              className={`rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                showHeatmap
                  ? "border-tertiary/60 bg-[rgba(255,113,98,0.18)] text-[#ffd7d1]"
                  : "border-white/12 bg-[#0b1016] text-white/80 hover:border-primary/60"
              }`}
            >
              {showHeatmap ? "Ẩn bản đồ nhiệt" : "Hiện bản đồ nhiệt"}
            </button>
          </div>
        </section>

        {error ? (
          <div className="mt-4 rounded-2xl border border-[#ff5f57]/35 bg-[#ff5f57]/10 px-4 py-3 text-sm text-white">
            {error}
          </div>
        ) : null}

        <div className={`mt-5 grid gap-5 ${selectedIncident ? "xl:grid-cols-[minmax(0,1.55fr)_420px]" : "grid-cols-1"}`}>
          <section>
            <IncidentMapSurface
              incidents={incidents}
              heatmapPoints={heatmapPoints}
              showHeatmap={showHeatmap}
              tileStyle={tileStyle}
              onTileStyleChange={onTileStyleChange}
              center={location.coordinate}
              userLocation={location.coordinate}
              cityLabel={locationLabel}
              selectedIncidentId={selectedIncidentId}
              onSelectIncident={onSelectIncident}
              onVoteIncident={onVoteIncident}
              onCommentIncident={onCommentIncident}
            />
          </section>

          {selectedIncident ? (
            <IncidentPostSidebar
              incident={selectedIncident}
              session={session}
              isNearestSuggestion={selectedIncidentIsNearest}
            />
          ) : null}
        </div>
      </div>
    </main>
  );
}

export default function HomePage() {
  const [state, setState] = useState<HomeState>({
    ready: false,
    session: null,
    incidents: [],
    loading: false,
    error: null,
    selectedIncidentId: null,
    selectionMode: "idle",
    location: DEFAULT_LOCATION_STATE,
  });
  const [heatmapPoints, setHeatmapPoints] = useState<HeatmapPoint[]>([]);
  const [showHeatmap, setShowHeatmap] = useState(false);
  const [tileStyle, setTileStyle] = useState<MapTileStyle>("osm");
  const [statusFilter, setStatusFilter] = useState<"ALL" | UiIncidentStatus>("ALL");
  const [categoryFilter, setCategoryFilter] = useState("ALL");
  const [severityFilter, setSeverityFilter] = useState<"ALL" | Severity>("ALL");

  const requestUserLocation = useCallback(async (): Promise<void> => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setState((current) => ({
        ...current,
        location: {
          status: "unsupported",
          coordinate: null,
          city: null,
          label: "Không thể định vị",
          error: "Trình duyệt này không hỗ trợ truy cập vị trí.",
        },
      }));
      return;
    }

    setState((current) => ({
      ...current,
      location: {
        ...current.location,
        status: "requesting",
        label: "Đang xin quyền vị trí",
        error: null,
      },
    }));

    try {
      const position = await getPositionFromBrowser();
      const coordinate = {
        latitude: position.coords.latitude,
        longitude: position.coords.longitude,
      };
      const city = await reverseGeocodeCity(coordinate);

      setState((current) => ({
        ...current,
        location: {
          status: "granted",
          coordinate,
          city,
          label: city ?? "Vị trí của bạn",
          error: null,
        },
      }));
    } catch (error) {
      const locationError = error as { code?: number; message?: string };
      const denied = locationError.code === 1;

      setState((current) => ({
        ...current,
        location: {
          status: denied ? "denied" : "error",
          coordinate: null,
          city: null,
          label: denied ? "Đã từ chối quyền vị trí" : "Không thể định vị",
          error: denied
            ? "Bạn đã từ chối quyền vị trí. Hãy cấp lại quyền trên thanh địa chỉ của trình duyệt."
            : locationError.message ?? "Không thể xác định vị trí của bạn lúc này.",
        },
      }));
    }
  }, []);

  useEffect(() => {
    const session = readAuthSession();
    if (!session) {
      setState({
        ready: true,
        session: null,
        incidents: [],
        loading: false,
        error: null,
        selectedIncidentId: null,
        selectionMode: "idle",
        location: DEFAULT_LOCATION_STATE,
      });
      return;
    }

    let active = true;
      setState((current) => ({
        ...current,
        ready: true,
        session,
        loading: true,
      error: null,
    }));

    void requestUserLocation();

    async function loadIncidents(): Promise<void> {
      try {
        const [response, heatmap] = await Promise.all([
          getIncidents(),
          getHeatmapPoints().catch(() => [] as HeatmapPoint[]),
        ]);
        if (!active) {
          return;
        }

        setHeatmapPoints(heatmap);
        setState((current) => ({
          ...current,
          incidents: response,
          loading: false,
          error: null,
        }));
      } catch (loadError) {
        if (!active) {
          return;
        }

        setState((current) => ({
          ...current,
          incidents: [],
          loading: false,
          error: loadError instanceof Error ? loadError.message : "Không thể tải danh sách sự cố thời gian thực.",
        }));
      }
    }

    void loadIncidents();
    const stream = subscribeIncidentStream({
      onIncidentChanged: (incident) => {
        if (!active) {
          return;
        }
        setState((current) => {
          const exists = current.incidents.some((item) => item.id === incident.id);
          return {
            ...current,
            incidents: exists
              ? current.incidents.map((item) => (item.id === incident.id ? incident : item))
              : [incident, ...current.incidents],
          };
        });
      },
      onIncidentDeleted: (deletedId) => {
        if (!active) {
          return;
        }
        setState((current) => ({
          ...current,
          incidents: current.incidents.filter((item) => item.id !== deletedId),
        }));
      },
      onVoteUpdated: (payload) => {
        if (!active) {
          return;
        }
        setState((current) => ({
          ...current,
          incidents: current.incidents.map((item) =>
            item.id === payload.incidentId
              ? {
                  ...item,
                  votes: payload.votes,
                  status: payload.status ? (payload.status.toLowerCase() as UiIncidentStatus) : item.status,
                }
              : item,
          ),
        }));
      },
      onCommentCreated: (payload) => {
        if (!active || !payload.incidentId) {
          return;
        }
        setState((current) => ({
          ...current,
          incidents: current.incidents.map((item) =>
            item.id === payload.incidentId ? { ...item, comments: item.comments + 1 } : item,
          ),
        }));
      },
    });

    return () => {
      active = false;
      stream.close();
    };
  }, [requestUserLocation]);

  useEffect(() => {
    if (state.selectionMode !== "idle") {
      return;
    }

    const nearestIncident = findNearestIncident(state.incidents, state.location.coordinate);
    if (!nearestIncident) {
      return;
    }

    setState((current) => {
      if (current.selectionMode !== "idle") {
        return current;
      }

      const nextNearestIncident = findNearestIncident(current.incidents, current.location.coordinate);
      if (!nextNearestIncident) {
        return current;
      }

      return {
        ...current,
        selectedIncidentId: nextNearestIncident.id,
        selectionMode: "auto",
      };
    });
  }, [state.incidents, state.location.coordinate, state.selectionMode]);

  useEffect(() => {
    if (!state.selectedIncidentId) {
      return;
    }

    const selectedStillExists = state.incidents.some((incident) => incident.id === state.selectedIncidentId);
    if (selectedStillExists) {
      return;
    }

    setState((current) => ({
      ...current,
      selectedIncidentId: null,
      selectionMode: current.incidents.length === 0 ? "idle" : "dismissed",
    }));
  }, [state.incidents, state.selectedIncidentId]);

  const sortedIncidents = useMemo(() => {
    return [...state.incidents]
      .filter((incident) => {
        if (statusFilter !== "ALL" && incident.status !== statusFilter) {
          return false;
        }
        if (categoryFilter !== "ALL" && incident.category !== categoryFilter) {
          return false;
        }
        if (severityFilter !== "ALL" && incident.severity !== severityFilter) {
          return false;
        }
        return true;
      })
      .sort((left, right) => {
        const severityRank = {
          CRITICAL: 4,
          HIGH: 3,
          MEDIUM: 2,
          LOW: 1,
        } as const;

        const rankDifference = severityRank[right.severity] - severityRank[left.severity];
        if (rankDifference !== 0) {
          return rankDifference;
        }

        return right.votes - left.votes;
      });
  }, [categoryFilter, severityFilter, state.incidents, statusFilter]);

  if (!state.ready) {
    return <main className="min-h-screen bg-black" />;
  }

  if (!state.session) {
    return <GuestLanding />;
  }

  return (
    <SignedInHome
      session={state.session}
      incidents={sortedIncidents}
      allIncidentsCount={state.incidents.length}
      heatmapPoints={heatmapPoints}
      showHeatmap={showHeatmap}
      onToggleHeatmap={() => setShowHeatmap((current) => !current)}
      tileStyle={tileStyle}
      onTileStyleChange={setTileStyle}
      statusFilter={statusFilter}
      onStatusFilterChange={setStatusFilter}
      categoryFilter={categoryFilter}
      onCategoryFilterChange={setCategoryFilter}
      severityFilter={severityFilter}
      onSeverityFilterChange={setSeverityFilter}
      error={state.error}
      location={state.location}
      selectedIncidentId={state.selectedIncidentId}
      onSelectIncident={(incidentId) =>
        setState((current) => ({
          ...current,
          selectedIncidentId: incidentId,
          selectionMode: incidentId ? "manual" : "dismissed",
        }))
      }
      onVoteIncident={(incidentId) => {
        void (async () => {
          try {
            const result = await voteForIncident(incidentId, state.session!.token);
            setState((current) => ({
              ...current,
              incidents: current.incidents.map((incident) =>
                incident.id === incidentId ? { ...incident, votes: result.votes, status: result.status } : incident,
              ),
              selectedIncidentId: incidentId,
              selectionMode: "manual",
              error: null,
            }));
          } catch (voteError) {
            setState((current) => ({
              ...current,
              error: voteError instanceof Error ? voteError.message : "Không thể ghi nhận lượt quan tâm.",
            }));
          }
        })();
      }}
      onCommentIncident={(incidentId) => {
        setState((current) => ({
          ...current,
          selectedIncidentId: incidentId,
          selectionMode: "manual",
        }));
      }}
      onRequestLocation={() => {
        void requestUserLocation();
      }}
    />
  );
}
