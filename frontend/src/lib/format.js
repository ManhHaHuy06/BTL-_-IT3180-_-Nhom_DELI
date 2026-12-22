const vndFormatter = new Intl.NumberFormat("vi-VN", {
  style: "currency",
  currency: "VND"
});

const numberFormatter = new Intl.NumberFormat("vi-VN");

const dateTimeFormatter = new Intl.DateTimeFormat("vi-VN", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit"
});

export function money(value) {
  return vndFormatter.format(Number(value || 0));
}

export function formatNumber(value) {
  return numberFormatter.format(Number(value || 0));
}

export function formatDateTime(value) {
  if (!value) return "—";
  const normalized = typeof value === "string" ? value.replace(" ", "T") : value;
  const date = new Date(normalized);
  if (Number.isNaN(date.getTime())) return String(value);
  return dateTimeFormatter.format(date);
}

export function getUserRoles(user) {
  return user?.roles?.map(x => (typeof x === "string" ? x : x.role_code)) || [];
}

export function getInitials(name) {
  if (!name) return "U";
  const parts = String(name).trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export const ROLE_LABELS = {
  CUSTOMER: "Khách hàng",
  CS_AGENT: "Nhân viên CSKH",
  CS_MANAGER: "Quản lý CSKH",
  DELIVERY_STAFF: "Nhân viên vận chuyển",
  CASHIER: "Nhân viên thu ngân"
};

export const ORDER_STATUS_META = {
  PENDING_PAYMENT: { label: "Chờ thanh toán", tone: "warning" },
  CONFIRMED: { label: "Đã xác nhận", tone: "info" },
  PREPARING: { label: "Đang chuẩn bị", tone: "info" },
  READY_FOR_DELIVERY: { label: "Chuẩn bị giao hàng", tone: "info" },
  DELIVERING: { label: "Đang giao hàng", tone: "info" },
  DELIVERED: { label: "Đã giao", tone: "success" },
  COMPLETED: { label: "Hoàn thành", tone: "success" },
  CANCELLED: { label: "Đã hủy", tone: "danger" },
  DELIVERY_FAILED: { label: "Giao thất bại", tone: "danger" }
};

export const PAYMENT_STATUS_META = {
  UNPAID: { label: "Chưa thanh toán", tone: "neutral" },
  PENDING: { label: "Chờ thanh toán", tone: "warning" },
  PAID: { label: "Đã thanh toán", tone: "success" },
  FAILED: { label: "Thanh toán lỗi", tone: "danger" },
  REFUNDED: { label: "Đã hoàn tiền", tone: "neutral" }
};

export const DELIVERY_STATUS_META = {
  WAITING_ASSIGNMENT: { label: "Chờ phân công", tone: "neutral" },
  ASSIGNED: { label: "Đã phân công", tone: "warning" },
  PICKED_UP: { label: "Đã lấy hàng", tone: "info" },
  DELIVERING: { label: "Đang giao", tone: "info" },
  DELIVERED: { label: "Đã giao", tone: "success" },
  FAILED: { label: "Giao thất bại", tone: "danger" },
  RETURNED: { label: "Hoàn hàng", tone: "danger" }
};

export const TICKET_STATUS_META = {
  OPEN: { label: "Đang mở", tone: "info" },
  IN_PROGRESS: { label: "Đang xử lý", tone: "warning" },
  WAITING_CUSTOMER: { label: "Chờ khách hàng", tone: "warning" },
  RESOLVED: { label: "Đã giải quyết", tone: "success" },
  CLOSED: { label: "Đã đóng", tone: "neutral" }
};

export const TICKET_PRIORITY_META = {
  LOW: { label: "Thấp", tone: "neutral" },
  MEDIUM: { label: "Trung bình", tone: "info" },
  HIGH: { label: "Cao", tone: "warning" },
  URGENT: { label: "Khẩn cấp", tone: "danger" }
};

export const TICKET_TYPE_LABELS = {
  INFORMATION: "Thông tin",
  ORDER_SUPPORT: "Hỗ trợ đơn hàng",
  COMPLAINT: "Khiếu nại",
  RETURN_REFUND: "Đổi trả / Hoàn tiền",
  OTHER: "Khác"
};

export const PROMO_STATUS_META = {
  DRAFT: { label: "Nháp", tone: "neutral" },
  ACTIVE: { label: "Đang áp dụng", tone: "success" },
  ENDED: { label: "Đã kết thúc", tone: "neutral" },
  INACTIVE: { label: "Tạm dừng", tone: "warning" }
};

export const PROMO_TYPE_LABELS = {
  PERCENT: "Giảm theo %",
  FIXED_AMOUNT: "Giảm số tiền cố định",
  BUY_X_GET_Y: "Mua X tặng Y",
  FREE_SHIPPING: "Miễn phí vận chuyển"
};

export const TIER_META = {
  STANDARD: { label: "Tiêu chuẩn", tone: "neutral" },
  SILVER: { label: "Bạc", tone: "info" },
  GOLD: { label: "Vàng", tone: "warning" },
  PLATINUM: { label: "Bạch kim", tone: "brand" }
};

export const CHANNEL_LABELS = {
  ONLINE: "Trực tuyến",
  POS: "Tại quầy"
};

export function resolveStatusMeta(map, key) {
  return map[key] || { label: key || "—", tone: "neutral" };
}
