/**
 * File: api.ts
 * Standardized to production level by 8-step process
 * Original purpose: Typed frontend API client for the CityPulse backend
 */

export type Role = "CITIZEN" | "MODERATOR" | "OFFICIAL" | "ADMIN";
export type UserRole = Role;

export type ApiIncidentStatus =
  | "REPORTED"
  | "CONFIRMED"
  | "IN_PROGRESS"
  | "RESOLVED"
  | "REJECTED";

export type UiIncidentStatus =
  | "reported"
  | "confirmed"
  | "in_progress"
  | "resolved"
  | "rejected";

export type Severity = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";

export type SlaStatus = "ON_TRACK" | "AT_RISK" | "BREACHED" | "MET";

export type ImageRole = "BEFORE_EVIDENCE" | "AFTER_PROOF";

export type DashboardStats = {
  totalIncidents: number;
  reported: number;
  confirmed: number;
  inProgress: number;
  resolved: number;
  rejected: number;
};

export type DailyTrend = {
  day: string;
  total: number;
};

export type DistrictBreakdown = {
  district: string;
  total: number;
};

export type CategoryBreakdownItem = {
  category: string;
  total: number;
};

export type DistrictBacklogItem = {
  district: string;
  openIncidents: number;
  breachedIncidents: number;
  atRiskIncidents: number;
};

export type SlaMetrics = {
  totalOpen: number;
  onTrack: number;
  atRisk: number;
  breached: number;
  resolvedWithinSla: number;
  resolvedTotal: number;
  slaComplianceRate: number;
  districtBacklog?: DistrictBacklogItem[];
};

export type AuthSession = {
  token: string;
  userId: string;
  fullName: string;
  email: string;
  role: Role;
  phone?: string | null;
  avatarUrl?: string | null;
  civicXp?: number;
};

export type UpdateProfileInput = {
  fullName: string;
  phone?: string | null;
  avatarUrl?: string | null;
};

export type ChangePasswordInput = {
  currentPassword: string;
  newPassword: string;
};

export type ForgotPasswordResponse = {
  message: string;
  devResetToken?: string | null;
};

export type ResetPasswordInput = {
  token: string;
  newPassword: string;
};

export type UserSummary = {
  id: string;
  fullName: string;
  email: string;
  role: Role;
  createdAt: string;
  phone?: string | null;
  active?: boolean;
  civicXp?: number;
};

type IncidentResponse = {
  id: string;
  title: string;
  description: string;
  category: string;
  severity: Severity;
  status: ApiIncidentStatus;
  district: string;
  address: string;
  latitude: number;
  longitude: number;
  createdAt: string;
  reporterId: string;
  reporterName: string;
  assignedToId?: string | null;
  assignedToName?: string | null;
  resolutionNote?: string | null;
  resolvedAt?: string | null;
  images?: IncidentImage[];
  votes: number;
  comments: number;
  slaDueAt?: string | null;
  slaStatus?: SlaStatus | null;
  reopenCount?: number;
  citizenVerified?: boolean | null;
  citizenVerifiedAt?: string | null;
  citizenVerificationNote?: string | null;
  updatedAt?: string | null;
};

export type Incident = {
  id: string;
  title: string;
  description: string;
  category: string;
  severity: Severity;
  status: UiIncidentStatus;
  district: string;
  address: string;
  latitude: number;
  longitude: number;
  createdAt: string;
  reporterId: string;
  reporterName: string;
  assignedToId?: string | null;
  assignedToName?: string | null;
  resolutionNote?: string | null;
  resolvedAt?: string | null;
  images: IncidentImage[];
  votes: number;
  comments: number;
  slaDueAt?: string | null;
  slaStatus?: SlaStatus | null;
  reopenCount?: number;
  citizenVerified?: boolean | null;
  citizenVerifiedAt?: string | null;
  citizenVerificationNote?: string | null;
  updatedAt?: string | null;
};

export type IncidentImage = {
  id: string;
  imageUrl: string;
  originalFilename: string | null;
  contentType: string | null;
  sizeBytes: number;
  aiCategory: string | null;
  aiSeverity: Severity | null;
  aiConfidence: number | null;
  displayOrder: number;
  createdAt: string;
  imageRole?: ImageRole | null;
  imageWidth?: number | null;
  imageHeight?: number | null;
  aiDetectionsJson?: string | null;
  aiModelVersion?: string | null;
  aiLatencyMs?: number | null;
};

export type Comment = {
  id: string;
  authorId: string;
  authorName: string;
  authorAvatarUrl: string | null;
  parentCommentId: string | null;
  body: string | null;
  createdAt: string;
  attachments: CommentAttachment[];
  reactions: CommentReactionSummary[];
};

export type CommentAttachmentType = "IMAGE" | "ICON";

export type CommentAttachment = {
  id: string;
  type: CommentAttachmentType;
  mediaUrl: string | null;
  icon: string | null;
  originalFilename: string | null;
  contentType: string | null;
  sizeBytes: number;
};

export type CommentReactionType = "LIKE" | "LOVE" | "CARE" | "HAHA" | "WOW" | "SAD" | "ANGRY";

export type CommentReactionSummary = {
  reactionType: CommentReactionType;
  count: number;
  reactedByCurrentUser: boolean;
};

export type CreateCommentInput = {
  body?: string;
  parentCommentId?: string | null;
  icon?: string | null;
  images?: File[];
};

type CommentResponse = Omit<Comment, "attachments" | "reactions"> & {
  attachments?: CommentAttachment[] | null;
  reactions?: CommentReactionSummary[] | null;
};

