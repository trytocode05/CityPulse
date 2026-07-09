import { Platform } from "react-native";

export type Severity = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
export type Role = "CITIZEN" | "MODERATOR" | "OFFICIAL" | "ADMIN";

export type AuthSession = {
  token: string;
  userId: string;
  fullName: string;
  email: string;
  role: Role;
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
  } | null;
  aiCategory?: string | null;
  aiSeverity?: Severity | null;
  aiConfidence?: number | null;
};

export class ApiError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

type RequestOptions = {
  method?: "GET" | "POST" | "PATCH";
  token?: string | null;
  body?: BodyInit | null;
  headers?: HeadersInit;
};

const DEFAULT_API_BASE_URL =
  Platform.OS === "android" ? "http://10.0.2.2:8080" : "http://localhost:8080";

function getApiBaseUrl(): string {
  const value = process.env.EXPO_PUBLIC_API_BASE_URL?.trim();
  return value && value.length > 0 ? value.replace(/\/$/, "") : DEFAULT_API_BASE_URL;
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

  const response = await fetch(`${getApiBaseUrl()}${path}`, {
    method,
    headers: requestHeaders,
    body,
  });

  if (!response.ok) {
    throw new ApiError(await parseErrorMessage(response), response.status);
  }

  return (await response.json()) as T;
}

async function parseErrorMessage(response: Response): Promise<string> {
  try {
    const payload = (await response.json()) as { message?: string };
    return payload.message?.trim() || `Request failed with status ${response.status}`;
  } catch {
    return `Request failed with status ${response.status}`;
  }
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

export function getPublicIncidents(): Promise<Incident[]> {
  return requestJson<Incident[]>("/api/incidents");
}

export function getMyIncidents(token: string): Promise<Incident[]> {
  return requestJson<Incident[]>("/api/incidents/mine", { token });
}

export function getIncident(id: string): Promise<Incident> {
  return requestJson<Incident>(`/api/incidents/${id}`);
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
  if (input.image) {
    form.append("images", input.image as never);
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
