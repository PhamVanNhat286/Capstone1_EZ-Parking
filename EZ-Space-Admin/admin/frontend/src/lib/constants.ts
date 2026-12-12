export const ROLE: Record<string, string> = {
  customer: 'Khách hàng',
  manager: 'Chủ bãi',
  admin: 'Quản trị viên'
};

export const USER: Record<string, string> = {
  active: 'Hoạt động',
  inactive: 'Tạm ngưng',
  banned: 'Bị khóa'
};

export const LOT: Record<string, string> = {
  pending: 'Chờ duyệt',
  active: 'Hoạt động',
  inactive: 'Tạm ngừng',
  rejected: 'Từ chối'
};

export const SLOT_STATUS: Record<string, string> = {
  available: 'Trống',
  holding: 'Đang giữ chỗ',
  occupied: 'Đã có xe đỗ',
  unavailable: 'Ngưng sử dụng'
};

export const SLOT_TYPE: Record<string, string> = {
  standard: 'Tiêu chuẩn',
  ev_charging: 'Trạm sạc EV',
  large: 'Xe lớn / SUV',
  disabled: 'Ưu tiên KT'
};

export const RES: Record<string, string> = {
  holding: 'Giữ chỗ',
  paid: 'Đã cọc',
  entered: 'Đã vào',
  completed: 'Hoàn thành',
  cancelled: 'Đã hủy',
  forfeited: 'No-show',
  refunded: 'Đã hoàn'
};

export const PAY_PROVIDER: Record<string, string> = {
  vnpay: 'VNPay (Sandbox)',
  momo: 'Ví MoMo',
  card: 'Thẻ quốc tế',
  bank: 'Chuyển khoản ngân hàng',
  wallet: 'Ví EZ-Space'
};

export const PAY_TYPE: Record<string, string> = {
  deposit: 'Tiền cọc',
  final: 'Tất toán',
  refund: 'Hoàn tiền'
};

export const PAY_STATUS: Record<string, string> = {
  pending: 'Chờ xử lý',
  success: 'Thành công',
  failed: 'Thất bại',
  refunded: 'Đã hoàn'
};

export const MANAGER_ACTION: Record<string, string> = {
  lot_created: 'Tạo bãi đỗ',
  lot_updated: 'Cập nhật bãi',
  slot_updated: 'Cập nhật ô đỗ',
  pricing_updated: 'Cập nhật bảng giá',
  reservation_cancelled: 'Hủy đặt chỗ',
  report_viewed: 'Xem báo cáo',
  APPROVE_LOT: 'Duyệt mở bãi đỗ',
  REJECT_LOT: 'Từ chối mở bãi đỗ',
  CREATE_SLOT: 'Admin thêm ô đỗ mới',
  APPROVE_SLOT: 'Admin duyệt ô đỗ mới',
  REJECT_SLOT: 'Admin từ chối ô đỗ mới',
  UPDATE_SLOT: 'Cập nhật trạng thái ô đỗ',
  slot_deleted: 'Xóa ô đỗ',
  CHECK_IN: 'Xác nhận xe vào bãi',
  CHECK_OUT: 'Xác nhận xe ra bãi',
  LOT_STATUS_CHANGED: 'Đổi trạng thái bãi đỗ',
  USER_STATUS_CHANGED: 'Đổi trạng thái tài khoản',
  HOLD_SPOT: 'Giữ chỗ đặt lịch',
  AUTO_CANCEL_HOLD_EXPIRED: 'Tự động hủy giữ chỗ quá hạn',
  AUTO_FORFEIT_ARRIVAL_EXPIRED: 'Tự động thu cọc quá hạn đến bãi',
  PLATFORM_SETTINGS_UPDATED: 'Cập nhật cấu hình nền tảng'
};

export const ACTION_BADGE_MAP: Record<string, string> = {
  APPROVE_LOT: 'bg-green-100 text-green-700',
  APPROVE_SLOT: 'bg-green-100 text-green-700',
  CREATE_SLOT: 'bg-brand-tint text-brand',
  lot_created: 'bg-green-100 text-green-700',
  HOLD_SPOT: 'bg-brand-tint text-brand',
  UPDATE_SLOT: 'bg-brand-tint text-brand',
  slot_updated: 'bg-brand-tint text-brand',
  pricing_updated: 'bg-brand-tint text-brand',
  lot_updated: 'bg-brand-tint text-brand',
  report_viewed: 'bg-slate-100 text-slate-700',
  USER_STATUS_CHANGED: 'bg-amber-100 text-amber-800',
  LOT_STATUS_CHANGED: 'bg-amber-100 text-amber-800',
  AUTO_CANCEL_HOLD_EXPIRED: 'bg-amber-100 text-amber-800',
  AUTO_FORFEIT_ARRIVAL_EXPIRED: 'bg-red-100 text-red-700',
  REJECT_LOT: 'bg-red-100 text-red-700',
  REJECT_SLOT: 'bg-red-100 text-red-700',
  slot_deleted: 'bg-red-100 text-red-700',
  CHECK_IN: 'bg-green-100 text-green-700',
  CHECK_OUT: 'bg-brand-tint text-brand',
  reservation_cancelled: 'bg-red-100 text-red-700',
  PLATFORM_SETTINGS_UPDATED: 'bg-brand-tint text-brand'
};

export const COLORS: Record<string, string> = {
  active: 'ok',
  available: 'ok',
  success: 'ok',
  completed: 'ok',
  entered: 'ok',
  paid: 'brand',
  admin: 'brand',
  manager: 'warn',
  customer: 'muted',
  pending: 'warn',
  holding: 'warn',
  inactive: 'muted',
  unavailable: 'muted',
  refunded: 'muted',
  cancelled: 'bad',
  rejected: 'bad',
  banned: 'bad',
  forfeited: 'bad',
  occupied: 'bad',
  failed: 'bad',
  ok: 'ok',
  warn: 'warn',
  bad: 'bad',
  brand: 'brand',
  muted: 'muted',
  deposit: 'brand',
  final: 'ok',
  refund: 'warn'
};