export type StatusHistoryEntry = {
  id: string;
  oldStatus: UiIncidentStatus | null;
  newStatus: UiIncidentStatus;
  note: string | null;
  createdAt: string;
  changedById: string | null;
  changedByName: string | null;
};

export type VoteResult = {
  votes: number;
  status: UiIncidentStatus;
};

export type NotificationType =
  | "INCIDENT_CREATED"
  | "INCIDENT_COMMENTED"
  | "INCIDENT_VOTED"
  | "INCIDENT_CONFIRMED"
  | "INCIDENT_STATUS_CHANGED"
  | "INCIDENT_ASSIGNED"
  | "INCIDENT_REOPENED"
  | "SLA_ALERT"
  | "RESOLUTION_VERIFIED"
  | "AREA_ALERT";

export type RoutePoint = {
  latitude: number;
  longitude: number;
};

export type RouteStep = {
  instruction: string;
  distanceMeters: number;
  durationSeconds: number;
};

export type RouteResponse = {
  distanceMeters: number;
  durationSeconds: number;
  mode: "osrm" | "fallback" | string;
  geometry: RoutePoint[];
  steps: RouteStep[];
};

export type CivicHotspot = {
  district: string;
  openCount: number;
  criticalCount: number;
  topCategory: string;
};

export type CivicInsightsResponse = {
  totalIncidents: number;
  openIncidents: number;
  resolvedIncidents: number;
  resolutionRatePercent: number;
  avgResolutionHours: number;
  slaCompliancePercent: number;
  hotspots: CivicHotspot[];
  recentVerifiedCount: number;
};

export type WatchStatusResponse = {
  watching: boolean;
  watcherCount: number;
};

export type WatchedArea = {
  id: string;
  label: string;
  district: string;
  latitude: number | null;
  longitude: number | null;
  radiusMeters: number;
  matchingOpenCount: number;
  createdAt: string;
};

export type CreateWatchedAreaInput = {
  label: string;
  district: string;
  latitude?: number | null;
  longitude?: number | null;
  radiusMeters?: number;
};

export type NotificationItem = {
  id: string;
  incidentId: string | null;
  type: NotificationType;
  title: string;
  message: string;
  read: boolean;
  readAt: string | null;
  createdAt: string;
};

export type NotificationSummary = {
  unreadCount: number;
};

export type UpdateIncidentStatusInput = {
  status: ApiIncidentStatus;
  note?: string;
};

export type UpdateIncidentInput = {
  title: string;
  description: string;
  category: string;
  severity: Severity;
  district: string;
  address: string;
  latitude: number;
  longitude: number;
};

export type HeatmapPoint = {
  latitude: number;
  longitude: number;
  intensity: number;
};

export type DuplicateCheckParams = {
  latitude: number;
  longitude: number;
  category?: string;
  radiusMeters?: number;
};

export type PriorityArea = {
  district: string;
  score: number;
  totalIncidents: number;
  openIncidents: number;
  criticalCount: number;
  highCount: number;
  breachedSlaCount: number;
  totalVotes: number;
  oldestOpenDays: number;
  priorityLevel: string;
  reason: string;
  topIncidentId: string | null;
  topIncidentTitle: string | null;
};

export type AuditLogEntry = {
  id: string;
  incidentId: string | null;
  actorId: string | null;
  actorName?: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  summary: string;
  metadataJson?: string | null;
  createdAt: string;
};

export type NotificationOutboxEntry = {
  id: string;
  userId: string | null;
  channel: "EMAIL" | "PUSH" | string;
  recipient: string;
  subject: string;
  body: string;
  status: "SENT" | "SIMULATED" | "FAILED" | string;
  errorMessage?: string | null;
  createdAt: string;
};

export type BadgeItem = {
  code: string;
  name: string;
  description: string;
  earned: boolean;
};

export type MyGamification = {
  userId: string;
  fullName: string;
  civicXp: number;
  rank: number;
  badges: BadgeItem[];
  reportsCount: number;
  votesCount: number;
  verificationsCount: number;
};

export type LeaderboardUser = {
  userId: string;
  fullName: string;
  civicXp: number;
  rank: number;
  topBadge?: string;
};

export type DistrictActivity = {
  district: string;
  totalIncidents: number;
  resolvedIncidents: number;
};

export type LeaderboardResponse = {
  topCitizens: LeaderboardUser[];
  topDistricts: DistrictActivity[];
};

export type AiDetection = {
  label: string;
  category: string;
  severity: Severity;
  confidence: number;
  box: {
    x1: number;
    y1: number;
    x2: number;
    y2: number;
  };
};

export type AiDetectionResponse = {
  category: string;
  severity: Severity;
  confidence: number;
  summary: string;
  detections: AiDetection[];
  imageWidth?: number | null;
  imageHeight?: number | null;
  modelVersion?: string | null;
  inferenceMs?: number | null;
  mockMode?: boolean | null;
};

export type RegisterInput = {
  fullName: string;
  email: string;
  password: string;
};

export type LoginInput = {
  email: string;
  password: string;
};

export type SocialLoginInput = {
  provider: "GOOGLE" | "FACEBOOK";
  accessToken: string;
};

export type CreateIncidentInput = {
  title: string;
  description: string;
  category: string;
  severity: Severity;
  district: string;
  address: string;
  latitude: number;
  longitude: number;
  images?: File[];
  aiCategory?: string | null;
  aiSeverity?: Severity | null;
  aiConfidence?: number | null;
  aiDetectionsJson?: string | null;
  imageWidth?: number | null;
  imageHeight?: number | null;
};

export type IncidentFilterParams = {
  status?: ApiIncidentStatus;
  district?: string;
  category?: string;
  severity?: Severity;
  q?: string;
  minVotes?: number;
  minComments?: number;
  minAiConfidence?: number;
  from?: string;
  to?: string;
  assignedToId?: string;
};

