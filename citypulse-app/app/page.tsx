"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  ChangeEvent,
  FormEvent,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Brand } from "@/components/brand";
import {
  DEFAULT_MAP_CENTER,
  IncidentMapSurface,
  type MapCoordinate,
  type MapTileStyle,
} from "@/components/incident-map-surface";
import { NotificationCenter } from "@/components/notification-center";
import { SessionMenu } from "@/components/session-menu";
import { StatusPill } from "@/components/status-pill";
import { WatchedAreasPanel } from "@/components/watched-areas-panel";
import {
  ApiError,
  AUTH_CHANGED_EVENT,
  AUTH_EXPIRED_EVENT,
  clearAuthSession,
  createIncidentComment,
  fetchCivicInsights,
  fetchIncidentWatchStatus,
  fetchRouteDirections,
  fetchWatchedIncidents,
  getCurrentSession,
  getHeatmapPoints,
  getIncident,
  getIncidentComments,
  getIncidents,
  getMediaUrl,
  readAuthSession,
  reverseGeocode,
  setCommentReaction,
  subscribeIncidentStream,
  unwatchIncident,
  voteForIncident,
  watchIncident,
  writeAuthSession,
  type AuthSession,
  type CivicInsightsResponse,
  type Comment,
  type CommentReactionType,
  type HeatmapPoint,
  type Incident,
  type RoutePoint,
  type RouteResponse,
  type Severity,
  type UiIncidentStatus,
  type WatchedArea,
} from "@/lib/api";
import {
  buildAppleMapsDirectionsUrl,
  buildGoogleMapsDirectionsUrl,
  formatDistanceMeters,
  formatDurationSeconds,
} from "@/lib/navigation";
import {
  categoryLabels,
  formatCategoryLabel,
  severityLabels,
  slaStatusLabels,
  statusLabels,
} from "@/lib/site-data";

const CITY_CENTER_ORIGIN: RoutePoint = {
  latitude: DEFAULT_MAP_CENTER.latitude,
  longitude: DEFAULT_MAP_CENTER.longitude,
};

const sidebarReactionOptions: Array<{ type: CommentReactionType; icon: string; label: string }> = [
  { type: "LIKE", icon: "👍", label: "Thích" },
  { type: "LOVE", icon: "❤️", label: "Yêu thích" },
  { type: "CARE", icon: "🤝", label: "Đồng cảm" },
  { type: "HAHA", icon: "😄", label: "Haha" },
];

const sidebarQuickIcons = ["📸", "⚠️", "💡", "👏"];

type OriginMode = "gps" | "city_center" | "map_center";
type CompanionTab = "feed" | "areas" | "insights";

type UserLocationState = {
  status: "idle" | "requesting" | "granted" | "denied" | "unsupported" | "error";
  coordinate: MapCoordinate | null;
  city: string | null;
  error: string | null;
};

