import type { Kind, Spot, Status } from "@/components/parking/ParkingSpotCard";

export type TimeRange = { start: string; end: string };

/** Hai khoảng giờ chồng nhau khi startA < endB && startB < endA. */
export function overlaps(aStart: number, aEnd: number, bStart: number, bEnd: number) {
  return aStart < bEnd && bStart < aEnd;
}

export function conflictsWith(spot: Spot, range: TimeRange | null) {
  if (!range) return [];
  const s = new Date(range.start).getTime();
  const e = new Date(range.end).getTime();
  return (spot.bookedIntervals || []).filter((b) =>
    overlaps(s, e, new Date(b.startTime).getTime(), new Date(b.endTime).getTime())
  );
}

/** Loại ô phù hợp với loại xe được lọc (Sedan đỗ được cả ô SUV). */
export function kindFits(spotKind: Kind, wanted: Kind) {
  if (wanted === "sedan") return spotKind === "sedan" || spotKind === "suv";
  return spotKind === wanted;
}

export const KIND_LABEL: Record<Kind, string> = { sedan: "Sedan", suv: "SUV", ev: "EV" };

export const STATUS_META: Record<Status, { label: string; badge: string; dot: string; tile: string }> = {
  empty: { label: "Trống", badge: "bg-emerald-50 text-emerald-700 border-emerald-200", dot: "bg-emerald-500", tile: "bg-emerald-500 text-white" },
  occupied: { label: "Đã đỗ", badge: "bg-rose-50 text-rose-600 border-rose-200", dot: "bg-rose-500", tile: "bg-rose-500 text-white" },
  holding: { label: "Đang giữ", badge: "bg-amber-50 text-amber-700 border-amber-200", dot: "bg-amber-500", tile: "bg-amber-400 text-amber-950" },
  disabled: { label: "Bảo trì", badge: "bg-slate-100 text-slate-500 border-slate-200", dot: "bg-slate-400", tile: "bg-slate-300 text-slate-600" },
};

const pad = (n: number) => String(n).padStart(2, "0");
export const fmtDay = (d: Date) => `${pad(d.getDate())}/${pad(d.getMonth() + 1)}`;
export const fmtHm = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

/** "27/11 09:00–11:00" hoặc "27/11 22:00 → 28/11 02:00". */
export function fmtRange(start: string, end: string) {
  const s = new Date(start);
  const e = new Date(end);
  if (s.toDateString() === e.toDateString()) return `${fmtDay(s)} ${fmtHm(s)}–${fmtHm(e)}`;
  return `${fmtDay(s)} ${fmtHm(s)} → ${fmtDay(e)} ${fmtHm(e)}`;
}

/** Che bớt biển số: 29A-123.88 → 29A-***.88 */
export function maskPlate(plate: string) {
  return plate.replace(/^([^-]+-)(\d+)(\.\d+)?$/, (_, head, mid, tail) => `${head}${"*".repeat(mid.length)}${tail || ""}`);
}

export function zoneOf(id: string) {
  return id.match(/^[A-Za-z]+/)?.[0]?.toUpperCase() || "A";
}