export type AddressSearchInput = {
  query: string;
  district?: string;
  latitude?: number | null;
  longitude?: number | null;
  limit?: number;
};

export type AddressSuggestion = {
  placeId: string;
  displayName: string;
  district: string;
  latitude: number;
  longitude: number;
  matchedQuery: string;
};

export type ReverseGeocodingResult = {
  displayName: string;
  district: string;
  latitude: number;
  longitude: number;
};

export class ApiError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

export type RequestOptions = {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  body?: BodyInit | null;
  headers?: HeadersInit;
  token?: string | null;
  skipAuthExpiredEvent?: boolean;
};

const DEFAULT_API_BASE_URL = "http://localhost:8080";
const AUTH_STORAGE_KEY = "citypulse_auth";
export const AUTH_EXPIRED_EVENT = "citypulse:auth-expired";
export const AUTH_CHANGED_EVENT = "citypulse:auth-changed";

function dispatchAuthEvent(eventName: string): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(eventName));
  }
}

function handleUnauthorizedResponse(path: string, hasBearerToken: boolean, skipEvent = false): void {
  if (!hasBearerToken) {
    return;
  }
  if (path.startsWith("/api/auth/login") || path.startsWith("/api/auth/register")) {
    return;
  }
  clearAuthSession();
  if (!skipEvent) {
    dispatchAuthEvent(AUTH_EXPIRED_EVENT);
  }
}

export function getApiBaseUrl(): string {
  const value = process.env.NEXT_PUBLIC_API_BASE_URL?.trim();
  return value && value.length > 0 ? value.replace(/\/$/, "") : DEFAULT_API_BASE_URL;
}

export function getMediaUrl(path: string): string {
  if (path.startsWith("http://") || path.startsWith("https://") || path.startsWith("data:")) {
    return path;
  }
  return `${getApiBaseUrl()}${path.startsWith("/") ? path : `/${path}`}`;
}

async function requestJson<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { method = "GET", body = null, headers = {}, token = null, skipAuthExpiredEvent = false } = options;
  const requestHeaders = new Headers(headers);

  if (!requestHeaders.has("Content-Type") && body && !(body instanceof FormData)) {
    requestHeaders.set("Content-Type", "application/json");
  }
  if (token) {
    requestHeaders.set("Authorization", `Bearer ${token}`);
  }

  let response: Response;
  try {
    response = await fetch(`${getApiBaseUrl()}${path}`, {
      method,
      body,
      headers: requestHeaders,
      cache: "no-store",
    });
  } catch {
    throw new ApiError(
      "Không thể kết nối tới máy chủ CityPulse. Vui lòng kiểm tra kết nối mạng và thử lại.",
      0,
    );
  }

  if (response.status === 401) {
    handleUnauthorizedResponse(path, Boolean(token), skipAuthExpiredEvent);
  }

  if (!response.ok) {
    const message = await parseErrorMessage(response);
    throw new ApiError(message, response.status);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  const text = await response.text();
  if (!text) {
    return undefined as T;
  }

  return JSON.parse(text) as T;
}

function defaultStatusMessage(status: number): string {
  switch (status) {
    case 400:
      return "Dữ liệu gửi lên không hợp lệ. Vui lòng kiểm tra lại.";
    case 401:
      return "Phiên đăng nhập đã hết hạn hoặc không hợp lệ. Vui lòng đăng nhập lại.";
    case 403:
      return "Bạn không có quyền thực hiện thao tác này.";
    case 404:
      return "Không tìm thấy dữ liệu được yêu cầu.";
    case 409:
      return "Dữ liệu bị trùng lặp hoặc xung đột trạng thái.";
    case 429:
      return "Bạn thao tác quá nhanh. Vui lòng thử lại sau ít phút.";
    default:
      return status >= 500
        ? "Hệ thống máy chủ đang gặp sự cố. Vui lòng thử lại sau."
        : `Yêu cầu thất bại (mã ${status}).`;
  }
}

async function parseErrorMessage(response: Response): Promise<string> {
  try {
    const payload = (await response.json()) as { message?: string; error?: string };
    const msg = payload.message?.trim();
    if (msg) {
      return msg;
    }
    return defaultStatusMessage(response.status);
  } catch {
    return defaultStatusMessage(response.status);
  }
}

function toUiIncidentStatus(status: ApiIncidentStatus): UiIncidentStatus {
  return status.toLowerCase() as UiIncidentStatus;
}

function normalizeIncident(response: IncidentResponse): Incident {
  return {
    ...response,
    status: toUiIncidentStatus(response.status),
    images: response.images ?? [],
  };
}

function normalizeComment(comment: CommentResponse): Comment {
  return {
    ...comment,
    attachments: comment.attachments ?? [],
    reactions: comment.reactions ?? [],
  };
}

function normalizeStatusHistoryEntry(
  entry: Omit<StatusHistoryEntry, "oldStatus" | "newStatus"> & {
    oldStatus: ApiIncidentStatus | null;
    newStatus: ApiIncidentStatus;
  },
): StatusHistoryEntry {
  return {
    ...entry,
    oldStatus: entry.oldStatus ? toUiIncidentStatus(entry.oldStatus) : null,
    newStatus: toUiIncidentStatus(entry.newStatus),
  };
}

function normalizeSession(session: AuthSession): AuthSession {
  return {
    token: session.token,
    userId: session.userId,
    fullName: (session.fullName ?? "").trim(),
    email: (session.email ?? "").trim().toLowerCase(),
    role: session.role,
    phone: session.phone ?? null,
    avatarUrl: session.avatarUrl ?? null,
    civicXp: session.civicXp ?? 0,
  };
}

