import type { Kind, Spot, Status } from "@/components/parking/ParkingSpotCard";

/** Ô đỗ mở rộng để hiển thị dạng card (biển số xe đang đỗ, tầng). */
export type SpotView = Spot & { plate?: string; floor?: string };

/** Dữ liệu mẫu dùng khi backend không phản hồi. */
export function getMockSpots(lotId: string): SpotView[] {
  const zones = ["A", "B", "C"];
  const perZone = 8;
  const base = new Date();
  base.setMinutes(0, 0, 0);
  const at = (dayOffset: number, hour: number) => {
    const d = new Date(base);
    d.setDate(d.getDate() + dayOffset);
    d.setHours(hour, 0, 0, 0);
    return d.toISOString();
  };
  const seed = [...lotId].reduce((sum, ch) => sum + ch.charCodeAt(0), 0);
  const plates = ["29A-123.88", "43A-456.12", "51F-789.34", "30E-221.09", "43C-998.76", "92A-310.55"];

  const spots: SpotView[] = [];
  zones.forEach((zone, zi) => {
    for (let i = 1; i <= perZone; i++) {
      const n = zi * perZone + i;
      const type: Kind = zone === "C" && i >= 7 ? "ev" : i % 4 === 0 ? "suv" : "sedan";
      const roll = (n * 7 + seed) % 10;
      const status: Status = roll < 5 ? "empty" : roll < 8 ? "occupied" : roll < 9 ? "holding" : "disabled";

      const bookedIntervals: NonNullable<Spot["bookedIntervals"]> = [];
      const bookingCount = (n + seed) % 6 === 0 ? 5 : (n + seed) % 3 === 0 ? 2 : (n + seed) % 4 === 0 ? 1 : 0;
      for (let b = 0; b < bookingCount; b++) {
        const startHour = 8 + b * 3;
        bookedIntervals.push({
          startTime: at(b < 3 ? 0 : 1, startHour % 22),
          endTime: at(b < 3 ? 0 : 1, (startHour % 22) + 2),
          status: "confirmed",
        });
      }

      spots.push({
        id: `${zone}${i}-${String(n).padStart(2, "0")}`,
        type,
        status,
        rowIndex: zi,
        colIndex: i,
        nearExit: i === 1,
        floor: zone === "C" ? "Tầng B1" : "Tầng trệt",
        plate: status === "occupied" || status === "holding" ? plates[n % plates.length] : undefined,
        bookedIntervals,
      });
    }
  });
  return spots;
}
