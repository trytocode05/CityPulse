import type { Severity } from "../api/client";

export const INCIDENT_CATEGORIES = [
  "pothole",
  "flood",
  "garbage",
  "broken_infra",
  "traffic",
  "pollution",
  "other",
] as const;

export type IncidentCategory = (typeof INCIDENT_CATEGORIES)[number];

export const INCIDENT_SEVERITIES: Severity[] = ["LOW", "MEDIUM", "HIGH", "CRITICAL"];

export const CATEGORY_LABELS: Record<IncidentCategory, string> = {
  pothole: "Ổ gà / Hư hỏng đường",
  flood: "Ngập úng",
  garbage: "Rác thải",
  broken_infra: "Hạ tầng hư hỏng",
  traffic: "Sự cố giao thông",
  pollution: "Ô nhiễm môi trường",
  other: "Sự cố khác",
};

export const SEVERITY_LABELS: Record<Severity, string> = {
  LOW: "Thấp",
  MEDIUM: "Trung bình",
  HIGH: "Cao",
  CRITICAL: "Khẩn cấp",
};

export const STATUS_LABELS: Record<string, string> = {
  REPORTED: "Đã tiếp nhận",
  CONFIRMED: "Đã xác nhận",
  IN_PROGRESS: "Đang xử lý",
  RESOLVED: "Đã khắc phục",
  REJECTED: "Từ chối",
};

export const SLA_STATUS_LABELS: Record<string, string> = {
  ON_TRACK: "Đúng hạn SLA",
  AT_RISK: "Sắp hết hạn SLA",
  BREACHED: "Quá hạn SLA",
  MET: "Hoàn thành đúng hạn",
};

export const ROLE_LABELS: Record<string, string> = {
  CITIZEN: "Người dân",
  MODERATOR: "Điều phối viên",
  OFFICIAL: "Cán bộ xử lý",
  ADMIN: "Quản trị viên",
};

export function normalizeCategory(value: string | null | undefined): IncidentCategory {
  if (!value) {
    return "other";
  }
  const normalized = value.trim().toLowerCase();
  return INCIDENT_CATEGORIES.includes(normalized as IncidentCategory)
    ? (normalized as IncidentCategory)
    : "other";
}

export function formatCategoryLabel(category: string | null | undefined): string {
  return CATEGORY_LABELS[normalizeCategory(category)];
}

export function formatSeverityLabel(severity: Severity | string | null | undefined): string {
  if (!severity) {
    return SEVERITY_LABELS.MEDIUM;
  }
  return SEVERITY_LABELS[severity as Severity] ?? severity;
}

export function formatStatusLabel(status: string | null | undefined): string {
  if (!status) {
    return "Không xác định";
  }
  return STATUS_LABELS[status] ?? status.replaceAll("_", " ");
}

export function formatSlaStatusLabel(slaStatus: string | null | undefined): string {
  if (!slaStatus) {
    return "Chưa có SLA";
  }
  return SLA_STATUS_LABELS[slaStatus] ?? slaStatus;
}

export function formatRoleLabel(role: string | null | undefined): string {
  if (!role) {
    return ROLE_LABELS.CITIZEN;
  }
  return ROLE_LABELS[role] ?? role;
}

export function formatDateVi(value: string | null | undefined): string {
  if (!value) {
    return "Chưa cập nhật";
  }
  try {
    return new Date(value).toLocaleString("vi-VN", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return value;
  }
}

export function formatDistanceVi(distanceKmValue: number): string {
  if (!Number.isFinite(distanceKmValue) || distanceKmValue < 0) {
    return "Khoảng cách không xác định";
  }
  if (distanceKmValue < 1) {
    return `Cách ${Math.max(1, Math.round(distanceKmValue * 1000))} m`;
  }
  return `Cách ${distanceKmValue.toFixed(distanceKmValue < 10 ? 1 : 0)} km`;
}

export function formatSlaCountdownVi(slaDueAt: string | null | undefined, status?: string): string {
  if (!slaDueAt) {
    return "Chưa thiết lập hạn xử lý";
  }
  if (status === "RESOLVED") {
    return `Hạn SLA: ${formatDateVi(slaDueAt)}`;
  }
  const dueMs = new Date(slaDueAt).getTime();
  if (Number.isNaN(dueMs)) {
    return formatDateVi(slaDueAt);
  }
  const diffMs = dueMs - Date.now();
  const absHours = Math.floor(Math.abs(diffMs) / (1000 * 60 * 60));
  const absMinutes = Math.floor((Math.abs(diffMs) % (1000 * 60 * 60)) / (1000 * 60));
  if (diffMs < 0) {
    return absHours > 0
      ? `Quá hạn ${absHours} giờ ${absMinutes} phút`
      : `Quá hạn ${Math.max(1, absMinutes)} phút`;
  }
  if (absHours >= 24) {
    const days = Math.floor(absHours / 24);
    const remHours = absHours % 24;
    return `Còn ${days} ngày ${remHours} giờ`;
  }
  return absHours > 0
    ? `Còn ${absHours} giờ ${absMinutes} phút`
    : `Còn ${Math.max(1, absMinutes)} phút`;
}