/**
 * Fetches dashboard summary statistics for operations users.
 */
export function getDashboardStats(token?: string | null, days?: number): Promise<DashboardStats> {
  const query = days ? `?days=${days}` : "";
  return requestJson<DashboardStats>(`/api/dashboard/stats${query}`, { token });
}

/**
 * Fetches daily incident trend points.
 */
export async function getDashboardTrends(token?: string | null, days?: number): Promise<DailyTrend[]> {
  const query = days ? `?days=${days}` : "";
  const response = await requestJson<Array<{ day: string; total: number }>>(`/api/dashboard/trends${query}`, {
    token,
  });
  return response.map((item) => ({
    day: item.day,
    total: item.total,
  }));
}

/**
 * Fetches top district breakdown for dashboard highlights.
 */
export function getDashboardAreas(token?: string | null, days?: number): Promise<DistrictBreakdown[]> {
  const query = days ? `?days=${days}` : "";
  return requestJson<DistrictBreakdown[]>(`/api/dashboard/areas${query}`, { token });
}

export function getCategoryBreakdown(token?: string | null, days?: number): Promise<CategoryBreakdownItem[]> {
  const query = days ? `?days=${days}` : "";
  return requestJson<CategoryBreakdownItem[]>(`/api/dashboard/categories${query}`, { token });
}

export function getSlaMetrics(token?: string | null, days?: number): Promise<SlaMetrics> {
  const query = days ? `?days=${days}` : "";
  return requestJson<SlaMetrics>(`/api/dashboard/sla${query}`, { token });
}

/**
 * Registers a new CityPulse account and returns a session payload.
 */
export async function register(input: RegisterInput): Promise<AuthSession> {
  const response = await requestJson<AuthSession>("/api/auth/register", {
    method: "POST",
    body: JSON.stringify(input),
  });
  return normalizeSession(response);
}

/**
 * Signs in an existing user and returns a session payload.
 */
export async function login(input: LoginInput): Promise<AuthSession> {
  const response = await requestJson<AuthSession>("/api/auth/login", {
    method: "POST",
    body: JSON.stringify(input),
  });
  return normalizeSession(response);
}

/**
 * Signs in with a social provider token and returns a session payload.
 */
export async function loginWithSocial(input: SocialLoginInput): Promise<AuthSession> {
  const response = await requestJson<AuthSession>("/api/auth/social", {
    method: "POST",
    body: JSON.stringify(input),
  });
  return normalizeSession(response);
}

/**
 * Fetches the authenticated user session details.
 */
export async function getCurrentSession(token?: string | null): Promise<AuthSession> {
  const response = await requestJson<AuthSession>("/api/auth/me", { token });
  return normalizeSession(response);
}

/**
 * Revokes the current JWT session on the server and clears local session state (best-effort).
 */
export async function logoutSession(token?: string | null): Promise<void> {
  const authToken = token ?? readAuthToken();
  try {
    if (authToken) {
      await requestJson<{ message?: string }>("/api/auth/logout", {
        method: "POST",
        token: authToken,
        skipAuthExpiredEvent: true,
      });
    }
  } catch {
    // Best-effort revocation: always clear local session even if token already expired or server unreachable
  } finally {
    clearAuthSession();
  }
}

/**
 * Increments user's token version to revoke all active sessions across devices, then clears local session.
 */
export async function logoutAllSessions(token?: string | null): Promise<{ message: string }> {
  const authToken = token ?? readAuthToken();
  if (!authToken) {
    clearAuthSession();
    return { message: "Đã đăng xuất khỏi tất cả thiết bị." };
  }
  try {
    return await requestJson<{ message: string }>("/api/auth/logout-all", {
      method: "POST",
      token: authToken,
      skipAuthExpiredEvent: true,
    });
  } finally {
    clearAuthSession();
  }
}

export async function updateProfile(input: UpdateProfileInput, token: string): Promise<AuthSession> {
  const response = await requestJson<AuthSession>("/api/auth/profile", {
    method: "PUT",
    token,
    body: JSON.stringify(input),
  });
  return normalizeSession(response);
}

export async function uploadAvatar(file: File, token: string): Promise<AuthSession> {
  const form = new FormData();
  form.set("file", file);
  const response = await requestJson<AuthSession>("/api/auth/profile/avatar", {
    method: "POST",
    token,
    body: form,
  });
  return normalizeSession(response);
}

export function changePassword(input: ChangePasswordInput, token: string): Promise<{ message: string }> {
  return requestJson<{ message: string }>("/api/auth/change-password", {
    method: "POST",
    token,
    body: JSON.stringify(input),
  });
}

export function forgotPassword(email: string): Promise<ForgotPasswordResponse> {
  return requestJson<ForgotPasswordResponse>("/api/auth/forgot-password", {
    method: "POST",
    body: JSON.stringify({ email }),
  });
}