const DEFAULT_LOCATION_STATE: UserLocationState = {
  status: "idle",
  coordinate: null,
  city: null,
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
  if (minutes < 1) return "Vừa xong";
  if (minutes < 60) return `${minutes} phút trước`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} giờ trước`;
  return `${Math.floor(hours / 24)} ngày trước`;
}

function getDistanceKm(origin: MapCoordinate, destination: MapCoordinate): number {
  const earthRadiusKm = 6371;
  const dLat = ((destination.latitude - origin.latitude) * Math.PI) / 180;
  const dLon = ((destination.longitude - origin.longitude) * Math.PI) / 180;
  const lat1 = (origin.latitude * Math.PI) / 180;
  const lat2 = (destination.latitude * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return earthRadiusKm * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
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
      timeout: 10_000,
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

function getSeverityBadgeTone(severity: Severity): string {
  switch (severity) {
    case "CRITICAL":
      return "border-rose-400/40 bg-rose-500/15 text-rose-200";
    case "HIGH":
      return "border-amber-400/40 bg-amber-400/15 text-amber-200";
    case "MEDIUM":
      return "border-sky-400/40 bg-sky-400/15 text-sky-200";
    default:
      return "border-emerald-400/40 bg-emerald-400/15 text-emerald-200";
  }
}

function HomeLoadingFallback() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-[#06090f] px-4 text-white">
      <div className="w-full max-w-md rounded-3xl border border-white/[0.09] bg-[#0d131d] p-7 shadow-2xl">
        <div className="flex items-center gap-3">
          <span className="h-5 w-5 animate-spin rounded-full border-2 border-primary/30 border-t-primary" />
          <p className="text-sm font-semibold text-white">Đang khởi tạo không gian CityPulse...</p>
        </div>
        <div className="mt-5 space-y-3">
          <div className="h-4 w-3/4 animate-pulse rounded-lg bg-[#151e2c]" />
          <div className="h-4 w-full animate-pulse rounded-lg bg-[#151e2c]" />
          <div className="h-24 w-full animate-pulse rounded-2xl bg-[#151e2c]" />
        </div>
      </div>
    </main>
  );
}

function GuestLanding() {
  const [insights, setInsights] = useState<CivicInsightsResponse | null>(null);
  const [loadingInsights, setLoadingInsights] = useState(true);
  const [insightsError, setInsightsError] = useState<string | null>(null);

  const loadInsights = useCallback(async () => {
    setLoadingInsights(true);
    setInsightsError(null);
    try {
      const data = await fetchCivicInsights();
      setInsights(data);
    } catch (err) {
      setInsightsError(
        err instanceof Error ? err.message : "Không thể tải số liệu minh bạch đô thị.",
      );
    } finally {
      setLoadingInsights(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadInsights();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loadInsights]);

  return (
    <div className="min-h-screen overflow-x-clip bg-[#06090f] text-slate-50">
      <header className="sticky top-0 z-40 border-b border-white/[0.09] bg-[#06090f]/90 backdrop-blur-xl">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3.5 sm:px-6 lg:px-8">
          <Brand />

          <nav aria-label="Điều hướng giới thiệu" className="hidden items-center gap-7 text-sm font-medium text-text-secondary md:flex">
            <a href="#tong-quan" className="transition hover:text-white">
              Tổng quan trực tiếp
            </a>
            <a href="#diem-nong" className="transition hover:text-white">
              Điểm nóng khu vực
            </a>
            <a href="#tinh-nang" className="transition hover:text-white">
              Năng lực vận hành
            </a>
          </nav>

          <div className="flex items-center gap-2.5">
            <Link
              href="/register"
              className="hidden rounded-xl border border-white/[0.12] bg-[#0d131d] px-4 py-2 text-sm font-semibold text-white transition hover:border-primary/50 sm:inline-flex"
            >
              Đăng ký
            </Link>
            <Link
              href="/login"
              className="rounded-xl bg-primary px-4 py-2 text-sm font-bold text-[#04152d] transition hover:brightness-110"
            >
              Đăng nhập
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-14 px-4 py-10 sm:px-6 lg:px-8 lg:py-14">
        {/* Hero */}
        <section className="relative overflow-hidden rounded-[32px] border border-white/[0.09] bg-[radial-gradient(circle_at_top_right,rgba(37,99,235,0.22),transparent_48%),linear-gradient(135deg,#0d131d_0%,#090e17_55%,#06090f_100%)] p-6 shadow-[0_28px_80px_rgba(0,0,0,0.5)] sm:p-10 lg:p-12">
          <div className="grid gap-10 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)] lg:items-center">
            <div>
              <div className="inline-flex items-center gap-2.5 rounded-full border border-primary/35 bg-primary/12 px-3.5 py-1.5 text-xs font-bold uppercase tracking-[0.16em] text-primary">
                <span className="h-2 w-2 rounded-full bg-emerald-400" />
                Trung tâm minh bạch &amp; điều phối sự cố đô thị
              </div>

              <h1 className="mt-5 text-3xl font-extrabold leading-[1.15] tracking-tight text-white sm:text-5xl">
                Phản ánh sự cố tức thì.
                <span className="mt-1 block text-primary">Điều phối &amp; chỉ đường chuẩn xác.</span>
              </h1>

              <p className="mt-4 max-w-2xl text-sm leading-7 text-text-secondary sm:text-base">
                CityPulse kết nối người dân và lực lượng xử lý đô thị trên một bản đồ trực quan duy
                nhất: nhận diện sự cố bằng AI, theo dõi khu vực quan tâm, chỉ đường trực tiếp tới
                hiện trường và giám sát tiến độ SLA công khai.
              </p>

              <div className="mt-7 flex flex-wrap items-center gap-3">
                <Link
                  href="/login"
                  className="inline-flex items-center justify-center rounded-xl bg-primary px-6 py-3 text-sm font-bold text-[#04152d] shadow-[0_12px_32px_rgba(133,173,255,0.28)] transition hover:brightness-110"
                >
                  Đăng nhập vào bản đồ trực tiếp
                </Link>
                <Link
                  href="/register"
                  className="inline-flex items-center justify-center rounded-xl border border-white/[0.14] bg-[#151e2c] px-6 py-3 text-sm font-semibold text-white transition hover:border-primary/60"
                >
                  Tạo tài khoản công dân
                </Link>
              </div>
            </div>

            {/* Live Transparency Snapshot */}
            <div
              id="tong-quan"
              className="rounded-3xl border border-white/[0.1] bg-[#0a0f18]/90 p-5 shadow-2xl sm:p-6"
            >
              <div className="flex items-center justify-between gap-3 border-b border-white/[0.08] pb-3.5">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-primary">
                    Dữ liệu công khai thời gian thực
                  </p>
                  <h2 className="mt-1 text-base font-bold text-white">Chỉ số minh bạch đô thị</h2>
                </div>
                <button
                  type="button"
                  onClick={() => void loadInsights()}
                  className="rounded-lg border border-white/12 bg-[#151e2c] px-2.5 py-1 text-xs font-semibold text-slate-200 transition hover:border-primary/50"
                >
                  Làm mới
                </button>
              </div>

              {loadingInsights ? (
                <div className="mt-4 grid grid-cols-2 gap-3" aria-label="Đang tải chỉ số công khai">
                  <div className="h-20 animate-pulse rounded-2xl bg-[#151e2c]" />
                  <div className="h-20 animate-pulse rounded-2xl bg-[#151e2c]" />
                  <div className="h-20 animate-pulse rounded-2xl bg-[#151e2c]" />
                  <div className="h-20 animate-pulse rounded-2xl bg-[#151e2c]" />
                </div>
              ) : insightsError ? (
                <div className="mt-4 rounded-2xl border border-rose-500/35 bg-rose-500/10 p-4 text-xs text-rose-200">
                  <p>{insightsError}</p>
                  <button
                    type="button"
                    onClick={() => void loadInsights()}
                    className="mt-2 font-bold text-white underline underline-offset-2"
                  >
                    Thử tải lại
                  </button>
                </div>
              ) : insights ? (
                <div className="mt-4 space-y-3">
                  <div className="grid grid-cols-2 gap-3">
                    <div className="rounded-2xl border border-white/[0.08] bg-[#151e2c]/80 p-3.5">
                      <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-text-secondary">
                        Tổng phản ánh
                      </p>
                      <p className="mt-1.5 text-2xl font-extrabold text-white">
                        {insights.totalIncidents}
                      </p>
                      <p className="mt-0.5 text-xs text-amber-300">
                        {insights.openIncidents} sự cố đang mở
                      </p>
                    </div>

                    <div className="rounded-2xl border border-white/[0.08] bg-[#151e2c]/80 p-3.5">
                      <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-text-secondary">
                        Tỷ lệ xử lý xong
                      </p>
                      <p className="mt-1.5 text-2xl font-extrabold text-emerald-300">
                        {insights.resolutionRatePercent.toFixed(1)}%
                      </p>
                      <p className="mt-0.5 text-xs text-text-secondary">
                        {insights.resolvedIncidents} sự cố đã hoàn tất
                      </p>
                    </div>

                    <div className="rounded-2xl border border-white/[0.08] bg-[#151e2c]/80 p-3.5">
                      <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-text-secondary">
                        Đúng hạn SLA
                      </p>
                      <p className="mt-1.5 text-2xl font-extrabold text-primary">
                        {insights.slaCompliancePercent.toFixed(1)}%
                      </p>
                      <p className="mt-0.5 text-xs text-text-secondary">
                        {insights.recentVerifiedCount} ca được dân xác minh
                      </p>
                    </div>

                    <div className="rounded-2xl border border-white/[0.08] bg-[#151e2c]/80 p-3.5">
                      <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-text-secondary">
                        Thời gian xử lý TB
                      </p>
                      <p className="mt-1.5 text-2xl font-extrabold text-white">
                        {insights.avgResolutionHours.toFixed(1)} giờ
                      </p>
                      <p className="mt-0.5 text-xs text-text-secondary">Tính trên các ca đã đóng</p>
                    </div>
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        </section>

        {/* Live Hotspots */}
        <section id="diem-nong" className="space-y-5">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="eyebrow text-primary">Phân bố không gian</p>
              <h2 className="mt-1 text-2xl font-extrabold tracking-tight text-white">
                Các khu vực đang có nhiều phản ánh nhất
              </h2>
            </div>
            <Link
              href="/login"
              className="text-sm font-semibold text-primary hover:underline"
            >
              Đăng nhập để xem bản đồ chi tiết →
            </Link>
          </div>

          {loadingInsights ? (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <div className="h-32 animate-pulse rounded-2xl bg-[#0d131d]" />
              <div className="h-32 animate-pulse rounded-2xl bg-[#0d131d]" />
              <div className="h-32 animate-pulse rounded-2xl bg-[#0d131d]" />
            </div>
          ) : insights && insights.hotspots.length > 0 ? (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {insights.hotspots.map((spot) => (
                <article
                  key={spot.district}
                  className="rounded-2xl border border-white/[0.09] bg-[#0d131d] p-5 transition hover:border-primary/40"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-[0.14em] text-text-secondary">
                        Quận / Huyện
                      </p>
                      <h3 className="mt-1 text-lg font-bold text-white">{spot.district}</h3>
                    </div>
                    {spot.criticalCount > 0 ? (
                      <span className="rounded-full border border-rose-400/40 bg-rose-500/15 px-2.5 py-0.5 text-[11px] font-bold text-rose-200">
                        {spot.criticalCount} khẩn cấp
                      </span>
                    ) : null}
                  </div>
                  <div className="mt-4 flex items-center justify-between border-t border-white/[0.07] pt-3 text-xs">
                    <span className="text-text-secondary">
                      Nhóm phổ biến:{" "}
                      <strong className="text-slate-100">
                        {formatCategoryLabel(spot.topCategory)}
                      </strong>
                    </span>
                    <span className="font-bold text-primary">{spot.openCount} đang mở</span>
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <div className="rounded-2xl border border-dashed border-white/[0.12] bg-[#0d131d] px-5 py-8 text-center text-sm text-text-secondary">
              Hiện chưa có điểm nóng nổi bật nào được ghi nhận.
            </div>
          )}
        </section>

        {/* Core Civic Features */}
        <section id="tinh-nang" className="space-y-5">
          <div>
            <p className="eyebrow text-primary">Công cụ thực tế</p>
            <h2 className="mt-1 text-2xl font-extrabold tracking-tight text-white">
              Thiết kế cho quy trình phản ánh &amp; xử lý hiện trường
            </h2>
          </div>

          <div className="grid gap-4 md:grid-cols-3">
            {[
              {
                badge: "Định vị & Chỉ đường",
                title: "Chỉ đường nội bộ & mở Google/Apple Maps",
                desc: "Vẽ tuyến đường trực tiếp ngay trên bản đồ CityPulse kèm hướng dẫn rẽ tiếng Việt, hoặc mở ngay trên Google Maps / Apple Maps.",
              },
              {
                badge: "Theo dõi chủ động",
                title: "Theo dõi sự cố & cảnh báo khu vực sống",
                desc: "Lưu tối đa 5 khu vực quan tâm (nhà riêng, cơ quan, trường học) để nhận thông báo ngay khi phát sinh sự cố mới.",
              },
              {
                badge: "Phân tích AI & SLA",
                title: "Kiểm soát tiến độ & xác thực hình ảnh",
                desc: "AI gợi ý phân loại từ ảnh chụp hiện trường, đồng thời công khai thời hạn SLA và quy trình người dân xác nhận hoàn tất.",
              },
            ].map((card) => (
              <article
                key={card.title}
                className="rounded-2xl border border-white/[0.09] bg-[#0d131d] p-6"
              >
                <span className="inline-flex rounded-lg border border-primary/30 bg-primary/12 px-2.5 py-1 text-[11px] font-bold uppercase tracking-[0.14em] text-primary">
                  {card.badge}
                </span>
                <h3 className="mt-3 text-lg font-bold text-white">{card.title}</h3>
                <p className="mt-2 text-sm leading-6 text-text-secondary">{card.desc}</p>
              </article>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}

function IncidentPostSidebar({
  incident,
  session,
  routeOrigin,
  originMode,
  onOriginModeChange,
  hasGps,
  onRequestGps,
  gpsStatus,
  route,
  routeLoading,
  routeError,
  onRequestRoute,
  onClearRoute,
  isWatching,
  watcherCount,
  watchLoading,
  onToggleWatch,
  onCloseSelection,
}: {
  incident: Incident;
  session: AuthSession;
  routeOrigin: RoutePoint;
  originMode: OriginMode;
  onOriginModeChange: (mode: OriginMode) => void;
  hasGps: boolean;
  onRequestGps: () => void;
  gpsStatus: UserLocationState["status"];
  route: RouteResponse | null;
  routeLoading: boolean;
  routeError: string | null;
  onRequestRoute: (incidentId: string) => void;
  onClearRoute: () => void;
  isWatching: boolean;
  watcherCount: number | null;
  watchLoading: boolean;
  onToggleWatch: (incidentId: string) => void;
  onCloseSelection: () => void;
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
  const [stepsExpanded, setStepsExpanded] = useState(true);
  const imageInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setLocalVotes(incident.votes);
    setLocalStatus(incident.status);
  }, [incident.id, incident.status, incident.votes]);

  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => {
      if (active) {
        setLoadingComments(true);
      }
    }, 0);

    void getIncidentComments(incident.id, session.token)
      .then((response) => {
        if (!active) return;
        setComments(response);
        setInlineError(null);
      })
      .catch((error) => {
        if (!active) return;
        setInlineError(error instanceof Error ? error.message : "Không thể tải bình luận.");
      })
      .finally(() => {
        if (active) setLoadingComments(false);
      });

    return () => {
      active = false;
      window.clearTimeout(timer);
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
      setInlineError(
        voteError instanceof Error ? voteError.message : "Không thể ghi nhận lượt quan tâm.",
      );
    } finally {
      setVoting(false);
    }
  }

  async function handleCommentSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (!commentBody.trim() && !commentIcon && commentImages.length === 0) {
      setInlineError("Bình luận cần có nội dung, biểu tượng hoặc ảnh đính kèm.");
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
      setInlineError(
        commentError instanceof Error ? commentError.message : "Không thể gửi bình luận.",
      );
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
          comment.id === commentId ? { ...comment, reactions } : comment,
        ),
      );
      setInlineError(null);
    } catch (reactionError) {
      setInlineError(
        reactionError instanceof Error ? reactionError.message : "Không thể thả cảm xúc.",
      );
    } finally {
      setReactingCommentId(null);
    }
  }

  function handleImageSelection(event: ChangeEvent<HTMLInputElement>): void {
    setCommentImages(Array.from(event.target.files ?? []));
  }

  const googleMapsUrl = buildGoogleMapsDirectionsUrl(
    incident.latitude,
    incident.longitude,
    routeOrigin.latitude,
    routeOrigin.longitude,
  );
  const appleMapsUrl = buildAppleMapsDirectionsUrl(
    incident.latitude,
    incident.longitude,
    routeOrigin.latitude,
    routeOrigin.longitude,
  );

  return (
    <div className="space-y-4">
      {/* Top action strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] pb-3">
        <button
          type="button"
          onClick={onCloseSelection}
          className="inline-flex items-center gap-1.5 rounded-xl border border-white/12 bg-[#151e2c] px-3 py-1.5 text-xs font-semibold text-slate-200 transition hover:border-primary/50 hover:text-white"
        >
          ← Danh sách sự cố
        </button>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={watchLoading}
            onClick={() => onToggleWatch(incident.id)}
            className={`rounded-xl border px-3 py-1.5 text-xs font-bold transition disabled:opacity-60 ${
              isWatching
                ? "border-amber-400/50 bg-amber-400/15 text-amber-200"
                : "border-white/12 bg-[#151e2c] text-slate-200 hover:border-primary/50"
            }`}
          >
            {watchLoading
              ? "Đang lưu..."
              : isWatching
                ? `★ Đang theo dõi${watcherCount !== null ? ` (${watcherCount})` : ""}`
                : `☆ Theo dõi${watcherCount !== null ? ` (${watcherCount})` : ""}`}
          </button>

          <Link
            href={`/incidents/${incident.id}`}
            className="rounded-xl border border-primary/35 bg-primary/15 px-3 py-1.5 text-xs font-bold text-primary transition hover:bg-primary/25"
          >
            Chi tiết
          </Link>
        </div>
      </div>

      {/* Incident Header */}
      <div className="flex items-start gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/20 text-xs font-extrabold text-primary">
          {getInitials(incident.reporterName)}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="truncate text-sm font-bold text-white">{incident.reporterName}</p>
              <p className="text-xs text-text-secondary">
                {formatIncidentTime(incident.createdAt)} · {incident.district}
              </p>
            </div>
            <StatusPill tone={localStatus}>{statusLabels[localStatus]}</StatusPill>
          </div>
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            <span className="rounded-full border border-white/10 bg-[#151e2c] px-2.5 py-0.5 text-[11px] font-semibold text-slate-200">
              {formatCategoryLabel(incident.category)}
            </span>
            <span
              className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${getSeverityBadgeTone(incident.severity)}`}
            >
              {severityLabels[incident.severity]}
            </span>
            {incident.slaStatus ? (
              <span className="rounded-full border border-primary/30 bg-primary/10 px-2.5 py-0.5 text-[11px] font-semibold text-primary">
                {slaStatusLabels[incident.slaStatus] ?? incident.slaStatus}
              </span>
            ) : null}
          </div>
        </div>
      </div>

      <div>
        <h2 className="text-lg font-extrabold leading-6 text-white">{incident.title}</h2>
        <p className="mt-2 text-sm leading-6 text-slate-300">{incident.description}</p>
        <p className="mt-2 rounded-xl border border-white/[0.08] bg-[#151e2c]/60 px-3 py-2 text-xs text-text-secondary">
          <span className="font-semibold text-slate-200">Địa chỉ:</span> {incident.address}
        </p>
      </div>

      {/* Navigation & External Maps */}
      <div className="space-y-3 rounded-2xl border border-primary/25 bg-[#151e2c]/80 p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.14em] text-primary">
              Chỉ đường tới hiện trường
            </p>
            <p className="mt-0.5 text-[11px] text-text-secondary">
              Xuất phát:{" "}
              <span className="font-semibold text-slate-100">
                {originMode === "gps" && hasGps
                  ? "Vị trí GPS của bạn"
                  : originMode === "map_center"
                    ? "Tâm bản đồ hiện tại"
                    : "Trung tâm thành phố (21.0285, 105.8542)"}
              </span>
            </p>
          </div>
          {!hasGps ? (
            <button
              type="button"
              onClick={onRequestGps}
              disabled={gpsStatus === "requesting"}
              className="rounded-lg border border-primary/40 bg-primary/15 px-2.5 py-1 text-[11px] font-bold text-primary transition hover:bg-primary/25 disabled:opacity-60"
            >
              {gpsStatus === "requesting" ? "Đang định vị..." : "Dùng GPS của tôi"}
            </button>
          ) : null}
        </div>

        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            disabled={!hasGps}
            onClick={() => onOriginModeChange("gps")}
            className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition disabled:cursor-not-allowed disabled:opacity-45 ${
              originMode === "gps" && hasGps
                ? "border-primary/60 bg-primary/20 text-primary"
                : "border-white/10 bg-[#0a0f18] text-text-secondary hover:text-white"
            }`}
          >
            GPS của tôi
          </button>
          <button
            type="button"
            onClick={() => onOriginModeChange("city_center")}
            className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
              originMode === "city_center"
                ? "border-primary/60 bg-primary/20 text-primary"
                : "border-white/10 bg-[#0a0f18] text-text-secondary hover:text-white"
            }`}
          >
            Trung tâm HN
          </button>
          <button
            type="button"
            onClick={() => onOriginModeChange("map_center")}
            className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
              originMode === "map_center"
                ? "border-primary/60 bg-primary/20 text-primary"
                : "border-white/10 bg-[#0a0f18] text-text-secondary hover:text-white"
            }`}
          >
            Tâm bản đồ
          </button>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => onRequestRoute(incident.id)}
            disabled={routeLoading}
            className="flex-1 rounded-xl bg-primary px-3.5 py-2 text-xs font-bold text-[#04152d] transition hover:brightness-110 disabled:opacity-60"
          >
            {routeLoading
              ? "Đang tính tuyến đường..."
              : route
                ? "Cập nhật tuyến trên bản đồ"
                : "Chỉ đường trên bản đồ"}
          </button>
          {route ? (
            <button
              type="button"
              onClick={onClearRoute}
              className="rounded-xl border border-white/12 bg-[#0a0f18] px-3 py-2 text-xs font-semibold text-slate-200 transition hover:border-rose-400/50 hover:text-rose-200"
            >
              Ẩn tuyến
            </button>
          ) : null}
        </div>

        {routeError ? (
          <div className="flex items-center justify-between gap-2 rounded-xl border border-rose-500/35 bg-rose-500/12 px-3 py-2 text-xs text-rose-200">
            <span>{routeError}</span>
            <button
              type="button"
              onClick={() => onRequestRoute(incident.id)}
              className="shrink-0 font-bold text-white underline underline-offset-2"
            >
              Thử lại
            </button>
          </div>
        ) : null}

        {route ? (
          <div className="space-y-2 rounded-xl border border-white/[0.08] bg-[#0a0f18] p-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-3">
                <span className="text-sm font-extrabold text-white">
                  {formatDistanceMeters(route.distanceMeters)}
                </span>
                <span className="text-xs font-semibold text-emerald-300">
                  ~{formatDurationSeconds(route.durationSeconds)}
                </span>
              </div>
              <span className="rounded-md border border-white/10 bg-[#151e2c] px-2 py-0.5 text-[10px] font-bold uppercase text-text-secondary">
                {route.mode === "osrm" ? "Tuyến đường thực tế" : "Tuyến ước tính"}
              </span>
            </div>

            {route.steps.length > 0 ? (
              <div>
                <button
                  type="button"
                  onClick={() => setStepsExpanded((prev) => !prev)}
                  className="text-[11px] font-semibold text-primary hover:underline"
                >
                  {stepsExpanded
                    ? `Thu gọn chỉ dẫn (${route.steps.length} chặng)`
                    : `Xem chỉ dẫn từng chặng (${route.steps.length} chặng)`}
                </button>
                {stepsExpanded ? (
                  <ol className="mt-2 max-h-40 space-y-1.5 overflow-y-auto pr-1 text-xs">
                    {route.steps.map((step, index) => (
                      <li
                        key={`${index}-${step.instruction}`}
                        className="flex items-start justify-between gap-2 rounded-lg border border-white/[0.05] bg-[#151e2c]/60 px-2.5 py-1.5"
                      >
                        <span className="text-slate-200">
                          <strong className="mr-1.5 text-primary">{index + 1}.</strong>
                          {step.instruction}
                        </span>
                        <span className="shrink-0 text-[11px] text-text-secondary">
                          {formatDistanceMeters(step.distanceMeters)}
                        </span>
                      </li>
                    ))}
                  </ol>
                ) : null}
              </div>
            ) : null}
          </div>
        ) : null}

        <div className="grid grid-cols-2 gap-2 pt-0.5">
          <a
            href={googleMapsUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/12 bg-[#0a0f18] px-3 py-2 text-xs font-semibold text-white transition hover:border-primary/50"
          >
            Mở Google Maps ↗
          </a>
          <a
            href={appleMapsUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/12 bg-[#0a0f18] px-3 py-2 text-xs font-semibold text-white transition hover:border-primary/50"
          >
            Mở Apple Maps ↗
          </a>
        </div>
      </div>

      {/* Community Engagement & Comments */}
      <div className="rounded-2xl border border-white/[0.08] bg-[#0a0f18]/70 p-3.5">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => void handleVote()}
            disabled={voting}
            className="rounded-xl border border-white/12 bg-[#151e2c] px-3 py-2 text-xs font-bold text-white transition hover:border-primary/50 disabled:opacity-60"
          >
            {voting ? "Đang ghi nhận..." : `👍 Quan tâm (${localVotes})`}
          </button>
          <span className="text-xs text-text-secondary">{comments.length} bình luận</span>
        </div>

        <form className="mt-3 space-y-2.5" onSubmit={handleCommentSubmit}>
          <textarea
            id={`comment-box-${incident.id}`}
            rows={2}
            value={commentBody}
            onChange={(event) => setCommentBody(event.target.value)}
            placeholder="Cập nhật tình hình tại hiện trường..."
            className="w-full rounded-xl border border-white/12 bg-[#0d131d] px-3 py-2 text-xs leading-5 text-white outline-none transition focus:border-primary/60"
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {sidebarQuickIcons.map((icon) => (
                <button
                  key={icon}
                  type="button"
                  onClick={() => setCommentIcon((current) => (current === icon ? null : icon))}
                  className={`rounded-lg border px-2 py-1 text-sm transition ${
                    commentIcon === icon
                      ? "border-primary/60 bg-primary/20"
                      : "border-white/10 bg-[#151e2c]"
                  }`}
                >
                  {icon}
                </button>
              ))}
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
                className="rounded-lg border border-white/12 bg-[#151e2c] px-2.5 py-1 text-xs font-semibold text-slate-200 hover:border-primary/50"
              >
                + Ảnh{commentImages.length > 0 ? ` (${commentImages.length})` : ""}
              </button>
            </div>
            <button
              type="submit"
              disabled={submittingComment}
              className="rounded-xl bg-primary px-3.5 py-1.5 text-xs font-bold text-[#04152d] transition hover:brightness-110 disabled:opacity-60"
            >
              {submittingComment ? "Đang gửi..." : "Gửi bình luận"}
            </button>
          </div>
        </form>

        {inlineError ? (
          <div className="mt-2.5 rounded-xl border border-rose-500/35 bg-rose-500/12 px-3 py-2 text-xs text-rose-200">
            {inlineError}
          </div>
        ) : null}

        <div className="mt-3 space-y-2">
          {loadingComments ? (
            <div className="space-y-2">
              <div className="h-14 animate-pulse rounded-xl bg-[#151e2c]" />
              <div className="h-14 animate-pulse rounded-xl bg-[#151e2c]" />
            </div>
          ) : comments.length === 0 ? (
            <p className="rounded-xl border border-dashed border-white/10 px-3 py-3 text-center text-xs text-text-secondary">
              Chưa có bình luận nào. Hãy chia sẻ cập nhật đầu tiên.
            </p>
          ) : (
            comments
              .slice(-3)
              .reverse()
              .map((comment) => (
                <div
                  key={comment.id}
                  className="rounded-xl border border-white/[0.08] bg-[#151e2c]/60 px-3 py-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="truncate text-xs font-bold text-white">{comment.authorName}</p>
                    <p className="shrink-0 text-[11px] text-text-secondary">
                      {formatTimeAgo(comment.createdAt)}
                    </p>
                  </div>
                  {comment.body ? (
                    <p className="mt-1 text-xs leading-5 text-slate-300">{comment.body}</p>
                  ) : null}
                  {comment.attachments.length > 0 ? (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {comment.attachments.map((attachment) =>
                        attachment.type === "ICON" ? (
                          <span
                            key={attachment.id}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-amber-400/15 text-lg"
                          >
                            {attachment.icon}
                          </span>
                        ) : attachment.mediaUrl ? (
                          <div
                            key={attachment.id}
                            className="h-14 w-14 rounded-lg border border-white/10 bg-cover bg-center"
                            style={{ backgroundImage: `url(${getMediaUrl(attachment.mediaUrl)})` }}
                          />
                        ) : null,
                      )}
                    </div>
                  ) : null}
                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    {sidebarReactionOptions.map((option) => {
                      const reaction = comment.reactions.find(
                        (item) => item.reactionType === option.type,
                      );
                      const active = Boolean(reaction?.reactedByCurrentUser);
                      return (
                        <button
                          key={option.type}
                          type="button"
                          onClick={() => void handleReaction(comment.id, option.type)}
                          disabled={reactingCommentId === comment.id}
                          className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold transition ${
                            active
                              ? "border-primary/50 bg-primary/20 text-primary"
                              : "border-white/10 bg-[#0d131d] text-text-secondary hover:text-white"
                          }`}
                        >
                          {option.icon} {reaction?.count ?? 0}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))
          )}
        </div>
      </div>
    </div>
  );
}

