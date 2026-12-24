import type { NotificationType, Role, Severity, SlaStatus } from "@/lib/api";

export type IncidentStatus = "reported" | "confirmed" | "in_progress" | "resolved" | "rejected";

export type NavItem = {
  href: string;
  label: string;
};

export const primaryNav: NavItem[] = [
  { href: "/", label: "Bản đồ" },
  { href: "/report", label: "Báo cáo" },
  { href: "/my-reports", label: "Báo cáo của tôi" },
  { href: "/dashboard", label: "Tổng quan" },
  { href: "/profile", label: "Hồ sơ" },
];

export const adminNav: NavItem[] = [
  { href: "/admin", label: "Vận hành" },
  { href: "/dashboard", label: "Phân tích" },
  { href: "/my-reports", label: "Góc người dùng" },
  { href: "/profile", label: "Hồ sơ cá nhân" },
];

export const categoryLabels: Record<string, string> = {
  pothole: "Ổ gà, mặt đường hỏng",
  flood: "Ngập nước",
  garbage: "Rác thải",
  broken_infra: "Hạ tầng hư hỏng",
  traffic: "Giao thông bất thường",
  pollution: "Ô nhiễm",
  other: "Khác",
};

export function formatCategoryLabel(category: string): string {
  return categoryLabels[category] ?? category.replaceAll("_", " ");
}

export const statusLabels: Record<IncidentStatus, string> = {
  reported: "Mới báo cáo",
  confirmed: "Đã xác nhận",
  in_progress: "Đang xử lý",
  resolved: "Đã xử lý",
  rejected: "Từ chối",
};

export const severityLabels: Record<Severity, string> = {
  LOW: "Thấp",
  MEDIUM: "Trung bình",
  HIGH: "Cao",
  CRITICAL: "Khẩn cấp",
};

export const slaStatusLabels: Record<SlaStatus, string> = {
  ON_TRACK: "Đúng tiến độ",
  AT_RISK: "Sắp quá hạn",
  BREACHED: "Quá hạn SLA",
  MET: "Đạt SLA",
};

export const roleLabels: Record<Role, string> = {
  CITIZEN: "Người dân",
  MODERATOR: "Điều phối viên",
  OFFICIAL: "Cán bộ xử lý",
  ADMIN: "Quản trị viên",
};

export const notificationTypeLabels: Record<NotificationType, string> = {
  INCIDENT_CREATED: "Sự cố mới",
  INCIDENT_COMMENTED: "Bình luận mới",
  INCIDENT_VOTED: "Xác nhận cộng đồng",
  INCIDENT_CONFIRMED: "Đã xác nhận",
  INCIDENT_STATUS_CHANGED: "Cập nhật trạng thái",
  INCIDENT_ASSIGNED: "Phân công xử lý",
  INCIDENT_REOPENED: "Mở lại sự cố",
  SLA_ALERT: "Cảnh báo SLA",
  RESOLUTION_VERIFIED: "Xác minh hoàn tất",
  AREA_ALERT: "Cảnh báo khu vực",
};

export const authHighlights: string[] = [
  "Bản đồ sự cố thời gian thực với trạng thái cập nhật liên tục",
  "AI gợi ý loại sự cố từ ảnh tải lên hoặc chụp bằng camera",
  "Chỉ đường trực tiếp đến hiện trường và theo dõi khu vực quan tâm",
];
