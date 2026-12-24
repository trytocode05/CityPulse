import { Platform } from "react-native";

export type Severity = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
export type Role = "CITIZEN" | "MODERATOR" | "OFFICIAL" | "ADMIN";
export type SlaStatus = "ON_TRACK" | "AT_RISK" | "BREACHED" | "MET";
export type ImageRole = "BEFORE_EVIDENCE" | "AFTER_PROOF";

export type AuthSession = {
  token: string;
  userId: string;
  fullName: string;
  email: string;
  role: Role;
  phone?: string | null;
  avatarUrl?: string | null;
  civicXp?: number | null;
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

export type UpdateProfileInput = {
  fullName: string;
  phone?: string | null;
  avatarUrl?: string | null;
};

export type ChangePasswordInput = {
  currentPassword: string;
  newPassword: string;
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
  imageRole?: ImageRole | string | null;
  imageWidth?: number | null;
  imageHeight?: number | null;
  aiDetectionsJson?: string | null;
  aiModelVersion?: string | null;
  aiLatencyMs?: number | null;
};

export type Incident = {
  id: string;
  title: string;
  description: string;
  category: string;
  severity: Severity;
  status: string;
  district: string;
  address: string;
  latitude: number;
  longitude: number;
  createdAt: string;
  reporterId?: string;
  reporterName?: string;
  assignedToId?: string | null;
  assignedToName?: string | null;
  resolutionNote?: string | null;
  resolvedAt?: string | null;
  images?: IncidentImage[];
  votes: number;
  comments: number;
  slaDueAt?: string | null;
  slaStatus?: SlaStatus | string | null;
  reopenCount?: number | null;
  citizenVerified?: boolean | null;
  citizenVerifiedAt?: string | null;
  citizenVerificationNote?: string | null;
  updatedAt?: string | null;
};

export type StatusHistoryEntry = {
  id: string;
  oldStatus: string | null;
  newStatus: string;
  note: string | null;
  createdAt: string;
  changedById: string | null;
  changedByName: string | null;
};

export type VoteResult = {
  votes: number;
  status: string;
};

export type CommentAttachment = {
  id: string;
  type: "IMAGE" | "ICON" | string;
  mediaUrl: string | null;
  icon: string | null;
  originalFilename: string | null;
  contentType: string | null;
  sizeBytes: number;
};

export type CommentReactionSummary = {
  reactionType: string;
  count: number;
  reactedByCurrentUser: boolean;
};

export type CommentItem = {
  id: string;
  authorId: string;
  authorName: string;
  authorAvatarUrl?: string | null;
  parentCommentId?: string | null;
  body: string;
  createdAt: string;
  attachments?: CommentAttachment[];
  reactions?: CommentReactionSummary[];
};

export type NotificationItem = {
  id: string;
  incidentId: string | null;
  type: string;
  title: string;
  message: string;
  read: boolean;
  readAt: string | null;
  createdAt: string;
};

export type NotificationSummary = {
  unreadCount: number;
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

export type CreateIncidentInput = {
  title: string;
  description: string;
  category: string;
  severity: Severity;
  district: string;
  address: string;
  latitude: number;
  longitude: number;
  image?: {
    uri: string;
    name: string;
    type: string;
    width?: number | null;
    height?: number | null;
  } | null;
  aiCategory?: string | null;
  aiSeverity?: Severity | null;
  aiConfidence?: number | null;
  aiDetectionsJson?: string | null;
  imageWidth?: number | null;
  imageHeight?: number | null;
};

export type GamificationBadge = {
  code?: string;
  name?: string;
  title?: string;
  description?: string;
  icon?: string;
  earned?: boolean;
  earnedAt?: string | null;
};

export type GamificationProfile = {
  userId: string;
  fullName: string;
  civicXp: number;
  rank: string | number;
  badges: GamificationBadge[];
  reportsCount: number;
  votesCount: number;
  verificationsCount: number;
};

export class ApiError extends Error {
  readonly status: number;
  readonly isNetworkError: boolean;

  constructor(message: string, status: number, isNetworkError = false) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.isNetworkError = isNetworkError;
  }
}

type RequestOptions = {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  token?: string | null;
  body?: BodyInit | null;
  headers?: HeadersInit;
};

const DEFAULT_API_BASE_URL =
  Platform.OS === "android" ? "http://10.0.2.2:8080" : "http://localhost:8080";

export function getApiBaseUrl(): string {
  const value = process.env.EXPO_PUBLIC_API_BASE_URL?.trim();
  return value && value.length > 0 ? value.replace(/\/$/, "") : DEFAULT_API_BASE_URL;
}

export function resolveMediaUrl(pathOrUrl: string | null | undefined): string | null {
  if (!pathOrUrl) {
    return null;
  }
  const trimmed = pathOrUrl.trim();
  if (!trimmed) {
    return null;
  }
  if (/^https?:\/\//i.test(trimmed) || trimmed.startsWith("file://") || trimmed.startsWith("data:")) {
    return trimmed;
  }
  const normalizedPath = trimmed.startsWith("/") ? trimmed : `/${trimmed}`;
  return `${getApiBaseUrl()}${normalizedPath}`;
}

export function isOfflineOrNetworkError(error: unknown): boolean {
  if (error instanceof ApiError) {
    return error.isNetworkError || error.status === 0 || error.status >= 502;
  }
  if (error instanceof TypeError) {
    return true;
  }
  return false;
}

function formatHttpStatusFallback(status: number): string {
  switch (status) {
    case 400:
      return "Dữ liệu gửi lên không hợp lệ. Vui lòng kiểm tra lại.";
    case 401:
      return "Phiên đăng nhập đã hết hạn hoặc thông tin chưa đúng. Vui lòng đăng nhập lại.";
    case 403:
      return "Bạn không có quyền thực hiện thao tác này hoặc tài khoản đang bị khóa.";
    case 404:
      return "Không tìm thấy dữ liệu yêu cầu.";
    case 409:
      return "Dữ liệu bị trùng hoặc xung đột trạng thái xử lý.";
    case 413:
      return "Tệp ảnh quá lớn. Vui lòng chọn ảnh nhẹ hơn.";
    case 429:
      return "Bạn thao tác quá nhanh. Vui lòng thử lại sau giây lát.";
    default:
      return status >= 500
        ? `Máy chủ đang gặp sự cố (mã ${status}). Vui lòng thử lại sau.`
        : `Yêu cầu thất bại (mã ${status}).`;
  }
}

async function parseErrorMessage(response: Response): Promise<string> {
  try {
    const raw = await response.text();
    if (!raw.trim()) {
      return formatHttpStatusFallback(response.status);
    }
    const payload = JSON.parse(raw) as { message?: string; error?: string };
    const message = payload.message?.trim() || payload.error?.trim();
    if (!message) {
      return formatHttpStatusFallback(response.status);
    }
    return localizeKnownServerMessage(message, response.status);
  } catch {
    return formatHttpStatusFallback(response.status);
  }
}

function localizeKnownServerMessage(message: string, status: number): string {
  const lower = message.toLowerCase();
  if (lower.includes("bad credentials") || lower.includes("invalid email or password")) {
    return "Email hoặc mật khẩu không chính xác.";
  }
  if (lower.includes("email already")) {
    return "Email này đã được đăng ký trước đó.";
  }
  if (lower.includes("disabled") || lower.includes("inactive") || lower.includes("banned")) {
    return "Tài khoản của bạn đã bị vô hiệu hóa. Vui lòng liên hệ quản trị viên.";
  }
  if (lower.includes("please sign in")) {
    return "Vui lòng đăng nhập để tiếp tục.";
  }
  if (status === 401 && lower.includes("unauthorized")) {
    return "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.";
  }
  return message;
}

async function requestJson<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { method = "GET", token = null, body = null, headers = {} } = options;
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
      headers: requestHeaders,
      body,
    });
  } catch {
    throw new ApiError(
      "Không thể kết nối tới máy chủ CityPulse. Kiểm tra mạng hoặc địa chỉ API.",
      0,
      true,
    );
  }

  if (!response.ok) {
    throw new ApiError(await parseErrorMessage(response), response.status);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  const text = await response.text();
  if (!text.trim()) {
    return undefined as T;
  }

  return JSON.parse(text) as T;
}

