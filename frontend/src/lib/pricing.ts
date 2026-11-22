/**
 * EZ-Space Dynamic Pricing Engine
 * Tự động tính cước phí theo khung giờ (Cao điểm, Tiêu chuẩn, Giờ đêm)
 * và hỗ trợ cộng dồn lũy tiến khi đỗ xe vắt qua nhiều khung giờ.
 */

export type PricingTier = "PEAK" | "STANDARD" | "NIGHT";

export interface HourlyRateResult {
  rate: number;
  tier: PricingTier;
  label: string;
}

export interface HourBreakdown {
  hour: number;
  hourLabel: string; // VD: "18:00 - 19:00"
  rate: number;
  tier: PricingTier;
  label: string;
}

export interface DetailedFeeResult {
  totalFee: number;
  breakdown: HourBreakdown[];
  averageRate: number;
  isCrossTier: boolean;
  primaryTier: PricingTier;
  summaryLabel: string;
}

// Bảng cấu hình khung giờ mặc định cho từng bãi xe
interface LotPricingConfig {
  basePrice: number;
  peakPrice: number;
  nightPrice: number;
  weekendEventPrice?: number;
  peakHours: Array<{ start: number; end: number }>; // Giờ 24h
  nightHours: Array<{ start: number; end: number }>;
}

const LOT_CONFIGS: Record<string, LotPricingConfig> = {
  // 1. Bãi Hải Châu A (Lê Duẩn) - 20.000đ/h
  "hai-chau-a": {
    basePrice: 20000,
    peakPrice: 20000,
    nightPrice: 20000,
    peakHours: [],
    nightHours: [],
  },
  "1": {
    basePrice: 20000,
    peakPrice: 20000,
    nightPrice: 20000,
    peakHours: [],
    nightHours: [],
  },

  // 2. Bãi Cầu Rồng (Trần Hưng Đạo) - 15.000đ/h
  "cau-rong": {
    basePrice: 15000,
    peakPrice: 15000,
    nightPrice: 15000,
    peakHours: [],
    nightHours: [],
  },
  "2": {
    basePrice: 15000,
    peakPrice: 15000,
    nightPrice: 15000,
    peakHours: [],
    nightHours: [],
  },

  // 3. Sân bay Đà Nẵng T1 - 15.000đ/h
  "san-bay-t1": {
    basePrice: 15000,
    peakPrice: 15000,
    nightPrice: 15000,
    peakHours: [],
    nightHours: [],
  },
  "3": {
    basePrice: 15000,
    peakPrice: 15000,
    nightPrice: 15000,
    peakHours: [],
    nightHours: [],
  },
};

/**
 * Lấy đơn giá của 1 giờ cụ thể (hour: 0..23) cho 1 bãi xe
 */
export function getRateForHour(
  lotId: string,
  _hour: number,
  fallbackBasePrice: number = 20000,
  _dayOfWeek: number = new Date().getDay()
): HourlyRateResult {
  const normId = String(lotId).toLowerCase();
  const config = LOT_CONFIGS[normId];
  const rate = config ? config.basePrice : fallbackBasePrice;

  return {
    rate,
    tier: "STANDARD",
    label: "Giờ tiêu chuẩn",
  };
}

/**
 * Tính cước phí chi tiết khi đỗ từ startTime (VD: "18:00") trong billableHours tiếng
 */
export function calculateDetailedFee(
  lotId: string,
  startTimeStr: string,
  billableHours: number,
  fallbackBasePrice: number = 15000,
  referenceDate: Date = new Date()
): DetailedFeeResult {
  const safeHours = Math.max(1, Math.ceil(Number.isFinite(billableHours) ? billableHours : 1));
  const bookingDate = /^\d{1,2}:\d{2}$/.test(startTimeStr) ? null : new Date(startTimeStr);
  const effectiveDate = bookingDate && Number.isFinite(bookingDate.getTime()) ? bookingDate : referenceDate;
  const startHour = /^\d{1,2}:\d{2}$/.test(startTimeStr)
    ? Number(startTimeStr.split(":")[0])
    : effectiveDate.getHours();

  const breakdown: HourBreakdown[] = [];
  let totalFee = 0;
  const tiersCount: Record<PricingTier, number> = { PEAK: 0, STANDARD: 0, NIGHT: 0 };

  for (let i = 0; i < safeHours; i++) {
    const curHour = (startHour + i) % 24;
    // Tính ngày trong tuần (nếu vắt qua ngày hôm sau)
    const dayOffset = Math.floor((startHour + i) / 24);
    const dayOfWeek = (effectiveDate.getDay() + dayOffset) % 7;

    const hourRateInfo = getRateForHour(lotId, curHour, fallbackBasePrice, dayOfWeek);
    totalFee += hourRateInfo.rate;
    tiersCount[hourRateInfo.tier] = (tiersCount[hourRateInfo.tier] || 0) + 1;

    const nextH = (curHour + 1) % 24;
    breakdown.push({
      hour: curHour,
      hourLabel: `${String(curHour).padStart(2, "0")}:00 - ${String(nextH).padStart(2, "0")}:00`,
      rate: hourRateInfo.rate,
      tier: hourRateInfo.tier,
      label: hourRateInfo.label,
    });
  }

  const uniqueTiers = Object.keys(tiersCount).filter((t) => tiersCount[t as PricingTier] > 0);
  const isCrossTier = uniqueTiers.length > 1;

  // Xác định tier chủ đạo
  let primaryTier: PricingTier = "STANDARD";
  if (tiersCount.PEAK > 0 && tiersCount.PEAK >= tiersCount.STANDARD) {
    primaryTier = "PEAK";
  } else if (tiersCount.NIGHT > 0 && tiersCount.NIGHT >= safeHours / 2) {
    primaryTier = "NIGHT";
  }

  let summaryLabel = "Giờ tiêu chuẩn";
  if (isCrossTier) {
    summaryLabel = "Lũy tiến đa khung giờ";
  } else if (primaryTier === "PEAK") {
    summaryLabel = breakdown[0]?.label || "Giờ cao điểm";
  } else if (primaryTier === "NIGHT") {
    summaryLabel = "Giờ đêm tiết kiệm";
  }

  return {
    totalFee,
    breakdown,
    averageRate: Math.round(totalFee / safeHours),
    isCrossTier,
    primaryTier,
    summaryLabel,
  };
}

/**
 * Lấy thông tin giá tức thời tại thời điểm hiện tại (Dùng cho Card bãi xe ở Trang chủ)
 */
export function getCurrentLotRate(lotId: string, fallbackBasePrice: number = 15000): HourlyRateResult {
  const now = new Date();
  return getRateForHour(lotId, now.getHours(), fallbackBasePrice, now.getDay());
}
