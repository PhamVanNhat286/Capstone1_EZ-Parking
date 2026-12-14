"use client";

import { useEffect, useState } from "react";
import { useStore } from "@/store";
import { getReservationsApi } from "@/lib/api";

// Nhắc trong ứng dụng khi trang đang mở; không yêu cầu quyền thông báo của trình duyệt.
export default function BookingReminders() {
  const booking = useStore((state) => state.activeBooking);
  const token = useStore((state) => state.user?.token);
  const addToast = useStore((state) => state.addToast);
  const [reservations, setReservations] = useState<Array<{ id: number; slot_code: string; license_plate: string; start_time: string; expected_end_time: string; status: string }>>([]);

  useEffect(() => {
    if (!token) { setReservations([]); return; }
    let cancelled = false;
    const refresh = async () => {
      try {
        const result = await getReservationsApi(token, "active");
        if (!cancelled && result.success && Array.isArray(result.data)) setReservations(result.data);
      } catch (error) {
        console.warn("Không thể tải lịch nhắc cho các xe:", error);
      }
    };
    void refresh();
    const timer = window.setInterval(refresh, 60_000);
    return () => { cancelled = true; window.clearInterval(timer); };
  }, [token]);

  useEffect(() => {
    const check = () => {
      const now = Date.now();
      const items = reservations.map((item) => ({
        id: `EZ-${item.id}`, spotId: item.slot_code, plate: item.license_plate,
        startTime: item.start_time, endTime: item.expected_end_time, status: item.status,
      }));
      if (booking && !items.some((item) => item.id === booking.id)) items.push({
        id: booking.id, spotId: booking.spotId, plate: "", startTime: booking.startTime || "",
        endTime: booking.endTime || "", status: booking.status,
      });
      for (const item of items) {
        const start = new Date(item.startTime).getTime();
        const end = new Date(item.endTime).getTime();
        const arrival = item.status === "paid" && now >= start - 20 * 60_000 && now < start;
        const departure = item.status === "entered" && now >= end - 10 * 60_000 && now < end;
        if (!arrival && !departure) continue;
        const reminder = arrival ? "arrival" : "departure";
        const key = `ez-parking-reminder:${item.id}:${reminder}`;
        if (sessionStorage.getItem(key)) continue;
        sessionStorage.setItem(key, "shown");
        addToast(arrival
          ? `Xe ${item.plate || item.id}: còn khoảng 20 phút đến giờ vào ô ${item.spotId}.`
          : `Xe ${item.plate || item.id}: sắp đến giờ ra khỏi ô ${item.spotId}.`, "info");
      }
    };

    check();
    const timer = window.setInterval(check, 30_000);
    return () => window.clearInterval(timer);
  }, [booking, reservations, addToast]);

  return null;
}
