// Cùng khung giá với frontend/src/lib/pricing.ts; cần cập nhật cả hai khi đổi bảng giá.
const VN_TIME_PARTS = new Intl.DateTimeFormat("en-US", {
  timeZone: "Asia/Ho_Chi_Minh",
  hour: "2-digit",
  weekday: "short",
  hourCycle: "h23",
});

function vietnamHourAndWeekend(at: Date): { hour: number; weekend: boolean } {
  const parts = VN_TIME_PARTS.formatToParts(at);
  const hourStr = parts.find((p) => p.type === "hour")?.value;
  const weekday = parts.find((p) => p.type === "weekday")?.value;
  const parsedHour = hourStr !== undefined ? Number(hourStr) % 24 : at.getHours();
  const weekend = weekday === "Sat" || weekday === "Sun";
  return { hour: Number.isFinite(parsedHour) ? parsedHour : at.getHours(), weekend };
}

export function parkingHourlyRate(lotId: number, at: Date, fallbackRate: number): number {
  const { hour, weekend } = vietnamHourAndWeekend(at);
  if (lotId === 2 && weekend && hour >= 19 && hour < 22) return 25000;

  if (hour >= 22 || hour < 6) {
    if (lotId === 1) return 10000;
    if (lotId === 2 || lotId === 3) return 8000;
    return Math.round((fallbackRate ?? 20000) * 0.5);
  }

  const peak = lotId === 3
    ? (hour >= 6 && hour < 9) || (hour >= 15 && hour < 19)
    : (hour >= 7 && hour < 9) || (hour >= 17 && hour < 21);
  if (peak) {
    if (lotId === 1) return 25000;
    if (lotId === 2 || lotId === 3) return 20000;
    return Math.round((fallbackRate ?? 20000) * 1.3);
  }

  if (lotId === 1) return 20000;
  if (lotId === 2 || lotId === 3) return 15000;
  return fallbackRate ?? 20000;
}

export function parkingFeeForHours(lotId: number, start: Date, hours: number, fallbackRate: number): number {
  if (hours <= 0) return 0;
  const wholeHours = Math.ceil(hours);
  let total = 0;
  for (let hour = 0; hour < wholeHours; hour++) {
    const at = new Date(start.getTime() + hour * 3_600_000);
    total += parkingHourlyRate(lotId, at, fallbackRate);
  }
  return total;
}
