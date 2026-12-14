import { parseBookingTime } from "./booking-time";

export type Voucher = {
  id: string;
  code: string;
  title: string;
  discount: string;
  discountType: "percent" | "fixed" | "free_hour" | "cashback";
  discountValue: number;
  category: "all" | "weekend" | "ev" | "new" | "airport";
  badge: string;
  badgeColor: string;
  description: string;
  minSpend?: string;
  expiry: string;
  applicableLots: string;
};

export type VoucherContext = {
  lotId?: string | null;
  lotName?: string | null;
  vehicleType?: string | null;
  hours?: number;
  startTime?: string | null;
  paymentMethod?: "wallet" | "vnpay" | "bank" | null;
  isFirstBooking?: boolean;
};

export const VOUCHERS: Voucher[] = [
  {
    id: "v1",
    code: "CUOITUAN20",
    title: "Giảm 20% Phí Giữ Chỗ Cuối Tuần",
    discount: "-20%",
    discountType: "percent",
    discountValue: 20,
    category: "weekend",
    badge: "Cuối tuần",
    badgeColor: "bg-amber-50 text-amber-700 border-amber-200",
    description: "Giảm trực tiếp 20% phí đỗ xe cho mọi lượt đặt bãi vào Thứ 7 và Chủ Nhật.",
    minSpend: "Đơn bất kỳ",
    expiry: "30/12/2026",
    applicableLots: "Tất cả các bãi đỗ EZ-Space",
  },
  {
    id: "v2",
    code: "EVSACFREE",
    title: "Tặng 1 Giờ Sạc Nhanh Xe Điện EV",
    discount: "Free 1h",
    discountType: "free_hour",
    discountValue: 1,
    category: "ev",
    badge: "Sạc EV",
    badgeColor: "bg-emerald-50 text-emerald-700 border-emerald-200",
    description: "Miễn phí 1 giờ đỗ/sạc điện tại trụ sạc nhanh 60kW chuẩn Châu Âu khi đặt chỗ trước.",
    minSpend: "Xe điện (EV)",
    expiry: "15/12/2026",
    applicableLots: "Bãi Cầu Rồng & Hải Châu A",
  },
  {
    id: "v3",
    code: "EZSPACE15K",
    title: "Giảm 15.000₫ Cho Tài Xế Mới",
    discount: "-15.000₫",
    discountType: "fixed",
    discountValue: 15_000,
    category: "new",
    badge: "Bạn mới",
    badgeColor: "bg-blue-50 text-blue-700 border-blue-200",
    description: "Món quà chào mừng tài xế mới gia nhập cộng đồng đỗ xe thông minh EZ-Space Đà Nẵng.",
    minSpend: "Lần đặt chỗ đầu tiên",
    expiry: "31/12/2026",
    applicableLots: "Toàn bộ hệ thống bãi đỗ",
  },
  {
    id: "v4",
    code: "VNPAYHOAN",
    title: "Hoàn 100% Cọc Qua VNPay / Ví",
    discount: "Hoàn 100%",
    discountType: "cashback",
    discountValue: 100,
    category: "all",
    badge: "Ví điện tử",
    badgeColor: "bg-pink-50 text-pink-700 border-pink-200",
    description: "Tự động hoàn 100% tiền cọc (50.000₫) về tài khoản nguồn khi quét mã QR vào bãi đúng giờ.",
    minSpend: "Thanh toán trực tuyến",
    expiry: "Vô thời hạn",
    applicableLots: "Tất cả các bãi đỗ",
  },
  {
    id: "v5",
    code: "SANBAY30",
    title: "Giảm 30% Gửi Xe Sân Bay (>24h)",
    discount: "-30%",
    discountType: "percent",
    discountValue: 30,
    category: "airport",
    badge: "Sân bay",
    badgeColor: "bg-indigo-50 text-indigo-700 border-indigo-200",
    description: "Tiết kiệm tối đa chi phí gửi xe qua đêm cho chuyến công tác hoặc du lịch dài ngày tại Ga T1.",
    minSpend: "Thời gian gửi từ 24h",
    expiry: "25/12/2026",
    applicableLots: "Bãi Sân bay Đà Nẵng T1",
  },
];

