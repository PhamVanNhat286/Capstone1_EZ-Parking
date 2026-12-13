export interface VoucherDef {
  code: string;
  title: string;
  discountType: "percent" | "fixed" | "free_hour" | "cashback";
  discountValue: number;
}

export interface VoucherContext {
  lotId: number;
  lotName?: string | null;
  vehicleType?: string | null;
  hours: number;
  startTime: Date;
  paymentMethod?: "wallet" | "vnpay" | "bank" | null;
  isFirstBooking: boolean;
}

export const VOUCHERS: VoucherDef[] = [
  {
    code: "CUOITUAN20",
    title: "Giảm 20% Phí Giữ Chỗ Cuối Tuần",
    discountType: "percent",
    discountValue: 20,
  },
  {
    code: "EVSACFREE",
    title: "Tặng 1 Giờ Sạc Nhanh Xe Điện EV",
    discountType: "free_hour",
    discountValue: 1,
  },
  {
    code: "EZSPACE15K",
    title: "Giảm 15.000đ Cho Tài Xế Mới",
    discountType: "fixed",
    discountValue: 15_000,
  },
  {
    code: "VNPAYHOAN",
    title: "Hoàn 100% Cọc Qua VNPay / Ví",
    discountType: "cashback",
    discountValue: 100,
  },
  {
    code: "SANBAY30",
    title: "Giảm 30% Gửi Xe Sân Bay (>24h)",
    discountType: "percent",
    discountValue: 30,
  },
];

export function findVoucherByCode(code?: string | null): VoucherDef | null {
  if (!code) return null;
  const normalized = code.trim().toUpperCase();
  return VOUCHERS.find((v) => v.code === normalized) ?? null;
}

function normalizeText(s?: string | null): string {
  return (s || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

function isVietnamWeekend(date: Date): boolean {
  const weekday = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Ho_Chi_Minh",
    weekday: "short",
  }).format(date);
  return weekday === "Sat" || weekday === "Sun";
}

export function checkVoucherEligibility(
  voucher: VoucherDef,
  ctx: VoucherContext,
): { eligible: boolean; reason?: string } {
  const lotNameNorm = normalizeText(ctx.lotName);
  const vehicleType = String(ctx.vehicleType || "").toUpperCase();

  switch (voucher.code) {
    case "CUOITUAN20": {
      if (!isVietnamWeekend(ctx.startTime)) {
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
        ctx.lotId === 1 ||
        ctx.lotId === 2 ||
        lotNameNorm.includes("hai chau") ||
        lotNameNorm.includes("cau rong");
      if (!isAllowedLot) {
        return {
          eligible: false,
          reason: "Chỉ áp dụng tại Bãi Cầu Rồng & Bãi Hải Châu A",
        };
      }
      return { eligible: true };
    }

    case "EZSPACE15K": {
      if (!ctx.isFirstBooking) {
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
        ctx.lotId === 3 ||
        lotNameNorm.includes("san bay") ||
        lotNameNorm.includes("t1");
      if (!isAirportLot) {
        return {
          eligible: false,
          reason: "Chỉ áp dụng tại Bãi Sân bay Đà Nẵng T1",
        };
      }
      if (ctx.hours < 24) {
        return {
          eligible: false,
          reason: `Yêu cầu thời gian gửi tối thiểu 24 giờ (hiện tại: ${ctx.hours} giờ)`,
        };
      }
      return { eligible: true };
    }

    default:
      return { eligible: true };
  }
}

export function calculateVoucherDiscount(
  voucher: VoucherDef | null,
  subtotal: number,
  averageHourlyRate: number,
): number {
  if (!voucher || subtotal <= 0) return 0;
  switch (voucher.discountType) {
    case "percent":
      return Math.min(subtotal, Math.round((subtotal * voucher.discountValue) / 100));
    case "fixed":
      return Math.min(subtotal, voucher.discountValue);
    case "free_hour":
      return Math.min(subtotal, Math.round(averageHourlyRate * voucher.discountValue));
    case "cashback":
    default:
      return 0;
  }
}
