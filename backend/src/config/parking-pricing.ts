// Đồng bộ bảng giá chuẩn với frontend/src/lib/pricing.ts
export function parkingHourlyRate(lotId: number, _at: Date, fallbackRate: number): number {
  if (lotId === 1) return 20000;
  if (lotId === 2 || lotId === 3) return 15000;
  return fallbackRate || 20000;
}

export function parkingFeeForHours(lotId: number, start: Date, hours: number, fallbackRate: number): number {
  const rate = parkingHourlyRate(lotId, start, fallbackRate);
  return Math.max(1, Math.ceil(hours)) * rate;
}