export function findVoucherByCode(code?: string | null): Voucher | null {
  if (!code) return null;
  const normalized = code.trim().toUpperCase();
  return VOUCHERS.find((v) => v.code === normalized) ?? null;
}

const normalizeText = (s?: string | null) =>
  (s || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

export function checkVoucherEligibility(
  voucher: Voucher,
  ctx: VoucherContext
): { eligible: boolean; reason?: string } {
  const lotId = String(ctx.lotId || "").toLowerCase();
  const lotNameNorm = normalizeText(ctx.lotName);
  const vehicleType = String(ctx.vehicleType || "").toUpperCase();
  const hours = Number(ctx.hours || 0);

  switch (voucher.code) {
    case "CUOITUAN20": {
      const startDate = parseBookingTime(ctx.startTime) || new Date();
      const day = startDate.getDay(); // 0 = CN, 6 = T7
      if (day !== 0 && day !== 6) {
        return {
          eligible: false,
          reason: "Chỉ áp dụng cho lượt đặt vào Thứ 7 hoặc Chủ Nhật",
        };
      }
      return { eligible: true };
    }

    case "EVSACFREE": {
      if (vehicleType !== "EV") {
        return {
          eligible: false,
          reason: `Chỉ áp dụng cho xe điện (EV) (xe hiện tại: ${ctx.vehicleType || "Chưa chọn"})`,
        };
      }
      const isAllowedLot =
        lotId === "1" ||
        lotId === "2" ||
        lotId.includes("hai-chau") ||
        lotId.includes("cau-rong") ||
        lotNameNorm.includes("hai chau") ||
        lotNameNorm.includes("cau rong");
      if (lotId && !isAllowedLot) {
        return {
          eligible: false,
          reason: "Chỉ áp dụng tại Bãi Cầu Rồng & Bãi Hải Châu A",
        };
      }
      return { eligible: true };
    }

    case "EZSPACE15K": {
      if (ctx.isFirstBooking === false) {
        return {
          eligible: false,
          reason: "Chỉ áp dụng cho lần đặt chỗ đầu tiên",
        };
      }
      return { eligible: true };
    }

    case "VNPAYHOAN": {
      if (ctx.paymentMethod && ctx.paymentMethod !== "vnpay" && ctx.paymentMethod !== "wallet") {
        return {
          eligible: false,
          reason: "Chỉ áp dụng khi thanh toán qua VNPay hoặc Ví EZ-Space",
        };
      }
      return { eligible: true };
    }

    case "SANBAY30": {
      const isAirportLot =
        lotId === "3" ||
        lotId.includes("san-bay") ||
        lotId.includes("airport") ||
        lotNameNorm.includes("san bay") ||
        lotNameNorm.includes("t1");
      if (!isAirportLot) {
        return {
          eligible: false,
          reason: "Chỉ áp dụng tại Bãi Sân bay Đà Nẵng T1",
        };
      }
      if (hours < 24) {
        return {
          eligible: false,
          reason: `Yêu cầu thời gian gửi tối thiểu 24 giờ (hiện tại: ${hours} giờ)`,
        };
      }
      return { eligible: true };
    }

    default:
      return { eligible: true };
  }
}

export function calculateVoucherDiscount(
  voucher: Voucher | null,
  subtotal: number,
  hourlyRate: number,
  ctx?: VoucherContext
): number {
  if (!voucher || subtotal <= 0) return 0;
  if (ctx && !checkVoucherEligibility(voucher, ctx).eligible) return 0;
  switch (voucher.discountType) {
    case "percent":
      return Math.min(subtotal, Math.round((subtotal * voucher.discountValue) / 100));
    case "fixed":
      return Math.min(subtotal, voucher.discountValue);
    case "free_hour":
      return Math.min(subtotal, Math.round(hourlyRate * voucher.discountValue));
    case "cashback":
    default:
      return 0;
  }
}