function SignedInHome({
  session,
  deepLinkIncidentId,
  deepLinkRoute,
}: {
  session: AuthSession;
  deepLinkIncidentId: string | null;
  deepLinkRoute: boolean;
}) {
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [loadingIncidents, setLoadingIncidents] = useState(true);
  const [incidentsError, setIncidentsError] = useState<string | null>(null);
  const [heatmapPoints, setHeatmapPoints] = useState<HeatmapPoint[]>([]);
  const [showHeatmap, setShowHeatmap] = useState(false);
  const [tileStyle, setTileStyle] = useState<MapTileStyle>("osm");

  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"ALL" | UiIncidentStatus>("ALL");
  const [categoryFilter, setCategoryFilter] = useState("ALL");
  const [severityFilter, setSeverityFilter] = useState<"ALL" | Severity>("ALL");
  const [activeWatchedArea, setActiveWatchedArea] = useState<WatchedArea | null>(null);
  const [districtHighlight, setDistrictHighlight] = useState<string | null>(null);

  const [selectedIncidentId, setSelectedIncidentId] = useState<string | null>(null);
  const [companionTab, setCompanionTab] = useState<CompanionTab>("feed");
  const [location, setLocation] = useState<UserLocationState>(DEFAULT_LOCATION_STATE);
  const [originMode, setOriginMode] = useState<OriginMode>("city_center");
  const [mapFocusCenter, setMapFocusCenter] = useState<MapCoordinate | null>(null);
  const [focusToken, setFocusToken] = useState(0);
  const liveMapCenterRef = useRef<MapCoordinate>(DEFAULT_MAP_CENTER);
  const [committedMapCenter, setCommittedMapCenter] = useState<MapCoordinate>(DEFAULT_MAP_CENTER);
  const mapCenterCommitTimerRef = useRef<number | null>(null);

  const [route, setRoute] = useState<RouteResponse | null>(null);
  const [routeOriginSnapshot, setRouteOriginSnapshot] = useState<RoutePoint | null>(null);
  const [routeIncidentId, setRouteIncidentId] = useState<string | null>(null);
  const [routeLoading, setRouteLoading] = useState(false);
  const [routeError, setRouteError] = useState<string | null>(null);

  const [watchedIds, setWatchedIds] = useState<Set<string>>(new Set());
  const [watchCountMap, setWatchCountMap] = useState<Record<string, number>>({});
  const [watchPendingId, setWatchPendingId] = useState<string | null>(null);

  const [insights, setInsights] = useState<CivicInsightsResponse | null>(null);
  const [insightsLoading, setInsightsLoading] = useState(false);
  const [insightsError, setInsightsError] = useState<string | null>(null);

  const handledDeepLinkRef = useRef<string | null>(null);

  useEffect(() => {
    return () => {
      if (mapCenterCommitTimerRef.current !== null) {
        window.clearTimeout(mapCenterCommitTimerRef.current);
      }
    };
  }, []);

  const handleMapCenterChange = useCallback((coord: MapCoordinate) => {
    liveMapCenterRef.current = coord;
    if (mapCenterCommitTimerRef.current !== null) {
      window.clearTimeout(mapCenterCommitTimerRef.current);
    }
    mapCenterCommitTimerRef.current = window.setTimeout(() => {
      setCommittedMapCenter((prev) =>
        Math.abs(prev.latitude - coord.latitude) < 0.00001 &&
        Math.abs(prev.longitude - coord.longitude) < 0.00001
          ? prev
          : coord,
      );
      mapCenterCommitTimerRef.current = null;
    }, 150);
  }, []);

  const handleOriginModeChange = useCallback((nextMode: OriginMode) => {
    setOriginMode(nextMode);
    setRouteOriginSnapshot(null);
  }, []);

  const getActiveOrigin = useCallback((): RoutePoint => {
    if (originMode === "gps" && location.coordinate) {
      return location.coordinate;
    }
    if (originMode === "map_center") {
      return liveMapCenterRef.current;
    }
    return CITY_CENTER_ORIGIN;
  }, [location.coordinate, originMode]);

  const activeOrigin = useMemo<RoutePoint>(() => {
    if (originMode === "gps" && location.coordinate) {
      return location.coordinate;
    }
    if (originMode === "map_center") {
      return committedMapCenter;
    }
    return CITY_CENTER_ORIGIN;
  }, [committedMapCenter, location.coordinate, originMode]);

  const requestUserLocation = useCallback(async (): Promise<void> => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setLocation({
        status: "unsupported",
        coordinate: null,
        city: null,
        error: "Trình duyệt không hỗ trợ định vị.",
      });
      return;
    }

    setLocation((current) => ({
      ...current,
      status: "requesting",
      error: null,
    }));

    try {
      const position = await getPositionFromBrowser();
      const coordinate = {
        latitude: position.coords.latitude,
        longitude: position.coords.longitude,
      };
      const city = await reverseGeocodeCity(coordinate);
      setLocation({
        status: "granted",
        coordinate,
        city,
        error: null,
      });
      setOriginMode("gps");
    } catch (error) {
      const locErr = error as { code?: number; message?: string };
      const denied = locErr.code === 1;
      setLocation({
        status: denied ? "denied" : "error",
        coordinate: null,
        city: null,
        error: denied
          ? "Quyền định vị đã bị từ chối. Hệ thống đang dùng điểm xuất phát mặc định."
          : locErr.message ?? "Không thể xác định vị trí GPS lúc này.",
      });
    }
  }, []);

  const loadIncidents = useCallback(async () => {
    setLoadingIncidents(true);
    setIncidentsError(null);
    try {
      const [list, heatmap] = await Promise.all([
        getIncidents(),
        getHeatmapPoints().catch(() => [] as HeatmapPoint[]),
      ]);
      setIncidents(list);
      setHeatmapPoints(heatmap);
    } catch (err) {
      setIncidentsError(
        err instanceof Error ? err.message : "Không thể tải danh sách sự cố thời gian thực.",
      );
    } finally {
      setLoadingIncidents(false);
    }
  }, []);

  const loadInsights = useCallback(async () => {
    setInsightsLoading(true);
    setInsightsError(null);
    try {
      const data = await fetchCivicInsights();
      setInsights(data);
    } catch (err) {
      setInsightsError(
        err instanceof Error ? err.message : "Không thể tải chỉ số đô thị.",
      );
    } finally {
      setInsightsLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => {
      if (!active) return;
      void requestUserLocation();
      void loadIncidents();
      void loadInsights();
      void fetchWatchedIncidents(session.token)
        .then((watchedList) => {
          if (!active) return;
          setWatchedIds(new Set(watchedList.map((item) => item.id)));
        })
        .catch(() => {
          // Ignore silent watchlist prefetch failures
        });
    }, 0);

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
        setSelectedIncidentId((current) => (current === deletedId ? null : current));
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
      onCommentCreated: (payload) => {
        if (!active || !payload.incidentId) return;
        setIncidents((current) =>
          current.map((item) =>
            item.id === payload.incidentId
              ? { ...item, comments: item.comments + 1 }
              : item,
          ),
        );
      },
    });

    return () => {
      active = false;
      window.clearTimeout(timer);
      stream.close();
    };
  }, [loadIncidents, loadInsights, requestUserLocation, session.token]);

  const requestDirectionsForIncident = useCallback(
    async (incident: Incident, originOverride?: RoutePoint) => {
      const origin = originOverride ?? getActiveOrigin();
      setSelectedIncidentId(incident.id);
      setRouteIncidentId(incident.id);
      setRouteOriginSnapshot(origin);
      setRouteLoading(true);
      setRouteError(null);
      try {
        const result = await fetchRouteDirections(
          origin.latitude,
          origin.longitude,
          incident.latitude,
          incident.longitude,
        );
        setRoute(result);
      } catch (err) {
        setRouteError(
          err instanceof Error ? err.message : "Không thể tải tuyến đường tới sự cố.",
        );
      } finally {
        setRouteLoading(false);
      }
    },
    [getActiveOrigin],
  );

  // Handle deep-link /?incident=<id>&route=1
  useEffect(() => {
    if (!deepLinkIncidentId || loadingIncidents) {
      return;
    }
    const key = `${deepLinkIncidentId}:${deepLinkRoute ? "1" : "0"}`;
    if (handledDeepLinkRef.current === key) {
      return;
    }
    handledDeepLinkRef.current = key;

    let cancelled = false;
    const runDeepLink = async () => {
      let target = incidents.find((item) => item.id === deepLinkIncidentId) ?? null;
      if (!target) {
        try {
          target = await getIncident(deepLinkIncidentId);
          if (cancelled) return;
          setIncidents((current) =>
            current.some((item) => item.id === target!.id) ? current : [target!, ...current],
          );
        } catch {
          return;
        }
      }
      if (cancelled || !target) return;

      setSelectedIncidentId(target.id);
      setMapFocusCenter({ latitude: target.latitude, longitude: target.longitude });
      setFocusToken((token) => token + 1);

      if (deepLinkRoute) {
        await requestDirectionsForIncident(target);
      }
    };

    void runDeepLink();
    return () => {
      cancelled = true;
    };
  }, [deepLinkIncidentId, deepLinkRoute, incidents, loadingIncidents, requestDirectionsForIncident]);

  // Fetch accurate watcher count whenever a specific incident is selected
  useEffect(() => {
    if (!selectedIncidentId) {
      return;
    }
    let active = true;
    void fetchIncidentWatchStatus(selectedIncidentId, session.token)
      .then((res) => {
        if (!active) return;
        setWatchCountMap((prev) => ({ ...prev, [selectedIncidentId]: res.watcherCount }));
        setWatchedIds((prev) => {
          const next = new Set(prev);
          if (res.watching) next.add(selectedIncidentId);
          else next.delete(selectedIncidentId);
          return next;
        });
      })
      .catch(() => {
        // Ignore watch-status fetch error
      });
    return () => {
      active = false;
    };
  }, [selectedIncidentId, session.token]);

  const handleToggleWatch = useCallback(
    async (incidentId: string) => {
      const currentlyWatching = watchedIds.has(incidentId);
      setWatchPendingId(incidentId);
      try {
        const res = currentlyWatching
          ? await unwatchIncident(incidentId, session.token)
          : await watchIncident(incidentId, session.token);
        setWatchCountMap((prev) => ({ ...prev, [incidentId]: res.watcherCount }));
        setWatchedIds((prev) => {
          const next = new Set(prev);
          if (res.watching) next.add(incidentId);
          else next.delete(incidentId);
          return next;
        });
      } catch (err) {
        setIncidentsError(
          err instanceof Error ? err.message : "Không thể cập nhật trạng thái theo dõi.",
        );
      } finally {
        setWatchPendingId(null);
      }
    },
    [session.token, watchedIds],
  );

  const handleSelectIncident = useCallback((incidentId: string | null) => {
    setSelectedIncidentId(incidentId);
    if (!incidentId) {
      setRoute(null);
      setRouteOriginSnapshot(null);
      setRouteIncidentId(null);
      setRouteError(null);
      return;
    }
    setRoute((current) => (routeIncidentId === incidentId ? current : null));
    if (routeIncidentId !== incidentId) {
      setRouteOriginSnapshot(null);
      setRouteIncidentId(null);
      setRouteError(null);
    }
  }, [routeIncidentId]);

  const handleSelectWatchedArea = useCallback(
    (area: WatchedArea | null) => {
      setActiveWatchedArea(area);
      setDistrictHighlight(null);
      if (!area) {
        return;
      }

      if (area.latitude !== null && area.longitude !== null) {
        setMapFocusCenter({ latitude: area.latitude, longitude: area.longitude });
        setFocusToken((t) => t + 1);
        return;
      }

      const matching = incidents.filter(
        (item) => item.district.trim().toLowerCase() === area.district.trim().toLowerCase(),
      );
      if (matching.length > 0) {
        const avgLat = matching.reduce((s, i) => s + i.latitude, 0) / matching.length;
        const avgLon = matching.reduce((s, i) => s + i.longitude, 0) / matching.length;
        setMapFocusCenter({ latitude: avgLat, longitude: avgLon });
        setFocusToken((t) => t + 1);
      }
    },
    [incidents],
  );

  const handleFocusDistrictFromInsights = useCallback(
    (district: string) => {
      setActiveWatchedArea(null);
      setDistrictHighlight(district);
      setCompanionTab("feed");
      const matching = incidents.filter(
        (item) => item.district.trim().toLowerCase() === district.trim().toLowerCase(),
      );
      if (matching.length > 0) {
        const avgLat = matching.reduce((s, i) => s + i.latitude, 0) / matching.length;
        const avgLon = matching.reduce((s, i) => s + i.longitude, 0) / matching.length;
        setMapFocusCenter({ latitude: avgLat, longitude: avgLon });
        setFocusToken((t) => t + 1);
      }
    },
    [incidents],
  );

  const filteredIncidents = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return [...incidents]
      .filter((incident) => {
        if (statusFilter !== "ALL" && incident.status !== statusFilter) return false;
        if (categoryFilter !== "ALL" && incident.category !== categoryFilter) return false;
        if (severityFilter !== "ALL" && incident.severity !== severityFilter) return false;

        if (districtHighlight) {
          if (
            incident.district.trim().toLowerCase() !== districtHighlight.trim().toLowerCase()
          ) {
            return false;
          }
        }

        if (activeWatchedArea) {
          const districtMatch =
            incident.district.trim().toLowerCase() ===
            activeWatchedArea.district.trim().toLowerCase();
          let radiusMatch = false;
          if (
            activeWatchedArea.latitude !== null &&
            activeWatchedArea.longitude !== null
          ) {
            const distMeters =
              getDistanceKm(
                {
                  latitude: activeWatchedArea.latitude,
                  longitude: activeWatchedArea.longitude,
                },
                { latitude: incident.latitude, longitude: incident.longitude },
              ) * 1000;
            radiusMatch = distMeters <= activeWatchedArea.radiusMeters;
          }
          if (!districtMatch && !radiusMatch) return false;
        }

        if (query) {
          const haystack = `${incident.title} ${incident.address} ${incident.district} ${formatCategoryLabel(incident.category)}`.toLowerCase();
          if (!haystack.includes(query)) return false;
        }
        return true;
      })
      .sort((left, right) => {
        const severityRank = { CRITICAL: 4, HIGH: 3, MEDIUM: 2, LOW: 1 } as const;
        const diff = severityRank[right.severity] - severityRank[left.severity];
        if (diff !== 0) return diff;
        return new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime();
      });
  }, [
    activeWatchedArea,
    categoryFilter,
    districtHighlight,
    incidents,
    searchQuery,
    severityFilter,
    statusFilter,
  ]);

  const selectedIncident = useMemo(
    () => incidents.find((item) => item.id === selectedIncidentId) ?? null,
    [incidents, selectedIncidentId],
  );

  const hasActiveFilters =
    statusFilter !== "ALL" ||
    categoryFilter !== "ALL" ||
    severityFilter !== "ALL" ||
    searchQuery.trim().length > 0 ||
    activeWatchedArea !== null ||
    districtHighlight !== null;

  function resetAllFilters(): void {
    setStatusFilter("ALL");
    setCategoryFilter("ALL");
    setSeverityFilter("ALL");
    setSearchQuery("");
    setActiveWatchedArea(null);
    setDistrictHighlight(null);
  }

  const isOps =
    session.role === "ADMIN" || session.role === "MODERATOR" || session.role === "OFFICIAL";

  const cityLabel =
    location.status === "granted"
      ? location.city ?? "Vị trí GPS của bạn"
      : activeWatchedArea
        ? `Khu vực: ${activeWatchedArea.label}`
        : districtHighlight
          ? `Quận/Huyện: ${districtHighlight}`
          : "Bản đồ sự cố đô thị";

  return (
    <div className="min-h-screen overflow-x-clip bg-[#06090f] text-slate-50">
      {/* Header */}
      <header className="sticky top-0 z-40 border-b border-white/[0.09] bg-[#06090f]/92 backdrop-blur-xl">
        <div className="mx-auto flex max-w-[1680px] items-center justify-between gap-3 px-3 py-3 sm:px-5 lg:px-6">
          <Brand compact />

          <nav aria-label="Điều hướng chính" className="hidden items-center gap-1.5 md:flex">
            <Link
              href="/"
              className="rounded-xl border border-primary/35 bg-primary/15 px-3 py-2 text-sm font-bold text-primary"
            >
              Bản đồ
            </Link>
            <Link
              href="/report"
              className="rounded-xl px-3 py-2 text-sm font-medium text-text-secondary transition hover:bg-[#0d131d] hover:text-white"
            >
              Báo cáo
            </Link>
            <Link
              href="/my-reports"
              className="rounded-xl px-3 py-2 text-sm font-medium text-text-secondary transition hover:bg-[#0d131d] hover:text-white"
            >
              Báo cáo của tôi
            </Link>
            <Link
              href="/profile"
              className="rounded-xl px-3 py-2 text-sm font-medium text-text-secondary transition hover:bg-[#0d131d] hover:text-white"
            >
              Hồ sơ
            </Link>
            {isOps ? (
              <>
                <Link
                  href="/dashboard"
                  className="rounded-xl px-3 py-2 text-sm font-medium text-text-secondary transition hover:bg-[#0d131d] hover:text-white"
                >
                  Tổng quan
                </Link>
                <Link
                  href="/admin"
                  className="rounded-xl px-3 py-2 text-sm font-medium text-primary transition hover:bg-[#0d131d]"
                >
                  Vận hành
                </Link>
              </>
            ) : null}
          </nav>

          <div className="flex shrink-0 items-center gap-2">
            <NotificationCenter />
            <Link
              href="/report"
              className="rounded-xl bg-primary px-3.5 py-2 text-xs font-bold text-[#04152d] transition hover:brightness-110 sm:text-sm"
            >
              + Báo cáo
            </Link>
            <SessionMenu />
          </div>
        </div>

        {/* Mobile Nav Strip */}
        <nav
          aria-label="Điều hướng di động"
          className="flex gap-2 overflow-x-auto border-t border-white/[0.08] px-3 py-2 md:hidden"
        >
          {[
            { href: "/", label: "Bản đồ", active: true },
            { href: "/report", label: "Báo cáo" },
            { href: "/my-reports", label: "Của tôi" },
            { href: "/profile", label: "Hồ sơ" },
            ...(isOps
              ? [
                  { href: "/dashboard", label: "Tổng quan" },
                  { href: "/admin", label: "Vận hành" },
                ]
              : []),
          ].map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={`shrink-0 rounded-full border px-3 py-1 text-xs font-semibold ${
                item.active
                  ? "border-primary/45 bg-primary/15 text-primary"
                  : "border-white/12 bg-[#0d131d] text-slate-200"
              }`}
            >
              {item.label}
            </Link>
          ))}
        </nav>
      </header>

      <main className="mx-auto max-w-[1680px] space-y-3 px-3 py-3 sm:px-5 lg:px-6">
        {/* Compact Filter & Origin Bar */}
        <section className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-white/[0.09] bg-[#0d131d] px-3.5 py-2.5">
          <div className="flex flex-1 flex-wrap items-center gap-2">
            <input
              type="search"
              aria-label="Tìm nhanh sự cố"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm tiêu đề, địa chỉ, quận..."
              className="min-w-[180px] flex-1 rounded-xl border border-white/12 bg-[#0a0f18] px-3 py-1.5 text-xs text-white outline-none transition focus:border-primary/60 sm:max-w-xs"
            />

            <select
              aria-label="Lọc theo trạng thái"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as "ALL" | UiIncidentStatus)}
              className="rounded-xl border border-white/12 bg-[#0a0f18] px-2.5 py-1.5 text-xs font-medium text-white outline-none focus:border-primary/60"
            >
              <option value="ALL">Mọi trạng thái</option>
              {(Object.keys(statusLabels) as UiIncidentStatus[]).map((status) => (
                <option key={status} value={status}>
                  {statusLabels[status]}
                </option>
              ))}
            </select>

            <select
              aria-label="Lọc theo nhóm sự cố"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="rounded-xl border border-white/12 bg-[#0a0f18] px-2.5 py-1.5 text-xs font-medium text-white outline-none focus:border-primary/60"
            >
              <option value="ALL">Mọi loại sự cố</option>
              {Object.entries(categoryLabels).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>

            <select
              aria-label="Lọc theo mức độ"
              value={severityFilter}
              onChange={(e) => setSeverityFilter(e.target.value as "ALL" | Severity)}
              className="rounded-xl border border-white/12 bg-[#0a0f18] px-2.5 py-1.5 text-xs font-medium text-white outline-none focus:border-primary/60"
            >
              <option value="ALL">Mọi mức độ</option>
              {(Object.keys(severityLabels) as Severity[]).map((severity) => (
                <option key={severity} value={severity}>
                  {severityLabels[severity]}
                </option>
              ))}
            </select>

            {hasActiveFilters ? (
              <button
                type="button"
                onClick={resetAllFilters}
                className="rounded-xl border border-amber-400/35 bg-amber-400/10 px-2.5 py-1.5 text-xs font-semibold text-amber-200 transition hover:bg-amber-400/20"
              >
                Xóa bộ lọc
              </button>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-text-secondary">
              <strong className="text-white">{filteredIncidents.length}</strong>/{incidents.length}{" "}
              sự cố
            </span>

            <button
              type="button"
              onClick={() => setShowHeatmap((current) => !current)}
              className={`rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                showHeatmap
                  ? "border-rose-400/60 bg-rose-500/20 text-rose-200"
                  : "border-white/12 bg-[#0a0f18] text-slate-200 hover:border-primary/50"
              }`}
            >
              {showHeatmap ? "Ẩn bản đồ nhiệt" : "Bản đồ nhiệt"}
            </button>

            <button
              type="button"
              onClick={() => void requestUserLocation()}
              disabled={location.status === "requesting"}
              className={`rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                location.status === "granted"
                  ? "border-emerald-400/45 bg-emerald-500/15 text-emerald-200"
                  : "border-primary/40 bg-primary/15 text-primary hover:bg-primary/25"
              }`}
            >
              {location.status === "requesting"
                ? "Đang định vị..."
                : location.status === "granted"
                  ? `GPS: ${location.city ?? "Đã bật"}`
                  : "Dùng GPS của tôi"}
            </button>
          </div>
        </section>

        {incidentsError ? (
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-rose-500/35 bg-rose-500/12 px-4 py-2.5 text-xs text-rose-200">
            <span>{incidentsError}</span>
            <button
              type="button"
              onClick={() => void loadIncidents()}
              className="shrink-0 font-bold text-white underline underline-offset-2"
            >
              Thử lại
            </button>
          </div>
        ) : null}

        {/* Full-bleed Responsive Split Workspace */}
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_400px] xl:grid-cols-[minmax(0,1fr)_430px] lg:items-start">
          {/* Map Surface Column */}
          <section className="min-w-0">
            <IncidentMapSurface
              incidents={filteredIncidents}
              heatmapPoints={heatmapPoints}
              showHeatmap={showHeatmap}
              tileStyle={tileStyle}
              onTileStyleChange={setTileStyle}
              center={mapFocusCenter ?? location.coordinate}
              focusToken={focusToken}
              userLocation={location.coordinate}
              cityLabel={cityLabel}
              selectedIncidentId={selectedIncidentId}
              onSelectIncident={handleSelectIncident}
              route={route}
              routeOrigin={route ? (routeOriginSnapshot ?? activeOrigin) : null}
              onRequestDirections={(incidentId) => {
                const target = incidents.find((item) => item.id === incidentId);
                if (target) {
                  void requestDirectionsForIncident(target);
                }
              }}
              watchedIncidentIds={watchedIds}
              onToggleWatchIncident={(incidentId) => {
                void handleToggleWatch(incidentId);
              }}
              watchPendingId={watchPendingId}
              onCenterChange={handleMapCenterChange}
            />
          </section>

          {/* Persistent Companion Panel */}
          <aside
            data-incident-sidebar="true"
            className="min-w-0 rounded-3xl border border-white/[0.09] bg-[#0d131d] p-4 shadow-[0_20px_50px_rgba(0,0,0,0.35)] lg:max-h-[calc(100vh-11.5rem)] lg:overflow-y-auto"
          >
            {selectedIncident ? (
              <IncidentPostSidebar
                incident={selectedIncident}
                session={session}
                routeOrigin={routeOriginSnapshot ?? activeOrigin}
                originMode={originMode}
                onOriginModeChange={handleOriginModeChange}
                hasGps={Boolean(location.coordinate)}
                onRequestGps={() => void requestUserLocation()}
                gpsStatus={location.status}
                route={routeIncidentId === selectedIncident.id ? route : null}
                routeLoading={routeLoading}
                routeError={routeError}
                onRequestRoute={(id) => {
                  const target = incidents.find((i) => i.id === id);
                  if (target) {
                    void requestDirectionsForIncident(target);
                  }
                }}
                onClearRoute={() => {
                  setRoute(null);
                  setRouteOriginSnapshot(null);
                  setRouteIncidentId(null);
                  setRouteError(null);
                }}
                isWatching={watchedIds.has(selectedIncident.id)}
                watcherCount={watchCountMap[selectedIncident.id] ?? null}
                watchLoading={watchPendingId === selectedIncident.id}
                onToggleWatch={(id) => void handleToggleWatch(id)}
                onCloseSelection={() => handleSelectIncident(null)}
              />
            ) : (
              <div className="space-y-4">
                {/* Companion Tabs */}
                <div className="grid grid-cols-3 gap-1.5 rounded-2xl border border-white/[0.08] bg-[#0a0f18] p-1">
                  {(
                    [
                      ["feed", `Sự cố (${filteredIncidents.length})`],
                      ["areas", "Khu vực"],
                      ["insights", "Chỉ số"],
                    ] as const
                  ).map(([tabKey, tabLabel]) => (
                    <button
                      key={tabKey}
                      type="button"
                      onClick={() => setCompanionTab(tabKey)}
                      className={`rounded-xl px-2.5 py-2 text-xs font-bold transition ${
                        companionTab === tabKey
                          ? "bg-primary text-[#04152d]"
                          : "text-text-secondary hover:text-white"
                      }`}
                    >
                      {tabLabel}
                    </button>
                  ))}
                </div>

                {companionTab === "feed" ? (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <h2 className="text-sm font-bold text-white">Danh sách sự cố trực tiếp</h2>
                        <p className="text-xs text-text-secondary">
                          Chọn sự cố để xem chi tiết hoặc chỉ đường tới hiện trường
                        </p>
                      </div>
                    </div>

                    {loadingIncidents ? (
                      <div className="space-y-2.5" aria-label="Đang tải danh sách sự cố">
                        <div className="h-24 animate-pulse rounded-2xl bg-[#151e2c]" />
                        <div className="h-24 animate-pulse rounded-2xl bg-[#151e2c]" />
                        <div className="h-24 animate-pulse rounded-2xl bg-[#151e2c]" />
                      </div>
                    ) : filteredIncidents.length === 0 ? (
                      <div className="rounded-2xl border border-dashed border-white/[0.12] bg-[#0a0f18] px-4 py-8 text-center">
                        <p className="text-sm font-semibold text-white">
                          Không tìm thấy sự cố phù hợp
                        </p>
                        <p className="mt-1 text-xs text-text-secondary">
                          Hãy thử nới lỏng bộ lọc hoặc chọn khu vực khác.
                        </p>
                        {hasActiveFilters ? (
                          <button
                            type="button"
                            onClick={resetAllFilters}
                            className="mt-3 rounded-xl bg-primary px-3.5 py-1.5 text-xs font-bold text-[#04152d]"
                          >
                            Xóa toàn bộ bộ lọc
                          </button>
                        ) : null}
                      </div>
                    ) : (
                      <div className="space-y-2.5">
                        {filteredIncidents.map((incident) => {
                          const distKm = getDistanceKm(activeOrigin, {
                            latitude: incident.latitude,
                            longitude: incident.longitude,
                          });
                          const isWatching = watchedIds.has(incident.id);

                          return (
                            <article
                              key={incident.id}
                              className="rounded-2xl border border-white/[0.08] bg-[#151e2c]/65 p-3 transition hover:border-primary/45"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <button
                                  type="button"
                                  onClick={() => {
                                    handleSelectIncident(incident.id);
                                    setMapFocusCenter({
                                      latitude: incident.latitude,
                                      longitude: incident.longitude,
                                    });
                                    setFocusToken((t) => t + 1);
                                  }}
                                  className="min-w-0 flex-1 text-left"
                                >
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span
                                      className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${getSeverityBadgeTone(incident.severity)}`}
                                    >
                                      {severityLabels[incident.severity]}
                                    </span>
                                    <span className="text-[11px] font-semibold text-primary">
                                      {formatCategoryLabel(incident.category)}
                                    </span>
                                  </div>
                                  <h3 className="mt-1.5 line-clamp-2 text-sm font-bold text-white hover:text-primary">
                                    {incident.title}
                                  </h3>
                                  <p className="mt-1 truncate text-xs text-text-secondary">
                                    {incident.district} · Cách ~{distKm < 1 ? `${Math.round(distKm * 1000)} m` : `${distKm.toFixed(1)} km`}
                                  </p>
                                </button>
                                <StatusPill tone={incident.status}>
                                  {statusLabels[incident.status]}
                                </StatusPill>
                              </div>

                              <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-white/[0.06] pt-2 text-[11px] text-text-secondary">
                                <span>
                                  👍 {incident.votes} · 💬 {incident.comments}
                                  {isWatching ? " · ★ Đang theo dõi" : ""}
                                </span>
                                <div className="flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      void requestDirectionsForIncident(incident);
                                    }}
                                    className="rounded-lg border border-primary/35 bg-primary/15 px-2.5 py-1 font-bold text-primary transition hover:bg-primary/25"
                                  >
                                    Chỉ đường
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      handleSelectIncident(incident.id);
                                      setMapFocusCenter({
                                        latitude: incident.latitude,
                                        longitude: incident.longitude,
                                      });
                                      setFocusToken((t) => t + 1);
                                    }}
                                    className="rounded-lg border border-white/12 bg-[#0a0f18] px-2.5 py-1 font-semibold text-white transition hover:border-primary/50"
                                  >
                                    Xem
                                  </button>
                                </div>
                              </div>
                            </article>
                          );
                        })}
                      </div>
                    )}
                  </div>
                ) : null}

                {companionTab === "areas" ? (
                  <WatchedAreasPanel
                    token={session.token}
                    incidents={incidents}
                    userLocation={location.coordinate}
                    mapCenter={committedMapCenter}
                    getMapCenter={() => liveMapCenterRef.current}
                    activeAreaId={activeWatchedArea?.id ?? null}
                    onSelectArea={handleSelectWatchedArea}
                  />
                ) : null}

                {companionTab === "insights" ? (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <h2 className="text-sm font-bold text-white">Chỉ số &amp; Điểm nóng đô thị</h2>
                        <p className="text-xs text-text-secondary">
                          Nhấn vào một quận/huyện để lọc bản đồ
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void loadInsights()}
                        className="rounded-lg border border-white/12 bg-[#151e2c] px-2.5 py-1 text-[11px] font-semibold text-slate-200 hover:border-primary/50"
                      >
                        Làm mới
                      </button>
                    </div>

                    {insightsLoading ? (
                      <div className="space-y-2">
                        <div className="h-20 animate-pulse rounded-2xl bg-[#151e2c]" />
                        <div className="h-20 animate-pulse rounded-2xl bg-[#151e2c]" />
                      </div>
                    ) : insightsError ? (
                      <div className="rounded-xl border border-rose-500/35 bg-rose-500/12 p-3 text-xs text-rose-200">
                        <p>{insightsError}</p>
                        <button
                          type="button"
                          onClick={() => void loadInsights()}
                          className="mt-2 font-bold text-white underline"
                        >
                          Thử lại
                        </button>
                      </div>
                    ) : insights ? (
                      <>
                        <div className="grid grid-cols-2 gap-2.5">
                          <div className="rounded-2xl border border-white/[0.08] bg-[#151e2c]/70 p-3">
                            <p className="text-[11px] text-text-secondary">Đang mở / Tổng</p>
                            <p className="mt-1 text-lg font-extrabold text-white">
                              {insights.openIncidents} / {insights.totalIncidents}
                            </p>
                          </div>
                          <div className="rounded-2xl border border-white/[0.08] bg-[#151e2c]/70 p-3">
                            <p className="text-[11px] text-text-secondary">Đạt chuẩn SLA</p>
                            <p className="mt-1 text-lg font-extrabold text-primary">
                              {insights.slaCompliancePercent.toFixed(1)}%
                            </p>
                          </div>
                          <div className="rounded-2xl border border-white/[0.08] bg-[#151e2c]/70 p-3">
                            <p className="text-[11px] text-text-secondary">Đã giải quyết</p>
                            <p className="mt-1 text-lg font-extrabold text-emerald-300">
                              {insights.resolutionRatePercent.toFixed(1)}%
                            </p>
                          </div>
                          <div className="rounded-2xl border border-white/[0.08] bg-[#151e2c]/70 p-3">
                            <p className="text-[11px] text-text-secondary">Xử lý trung bình</p>
                            <p className="mt-1 text-lg font-extrabold text-white">
                              {insights.avgResolutionHours.toFixed(1)} giờ
                            </p>
                          </div>
                        </div>

                        <div className="space-y-2 pt-1">
                          <p className="text-xs font-bold uppercase tracking-[0.12em] text-text-secondary">
                            Điểm nóng theo quận/huyện
                          </p>
                          {insights.hotspots.length === 0 ? (
                            <p className="rounded-xl border border-dashed border-white/10 p-3 text-center text-xs text-text-secondary">
                              Chưa ghi nhận điểm nóng nổi bật.
                            </p>
                          ) : (
                            insights.hotspots.map((spot) => (
                              <button
                                key={spot.district}
                                type="button"
                                onClick={() => handleFocusDistrictFromInsights(spot.district)}
                                className="flex w-full items-center justify-between gap-2 rounded-2xl border border-white/[0.08] bg-[#151e2c]/70 px-3 py-2.5 text-left transition hover:border-primary/50"
                              >
                                <div className="min-w-0">
                                  <p className="truncate text-sm font-bold text-white">
                                    {spot.district}
                                  </p>
                                  <p className="text-xs text-text-secondary">
                                    Phổ biến: {formatCategoryLabel(spot.topCategory)}
                                  </p>
                                </div>
                                <div className="shrink-0 text-right">
                                  <p className="text-xs font-bold text-primary">
                                    {spot.openCount} đang mở
                                  </p>
                                  {spot.criticalCount > 0 ? (
                                    <p className="text-[11px] font-semibold text-rose-300">
                                      {spot.criticalCount} khẩn cấp
                                    </p>
                                  ) : null}
                                </div>
                              </button>
                            ))
                          )}
                        </div>
                      </>
                    ) : null}
                  </div>
                ) : null}
              </div>
            )}
          </aside>
        </div>
      </main>
    </div>
  );
}

function HomePageContent() {
  const searchParams = useSearchParams();
  const deepLinkIncidentId = searchParams.get("incident");
  const deepLinkRoute = searchParams.get("route") === "1";

  const [authState, setAuthState] = useState<{
    status: "checking" | "guest" | "signed_in" | "error";
    session: AuthSession | null;
    error: string | null;
  }>({
    status: "checking",
    session: null,
    error: null,
  });

  const verifySession = useCallback(async (cancelledRef?: { current: boolean }) => {
    const stored = readAuthSession();
    if (!stored?.token) {
      if (!cancelledRef?.current) {
        setAuthState({ status: "guest", session: null, error: null });
      }
      return;
    }

    try {
      const freshSession = await getCurrentSession(stored.token);
      if (cancelledRef?.current) return;
      writeAuthSession(freshSession);
      setAuthState({ status: "signed_in", session: freshSession, error: null });
    } catch (error) {
      if (cancelledRef?.current) return;
      if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
        clearAuthSession();
        setAuthState({ status: "guest", session: null, error: null });
        return;
      }
      setAuthState({
        status: "error",
        session: null,
        error:
          error instanceof Error
            ? error.message
            : "Không thể xác minh phiên đăng nhập với máy chủ.",
      });
    }
  }, []);

  useEffect(() => {
    const cancelledRef = { current: false };
    const initTimer = window.setTimeout(() => {
      void verifySession(cancelledRef);
    }, 0);

    const handleExpired = () => {
      if (!cancelledRef.current) {
        setAuthState({ status: "guest", session: null, error: null });
      }
    };

    const handleAuthChanged = () => {
      if (cancelledRef.current) return;
      const current = readAuthSession();
      if (!current?.token) {
        setAuthState({ status: "guest", session: null, error: null });
      }
    };

    const handleStorage = (event: StorageEvent) => {
      if (cancelledRef.current) return;
      if (event.key !== null && event.key !== "citypulse_auth") return;
      const current = readAuthSession();
      if (!current?.token) {
        setAuthState({ status: "guest", session: null, error: null });
      } else {
        void verifySession(cancelledRef);
      }
    };

    window.addEventListener(AUTH_EXPIRED_EVENT, handleExpired);
    window.addEventListener(AUTH_CHANGED_EVENT, handleAuthChanged);
    window.addEventListener("storage", handleStorage);

    return () => {
      cancelledRef.current = true;
      window.clearTimeout(initTimer);
      window.removeEventListener(AUTH_EXPIRED_EVENT, handleExpired);
      window.removeEventListener(AUTH_CHANGED_EVENT, handleAuthChanged);
      window.removeEventListener("storage", handleStorage);
    };
  }, [verifySession]);

  if (authState.status === "checking") {
    return <HomeLoadingFallback />;
  }

  if (authState.status === "error") {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#06090f] px-4 text-white">
        <div className="w-full max-w-md rounded-3xl border border-white/[0.09] bg-[#0d131d] p-7 shadow-2xl">
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-amber-300">
            Lỗi kết nối xác thực
          </p>
          <h1 className="mt-2 text-xl font-bold text-white">
            Không thể kiểm tra trạng thái phiên đăng nhập
          </h1>
          <p className="mt-2 text-sm leading-6 text-text-secondary">
            {authState.error ?? "Máy chủ tạm thời không phản hồi. Vui lòng thử lại."}
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => {
                setAuthState({ status: "checking", session: null, error: null });
                void verifySession();
              }}
              className="rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-[#04152d]"
            >
              Thử lại
            </button>
            <button
              type="button"
              onClick={() => {
                clearAuthSession();
                setAuthState({ status: "guest", session: null, error: null });
              }}
              className="rounded-xl border border-white/12 bg-[#151e2c] px-4 py-2.5 text-sm font-semibold text-white"
            >
              Xem trang công khai
            </button>
          </div>
        </div>
      </main>
    );
  }

  if (authState.status === "guest" || !authState.session) {
    return <GuestLanding />;
  }

  return (
    <SignedInHome
      session={authState.session}
      deepLinkIncidentId={deepLinkIncidentId}
      deepLinkRoute={deepLinkRoute}
    />
  );
}

export default function HomePage() {
  return (
    <Suspense fallback={<HomeLoadingFallback />}>
      <HomePageContent />
    </Suspense>
  );
}
