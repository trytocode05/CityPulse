export type IncidentStatus = "reported" | "confirmed" | "in_progress" | "resolved" | "rejected";

export type IncidentItem = {
  id: string;
  title: string;
  category: string;
  severity: "low" | "medium" | "high" | "critical";
  district: string;
  address: string;
  upvotes: number;
  comments: number;
  status: IncidentStatus;
  reportedAt: string;
  reporter: string;
};

export const primaryNav = [
  { href: "/", label: "Bản đồ" },
  { href: "/report", label: "Báo cáo" },
  { href: "/my-reports", label: "Báo cáo của tôi" },
  { href: "/dashboard", label: "Tổng quan" },
  { href: "/profile", label: "Hồ sơ" },
];

export const adminNav = [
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

export const severityLabels = {
  LOW: "Thấp",
  MEDIUM: "Trung bình",
  HIGH: "Cao",
  CRITICAL: "Khẩn cấp",
} as const;

export const slaStatusLabels = {
  ON_TRACK: "Đúng tiến độ",
  AT_RISK: "Sắp quá hạn",
  BREACHED: "Quá hạn SLA",
  MET: "Đạt SLA",
} as const;

export const roleLabels = {
  CITIZEN: "Người dân",
  MODERATOR: "Điều phối viên",
  OFFICIAL: "Cán bộ xử lý",
  ADMIN: "Quản trị viên",
} as const;

export const cityStats = [
  { label: "Tổng sự cố", value: "245", meta: "30 ngày gần nhất" },
  { label: "Tỷ lệ xử lý xong", value: "67%", meta: "Mục tiêu > 70%" },
  { label: "Mới hôm nay", value: "12", meta: "Cập nhật trực tiếp mỗi phút" },
  { label: "Thời gian xử lý TB", value: "3,2 ngày", meta: "Trên toàn bộ khu vực" },
];

export const incidentFeed: IncidentItem[] = [
  {
    id: "INC-1042",
    title: "Ổ gà sâu gần vạch sang đường trước cổng trường",
    category: "Ổ gà",
    severity: "high",
    district: "Quận 3",
    address: "Đường Võ Văn Tần, Phường 5",
    upvotes: 34,
    comments: 6,
    status: "in_progress",
    reportedAt: "15 phút trước",
    reporter: "Ngọc Trần",
  },
  {
    id: "INC-1037",
    title: "Đống rác chắn lối đi trên vỉa hè",
    category: "Rác thải",
    severity: "medium",
    district: "Quận 1",
    address: "Đường Nguyễn Huệ, Bến Nghé",
    upvotes: 18,
    comments: 4,
    status: "confirmed",
    reportedAt: "1 giờ trước",
    reporter: "Minh Lê",
  },
  {
    id: "INC-1026",
    title: "Ngập tại hầm chui khi mưa lớn",
    category: "Ngập nước",
    severity: "critical",
    district: "TP Thủ Đức",
    address: "Hầm chui Xa lộ Hà Nội",
    upvotes: 57,
    comments: 12,
    status: "reported",
    reportedAt: "2 giờ trước",
    reporter: "Anh Phạm",
  },
  {
    id: "INC-1019",
    title: "Mất điện đèn đường trên trục giao thông chính",
    category: "Hạ tầng hư hỏng",
    severity: "medium",
    district: "Bình Thạnh",
    address: "Đường Điện Biên Phủ, Phường 25",
    upvotes: 22,
    comments: 3,
    status: "resolved",
    reportedAt: "Hôm qua",
    reporter: "Thu Hồ",
  },
];

export const dashboardCards = [
  { label: "Chờ xác minh", value: "43", trend: "+8 so với hôm qua" },
  { label: "Đã giao đơn vị", value: "71", trend: "+14 trong tuần này" },
  { label: "Đã xử lý tuần này", value: "89", trend: "+23% theo tuần" },
  { label: "Sự cố khẩn cấp", value: "16", trend: "-3 sau can thiệp" },
];

export const trendSeries = [
  { day: "Th 2", incidents: 28 },
  { day: "Th 3", incidents: 34 },
  { day: "Th 4", incidents: 31 },
  { day: "Th 5", incidents: 42 },
  { day: "Th 6", incidents: 39 },
  { day: "Th 7", incidents: 26 },
  { day: "CN", incidents: 22 },
];

export const categoryBreakdown = [
  { label: "Ổ gà", value: 30, color: "#ff7162" },
  { label: "Ngập nước", value: 22, color: "#85adff" },
  { label: "Rác thải", value: 18, color: "#fecb00" },
  { label: "Hạ tầng hư hỏng", value: 14, color: "#f59e0b" },
  { label: "Giao thông", value: 10, color: "#14b8a6" },
  { label: "Ô nhiễm", value: 6, color: "#a78bfa" },
];

export const statusTimeline = [
  { status: "reported", title: "Người dân gửi báo cáo", time: "09:20, 17/04" },
  { status: "confirmed", title: "Cộng đồng đã xác nhận", time: "10:05, 17/04" },
  { status: "in_progress", title: "Đơn vị vận hành tiếp nhận xử lý", time: "11:18, 17/04" },
  { status: "resolved", title: "Sự cố đã được khắc phục", time: "16:42, 17/04" },
];

export const quickActions = [
  { href: "/report", label: "Tạo báo cáo mới" },
  { href: "/dashboard", label: "Mở tổng quan phân tích" },
  { href: "/admin", label: "Vào khu vực vận hành" },
  { href: "/my-reports", label: "Xem báo cáo của tôi" },
];

export const authHighlights = [
  "Bản đồ sự cố thời gian thực với trạng thái cập nhật liên tục",
  "AI gợi ý loại sự cố từ ảnh tải lên hoặc chụp bằng camera",
  "Tiến trình xử lý rõ ràng từ mỗi báo cáo đến khi đã giải quyết",
];