export function login(input: LoginInput): Promise<AuthSession> {
  return requestJson<AuthSession>("/api/auth/login", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function register(input: RegisterInput): Promise<AuthSession> {
  return requestJson<AuthSession>("/api/auth/register", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function getMe(token: string): Promise<AuthSession> {
  return requestJson<AuthSession>("/api/auth/me", { token });
}

export function updateProfile(input: UpdateProfileInput, token: string): Promise<AuthSession> {
  return requestJson<AuthSession>("/api/auth/profile", {
    method: "PUT",
    token,
    body: JSON.stringify(input),
  });
}

export function changePassword(
  input: ChangePasswordInput,
  token: string,
): Promise<{ message?: string } | void> {
  return requestJson<{ message?: string } | void>("/api/auth/change-password", {
    method: "POST",
    token,
    body: JSON.stringify(input),
  });
}

export function getPublicIncidents(): Promise<Incident[]> {
  return requestJson<Incident[]>("/api/incidents");
}

export function getMyIncidents(token: string): Promise<Incident[]> {
  return requestJson<Incident[]>("/api/incidents/mine", { token });
}

export function getIncident(id: string): Promise<Incident> {
  return requestJson<Incident>(`/api/incidents/${id}`);
}

export function getIncidentDetail(id: string): Promise<Incident> {
  return getIncident(id);
}

export function getIncidentHistory(id: string): Promise<StatusHistoryEntry[]> {
  return requestJson<StatusHistoryEntry[]>(`/api/incidents/${id}/history`);
}

export function getNearbyIncidents(
  latitude: number,
  longitude: number,
  radiusMeters = 3000,
): Promise<Incident[]> {
  const params = new URLSearchParams({
    latitude: String(latitude),
    longitude: String(longitude),
    radiusMeters: String(radiusMeters),
  });
  return requestJson<Incident[]>(`/api/incidents/nearby?${params.toString()}`);
}

export function checkDuplicates(
  latitude: number,
  longitude: number,
  category?: string,
  radiusMeters = 150,
): Promise<Incident[]> {
  const params = new URLSearchParams({
    latitude: String(latitude),
    longitude: String(longitude),
    radiusMeters: String(radiusMeters),
  });
  if (category) {
    params.set("category", category);
  }
  return requestJson<Incident[]>(`/api/incidents/duplicates?${params.toString()}`);
}

export function voteIncident(incidentId: string, token: string): Promise<VoteResult> {
  return requestJson<VoteResult>(`/api/incidents/${incidentId}/votes`, {
    method: "POST",
    token,
  });
}

export function listComments(incidentId: string, token?: string | null): Promise<CommentItem[]> {
  return requestJson<CommentItem[]>(`/api/incidents/${incidentId}/comments`, {
    token: token ?? null,
  });
}

export function addComment(
  incidentId: string,
  input: { body: string; parentCommentId?: string | null; icon?: string | null },
  token: string,
): Promise<CommentItem> {
  return requestJson<CommentItem>(`/api/incidents/${incidentId}/comments`, {
    method: "POST",
    token,
    body: JSON.stringify(input),
  });
}

export function verifyResolution(
  incidentId: string,
  input: { confirmed: boolean; note?: string | null },
  token: string,
): Promise<Incident> {
  return requestJson<Incident>(`/api/incidents/${incidentId}/verify-resolution`, {
    method: "POST",
    token,
    body: JSON.stringify(input),
  });
}

export function detectIncidentImage(
  image: { uri: string; name: string; type: string },
  token: string,
): Promise<AiDetectionResponse> {
  const form = new FormData();
  form.append("image", image as never);
  return requestJson<AiDetectionResponse>("/api/ai/detect", {
    method: "POST",
    token,
    body: form,
  });
}

export function createIncident(input: CreateIncidentInput, token: string): Promise<Incident> {
  const form = new FormData();
  form.append("title", input.title);
  form.append("description", input.description);
  form.append("category", input.category);
  form.append("severity", input.severity);
  form.append("district", input.district);
  form.append("address", input.address);
  form.append("latitude", String(input.latitude));
  form.append("longitude", String(input.longitude));

  if (input.aiCategory) {
    form.append("aiCategory", input.aiCategory);
  }
  if (input.aiSeverity) {
    form.append("aiSeverity", input.aiSeverity);
  }
  if (input.aiConfidence !== null && input.aiConfidence !== undefined) {
    form.append("aiConfidence", String(input.aiConfidence));
  }
  if (input.aiDetectionsJson) {
    form.append("aiDetectionsJson", input.aiDetectionsJson);
  }
  if (input.imageWidth) {
    form.append("imageWidth", String(input.imageWidth));
  }
  if (input.imageHeight) {
    form.append("imageHeight", String(input.imageHeight));
  }
  if (input.image) {
    form.append("images", {
      uri: input.image.uri,
      name: input.image.name,
      type: input.image.type,
    } as never);
  }

  return requestJson<Incident>("/api/incidents", {
    method: "POST",
    token,
    body: form,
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

export function markAllNotificationsRead(token: string): Promise<unknown> {
  return requestJson<unknown>("/api/notifications/read-all", {
    method: "PATCH",
    token,
  });
}

export function registerPushDevice(
  input: { platform: "EXPO" | "WEB"; pushToken: string },
  token: string,
): Promise<unknown> {
  return requestJson<unknown>("/api/notifications/devices", {
    method: "POST",
    token,
    body: JSON.stringify(input),
  });
}

export function getMyGamification(token: string): Promise<GamificationProfile> {
  return requestJson<GamificationProfile>("/api/gamification/me", { token });
}