export function resetPassword(input: ResetPasswordInput): Promise<{ message: string }> {
  return requestJson<{ message: string }>("/api/auth/reset-password", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

/**
 * Returns the current user's incidents.
 */
export async function getMyIncidents(token: string): Promise<Incident[]> {
  const response = await requestJson<IncidentResponse[]>("/api/incidents/mine", { token });
  return response.map(normalizeIncident);
}

/**
 * Returns a public list of incidents, optionally filtered.
 */
export async function getIncidents(filters?: IncidentFilterParams): Promise<Incident[]> {
  const searchParams = new URLSearchParams();
  if (filters?.status) searchParams.set("status", filters.status);
  if (filters?.district) searchParams.set("district", filters.district);
  if (filters?.category) searchParams.set("category", filters.category);
  if (filters?.severity) searchParams.set("severity", filters.severity);
  if (filters?.q?.trim()) searchParams.set("q", filters.q.trim());
  if (filters?.minVotes !== undefined) searchParams.set("minVotes", String(filters.minVotes));
  if (filters?.minComments !== undefined) searchParams.set("minComments", String(filters.minComments));
  if (filters?.minAiConfidence !== undefined) searchParams.set("minAiConfidence", String(filters.minAiConfidence));
  if (filters?.from) searchParams.set("from", filters.from);
  if (filters?.to) searchParams.set("to", filters.to);
  if (filters?.assignedToId) searchParams.set("assignedToId", filters.assignedToId);

  const query = searchParams.size > 0 ? `?${searchParams.toString()}` : "";
  const response = await requestJson<IncidentResponse[]>(`/api/incidents${query}`);
  return response.map(normalizeIncident);
}

export function getHeatmapPoints(): Promise<HeatmapPoint[]> {
  return requestJson<HeatmapPoint[]>("/api/incidents/heatmap");
}

export async function checkDuplicates(params: DuplicateCheckParams): Promise<Incident[]> {
  const searchParams = new URLSearchParams({
    latitude: String(params.latitude),
    longitude: String(params.longitude),
  });
  if (params.category) {
    searchParams.set("category", params.category);
  }
  if (params.radiusMeters !== undefined) {
    searchParams.set("radiusMeters", String(params.radiusMeters));
  }
  const response = await requestJson<IncidentResponse[]>(`/api/incidents/duplicates?${searchParams.toString()}`);
  return response.map(normalizeIncident);
}

/**
 * Returns a single incident by identifier.
 */
export async function getIncident(id: string): Promise<Incident> {
  const response = await requestJson<IncidentResponse>(`/api/incidents/${id}`);
  return normalizeIncident(response);
}

export async function updateIncident(id: string, input: UpdateIncidentInput, token: string): Promise<Incident> {
  const response = await requestJson<IncidentResponse>(`/api/incidents/${id}`, {
    method: "PUT",
    token,
    body: JSON.stringify(input),
  });
  return normalizeIncident(response);
}

export async function deleteIncident(id: string, token: string): Promise<void> {
  await requestJson<void>(`/api/incidents/${id}`, {
    method: "DELETE",
    token,
  });
}

export async function uploadResolutionProof(
  id: string,
  input: { images: File[]; note?: string; markResolved?: boolean },
  token: string,
): Promise<Incident> {
  const form = new FormData();
  input.images.forEach((image) => form.append("images", image));
  if (input.note?.trim()) {
    form.set("note", input.note.trim());
  }
  if (input.markResolved !== undefined) {
    form.set("markResolved", String(input.markResolved));
  }
  const response = await requestJson<IncidentResponse>(`/api/incidents/${id}/resolution-proof`, {
    method: "POST",
    token,
    body: form,
  });
  return normalizeIncident(response);
}

export async function verifyResolution(
  id: string,
  input: { confirmed: boolean; note?: string },
  token: string,
): Promise<Incident> {
  const response = await requestJson<IncidentResponse>(`/api/incidents/${id}/verify-resolution`, {
    method: "POST",
    token,
    body: JSON.stringify(input),
  });
  return normalizeIncident(response);
}

/**
 * Returns comments for an incident.
 */
export function getIncidentComments(id: string, token?: string | null): Promise<Comment[]> {
  return requestJson<CommentResponse[]>(`/api/incidents/${id}/comments`, { token }).then((comments) =>
    comments.map(normalizeComment),
  );
}

/**
 * Returns status history entries for an incident.
 */
export function getIncidentHistory(id: string): Promise<StatusHistoryEntry[]> {
  return requestJson<
    Array<
      Omit<StatusHistoryEntry, "oldStatus" | "newStatus"> & {
        oldStatus: ApiIncidentStatus | null;
        newStatus: ApiIncidentStatus;
      }
    >
  >(`/api/incidents/${id}/history`).then((entries) => entries.map(normalizeStatusHistoryEntry));
}

/**
 * Casts a vote for the specified incident.
 */
export async function voteForIncident(id: string, token: string): Promise<VoteResult> {
  const response = await requestJson<{ votes: number; status: ApiIncidentStatus }>(
    `/api/incidents/${id}/votes`,
    {
      method: "POST",
      token,
    },
  );
  return {
    votes: response.votes,
    status: toUiIncidentStatus(response.status),
  };
}

/**
 * Creates a new comment for an incident.
 */
export function createIncidentComment(id: string, input: CreateCommentInput, token: string): Promise<Comment> {
  const form = new FormData();

  if (input.body?.trim()) {
    form.set("body", input.body.trim());
  }
  if (input.parentCommentId) {
    form.set("parentCommentId", input.parentCommentId);
  }
  if (input.icon?.trim()) {
    form.set("icon", input.icon.trim());
  }
  input.images?.forEach((image) => form.append("images", image));

  return requestJson<CommentResponse>(`/api/incidents/${id}/comments`, {
    method: "POST",
    token,
    body: form,
  }).then(normalizeComment);
}

export function setCommentReaction(
  incidentId: string,
  commentId: string,
  reactionType: CommentReactionType,
  token: string,
): Promise<CommentReactionSummary[]> {
  return requestJson<CommentReactionSummary[]>(`/api/incidents/${incidentId}/comments/${commentId}/reactions`, {
    method: "POST",
    token,
    body: JSON.stringify({ reactionType }),
  });
}

/**
 * Creates a new incident report.
 */
export async function createIncident(input: CreateIncidentInput, token: string): Promise<Incident> {
  if (input.images && input.images.length > 0) {
    const form = new FormData();
    form.set("title", input.title);
    form.set("description", input.description);
    form.set("category", input.category);
    form.set("severity", input.severity);
    form.set("district", input.district);
    form.set("address", input.address);
    form.set("latitude", String(input.latitude));
    form.set("longitude", String(input.longitude));

    if (input.aiCategory) {
      form.set("aiCategory", input.aiCategory);
    }
    if (input.aiSeverity) {
      form.set("aiSeverity", input.aiSeverity);
    }
    if (input.aiConfidence !== null && input.aiConfidence !== undefined) {
      form.set("aiConfidence", String(input.aiConfidence));
    }
    if (input.aiDetectionsJson) {
      form.set("aiDetectionsJson", input.aiDetectionsJson);
    }
    if (input.imageWidth !== null && input.imageWidth !== undefined) {
      form.set("imageWidth", String(input.imageWidth));
    }
    if (input.imageHeight !== null && input.imageHeight !== undefined) {
      form.set("imageHeight", String(input.imageHeight));
    }

    input.images.forEach((image) => form.append("images", image));

    const response = await requestJson<IncidentResponse>("/api/incidents", {
      method: "POST",
      token,
      body: form,
    });
    return normalizeIncident(response);
  }

  const response = await requestJson<IncidentResponse>("/api/incidents", {
    method: "POST",
    token,
    body: JSON.stringify({
      title: input.title,
      description: input.description,
      category: input.category,
      severity: input.severity,
      district: input.district,
      address: input.address,
      latitude: input.latitude,
      longitude: input.longitude,
    }),
  });
  return normalizeIncident(response);
}

/**
 * Updates the lifecycle status of an incident for operations users.
 */
export async function updateIncidentStatus(
  id: string,
  input: UpdateIncidentStatusInput,
  token: string,
): Promise<Incident> {
  const response = await requestJson<IncidentResponse>(`/api/incidents/${id}/status`, {
    method: "PATCH",
    token,
    body: JSON.stringify(input),
  });
  return normalizeIncident(response);
}

export function getAdminUsers(token: string): Promise<UserSummary[]> {
  return requestJson<UserSummary[]>("/api/admin/users", { token });
}

export function getAssignableUsers(token: string): Promise<UserSummary[]> {
  return requestJson<UserSummary[]>("/api/admin/users/assignable", { token });
}

export function updateUserRole(userId: string, role: Role, token: string): Promise<UserSummary> {
  return requestJson<UserSummary>(`/api/admin/users/${userId}/role`, {
    method: "PATCH",
    token,
    body: JSON.stringify({ role }),
  });
}

export function toggleUserActive(userId: string, active: boolean, token: string): Promise<UserSummary> {
  return requestJson<UserSummary>(`/api/admin/users/${userId}/active`, {
    method: "PATCH",
    token,
    body: JSON.stringify({ active }),
  });
}

export async function assignIncident(
  incidentId: string,
  assignedToUserId: string,
  note: string | undefined,
  token: string,
): Promise<Incident> {
  const response = await requestJson<IncidentResponse>(`/api/admin/incidents/${incidentId}/assign`, {
    method: "PATCH",
    token,
    body: JSON.stringify({ assignedToUserId, note: note?.trim() || null }),
  });
  return normalizeIncident(response);
}

export function getPriorityAreas(token: string): Promise<PriorityArea[]> {
  return requestJson<PriorityArea[]>("/api/admin/priority-areas", { token });
}

export async function bulkUpdateStatus(
  incidentIds: string[],
  status: ApiIncidentStatus,
  note: string | undefined,
  token: string,
): Promise<Incident[]> {
  const response = await requestJson<IncidentResponse[]>("/api/admin/incidents/bulk-status", {
    method: "PATCH",
    token,
    body: JSON.stringify({ incidentIds, status, note: note?.trim() || null }),
  });
  return response.map(normalizeIncident);
}

export async function bulkAssign(
  incidentIds: string[],
  assignedToUserId: string,
  note: string | undefined,
  token: string,
): Promise<Incident[]> {
  const response = await requestJson<IncidentResponse[]>("/api/admin/incidents/bulk-assign", {
    method: "PATCH",
    token,
    body: JSON.stringify({ incidentIds, assignedToUserId, note: note?.trim() || null }),
  });
  return response.map(normalizeIncident);
}

export function getAuditLogs(
  token: string,
  params?: { incidentId?: string; limit?: number },
): Promise<AuditLogEntry[]> {
  const searchParams = new URLSearchParams();
  if (params?.incidentId) searchParams.set("incidentId", params.incidentId);
  if (params?.limit) searchParams.set("limit", String(params.limit));
  const query = searchParams.size > 0 ? `?${searchParams.toString()}` : "";
  return requestJson<AuditLogEntry[]>(`/api/admin/audit-logs${query}`, { token });
}

export function getOutbox(token: string, limit = 30): Promise<NotificationOutboxEntry[]> {
  return requestJson<NotificationOutboxEntry[]>(`/api/admin/outbox?limit=${limit}`, { token });
}

export async function exportIncidentsCsv(
  token: string,
  filters?: { status?: ApiIncidentStatus; district?: string; severity?: Severity; q?: string },
): Promise<Blob> {
  const searchParams = new URLSearchParams();
  if (filters?.status) searchParams.set("status", filters.status);
  if (filters?.district) searchParams.set("district", filters.district);
  if (filters?.severity) searchParams.set("severity", filters.severity);
  if (filters?.q?.trim()) searchParams.set("q", filters.q.trim());

  const query = searchParams.size > 0 ? `?${searchParams.toString()}` : "";
  let response: Response;
  try {
    response = await fetch(`${getApiBaseUrl()}/api/admin/incidents/export${query}`, {
      headers: {
        Authorization: `Bearer ${token}`,
      },
      cache: "no-store",
    });
  } catch {
    throw new ApiError(
      "Không thể kết nối tới máy chủ để xuất báo cáo CSV. Vui lòng thử lại.",
      0,
    );
  }
  if (response.status === 401) {
    handleUnauthorizedResponse(`/api/admin/incidents/export${query}`, Boolean(token));
  }
  if (!response.ok) {
    const message = await parseErrorMessage(response);
    throw new ApiError(message, response.status);
  }
  return response.blob();
}

export function getMyGamification(token: string): Promise<MyGamification> {
  return requestJson<MyGamification>("/api/gamification/me", { token });
}

export function getLeaderboard(limit = 10): Promise<LeaderboardResponse> {
  return requestJson<LeaderboardResponse>(`/api/gamification/leaderboard?limit=${limit}`);
}

/**
 * Sends an uploaded image to the Java backend, which forwards it to the YOLO service.
 */
export function detectIncidentImage(image: File, token: string): Promise<AiDetectionResponse> {
  const form = new FormData();
  form.set("image", image);
  return requestJson<AiDetectionResponse>("/api/ai/detect", {
    method: "POST",
    token,
    body: form,
  });
}

export function searchAddressSuggestions(input: AddressSearchInput): Promise<AddressSuggestion[]> {
  const searchParams = new URLSearchParams({
    q: input.query.trim(),
  });

  if (input.district?.trim()) {
    searchParams.set("district", input.district.trim());
  }
  if (input.latitude !== null && input.latitude !== undefined) {
    searchParams.set("latitude", String(input.latitude));
  }
  if (input.longitude !== null && input.longitude !== undefined) {
    searchParams.set("longitude", String(input.longitude));
  }
  if (input.limit) {
    searchParams.set("limit", String(input.limit));
  }

  return requestJson<AddressSuggestion[]>(`/api/geocoding/search?${searchParams.toString()}`);
}

export function reverseGeocode(latitude: number, longitude: number): Promise<ReverseGeocodingResult> {
  const searchParams = new URLSearchParams({
    latitude: String(latitude),
    longitude: String(longitude),
  });
  return requestJson<ReverseGeocodingResult>(`/api/geocoding/reverse?${searchParams.toString()}`);
}

/**
 * Fetches driving directions and turn-by-turn steps between two coordinates.
 */
export function fetchRouteDirections(
  fromLat: number,
  fromLon: number,
  toLat: number,
  toLon: number,
): Promise<RouteResponse> {
  const searchParams = new URLSearchParams({
    fromLat: String(fromLat),
    fromLon: String(fromLon),
    toLat: String(toLat),
    toLon: String(toLon),
  });
  return requestJson<RouteResponse>(`/api/geocoding/route?${searchParams.toString()}`);
}

/**
 * Fetches public real-time civic transparency insights.
 */
export function fetchCivicInsights(): Promise<CivicInsightsResponse> {
  return requestJson<CivicInsightsResponse>("/api/incidents/civic-insights");
}

function resolveRequiredToken(token?: string | null): string {
  const authToken = token ?? readAuthToken();
  if (!authToken) {
    throw new ApiError("Vui lòng đăng nhập để sử dụng tính năng này.", 401);
  }
  return authToken;
}

/**
 * Returns incidents currently watched/followed by the signed-in user.
 */
export async function fetchWatchedIncidents(token?: string | null): Promise<Incident[]> {
  const authToken = resolveRequiredToken(token);
  const response = await requestJson<IncidentResponse[]>("/api/incidents/watched", {
    token: authToken,
  });
  return response.map(normalizeIncident);
}

/**
 * Returns watch status and watcher count for a single incident.
 */
export function fetchIncidentWatchStatus(
  id: string,
  token?: string | null,
): Promise<WatchStatusResponse> {
  const authToken = resolveRequiredToken(token);
  return requestJson<WatchStatusResponse>(`/api/incidents/${id}/watch-status`, {
    token: authToken,
  });
}

/**
 * Subscribes the current user to status updates for an incident.
 */
export function watchIncident(id: string, token?: string | null): Promise<WatchStatusResponse> {
  const authToken = resolveRequiredToken(token);
  return requestJson<WatchStatusResponse>(`/api/incidents/${id}/watch`, {
    method: "POST",
    token: authToken,
  });
}

/**
 * Unsubscribes the current user from an incident watchlist.
 */
export function unwatchIncident(id: string, token?: string | null): Promise<WatchStatusResponse> {
  const authToken = resolveRequiredToken(token);
  return requestJson<WatchStatusResponse>(`/api/incidents/${id}/watch`, {
    method: "DELETE",
    token: authToken,
  });
}

/**
 * Returns watched areas configured by the signed-in user.
 */
export function fetchWatchedAreas(token?: string | null): Promise<WatchedArea[]> {
  const authToken = resolveRequiredToken(token);
  return requestJson<WatchedArea[]>("/api/watch-areas", {
    token: authToken,
  });
}

/**
 * Creates a watched neighbourhood/district alert area.
 */
export function createWatchedArea(
  payload: CreateWatchedAreaInput,
  token?: string | null,
): Promise<WatchedArea> {
  const authToken = resolveRequiredToken(token);
  return requestJson<WatchedArea>("/api/watch-areas", {
    method: "POST",
    token: authToken,
    body: JSON.stringify(payload),
  });
}

/**
 * Deletes a watched area belonging to the signed-in user.
 */
export function deleteWatchedArea(id: string, token?: string | null): Promise<void> {
  const authToken = resolveRequiredToken(token);
  return requestJson<void>(`/api/watch-areas/${id}`, {
    method: "DELETE",
    token: authToken,
  });
}

export function getNotifications(token: string, limit = 20): Promise<NotificationItem[]> {
  return requestJson<NotificationItem[]>(`/api/notifications?limit=${limit}`, { token });
}

export function getNotificationSummary(token: string): Promise<NotificationSummary> {
  return requestJson<NotificationSummary>("/api/notifications/summary", { token });
}

export function markNotificationRead(id: string, token: string): Promise<NotificationItem> {
  return requestJson<NotificationItem>(`/api/notifications/${id}/read`, {
    method: "PATCH",
    token,
  });
}

export function markAllNotificationsRead(token: string): Promise<NotificationSummary> {
  return requestJson<NotificationSummary>("/api/notifications/read-all", {
    method: "PATCH",
    token,
  });
}

export type IncidentStreamHandlers = {
  onIncidentChanged?: (incident: Incident) => void;
  onIncidentDeleted?: (incidentId: string) => void;
  onCommentCreated?: (payload: { incidentId?: string; commentId?: string; comment?: unknown }) => void;
  onVoteUpdated?: (payload: { incidentId: string; votes: number; status?: ApiIncidentStatus }) => void;
  onSlaAlert?: (payload: { incidentId?: string; title?: string; message?: string }) => void;
  onNotificationCreated?: (payload: { userId?: string; title?: string; notification?: unknown }) => void;
  onError?: (error: Event) => void;
};

export function subscribeIncidentStream(handlers: IncidentStreamHandlers): EventSource {
  const source = new EventSource(`${getApiBaseUrl()}/api/realtime/incidents`);

  source.addEventListener("incident.changed", (event) => {
    try {
      const payload = JSON.parse((event as MessageEvent<string>).data) as IncidentResponse;
      handlers.onIncidentChanged?.(normalizeIncident(payload));
    } catch {
      // Ignore malformed SSE payload
    }
  });

  source.addEventListener("incident.deleted", (event) => {
    try {
      const raw = (event as MessageEvent<string>).data;
      const parsed = JSON.parse(raw) as string | { id?: string; incidentId?: string };
      const id = typeof parsed === "string" ? parsed : parsed.incidentId ?? parsed.id;
      if (id) {
        handlers.onIncidentDeleted?.(id);
      }
    } catch {
      // Ignore malformed SSE payload
    }
  });

  source.addEventListener("comment.created", (event) => {
    try {
      const payload = JSON.parse((event as MessageEvent<string>).data) as {
        incidentId?: string;
        commentId?: string;
        comment?: unknown;
      };
      handlers.onCommentCreated?.(payload);
    } catch {
      // Ignore malformed SSE payload
    }
  });

  source.addEventListener("vote.updated", (event) => {
    try {
      const payload = JSON.parse((event as MessageEvent<string>).data) as {
        incidentId: string;
        votes: number;
        status?: ApiIncidentStatus;
      };
      handlers.onVoteUpdated?.(payload);
    } catch {
      // Ignore malformed SSE payload
    }
  });

  source.addEventListener("sla.alert", (event) => {
    try {
      const payload = JSON.parse((event as MessageEvent<string>).data) as {
        incidentId?: string;
        title?: string;
        message?: string;
      };
      handlers.onSlaAlert?.(payload);
    } catch {
      // Ignore malformed SSE payload
    }
  });

  source.addEventListener("notification.created", (event) => {
    try {
      const payload = JSON.parse((event as MessageEvent<string>).data) as {
        userId?: string;
        title?: string;
      };
      handlers.onNotificationCreated?.(payload);
    } catch {
      // Ignore malformed SSE payload
    }
  });

  if (handlers.onError) {
    source.onerror = handlers.onError;
  }

  return source;
}

export function subscribeIncidentEvents(
  onIncidentChanged: (incident: Incident) => void,
  onError?: (error: Event) => void,
): EventSource {
  return subscribeIncidentStream({
    onIncidentChanged,
    onError,
  });
}

/**
 * Returns the stored session, if any. Safe on the server.
 */
export function readAuthSession(): AuthSession | null {
  if (typeof window === "undefined") {
    return null;
  }

  const raw = window.localStorage.getItem(AUTH_STORAGE_KEY);
  if (!raw) {
    return null;
  }

  try {
    const parsed = JSON.parse(raw) as AuthSession;
    return normalizeSession(parsed);
  } catch {
    window.localStorage.removeItem(AUTH_STORAGE_KEY);
    return null;
  }
}

/**
 * Returns a browser token if present. Safe on the server.
 */
export function readAuthToken(): string | null {
  return readAuthSession()?.token ?? null;
}

/**
 * Persists the authenticated session in browser storage.
 */
export function writeAuthSession(session: AuthSession): void {
  if (typeof window === "undefined") {
    return;
  }
  window.localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(normalizeSession(session)));
  dispatchAuthEvent(AUTH_CHANGED_EVENT);
}

/**
 * Persists a browser token for follow-up requests.
 */
export function writeAuthToken(token: string): void {
  const current = readAuthSession();
  if (current) {
    writeAuthSession({ ...current, token });
  } else if (typeof window !== "undefined") {
    window.localStorage.setItem(
      AUTH_STORAGE_KEY,
      JSON.stringify({
        token,
        userId: "",
        fullName: "",
        email: "",
        role: "CITIZEN" as Role,
      }),
    );
    dispatchAuthEvent(AUTH_CHANGED_EVENT);
  }
}

/**
 * Clears the stored browser session.
 */
export function clearAuthSession(): void {
  if (typeof window === "undefined") {
    return;
  }
  window.localStorage.removeItem(AUTH_STORAGE_KEY);
  dispatchAuthEvent(AUTH_CHANGED_EVENT);
}
