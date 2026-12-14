"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CarFront, ChevronRight, Clock3, CreditCard, MapPin, Plus, QrCode, RefreshCw, Ticket } from "lucide-react";
import { getActiveReservationApi, getReservationsApi } from "@/lib/api";
import { useStore } from "@/store";

type ActiveReservation = {
  id: number;
  parking_lot_id?: number;
  lot_name: string;
  lot_address: string;
  slot_code: string;
  vehicle_id?: number;
  license_plate: string;
  vehicle_name?: string;
  start_time: string;
  expected_end_time: string;
  status: "holding" | "paid" | "entered";
  hold_expires_at?: string;
  deposit_amount?: number;
};

const dateTime = (value: string) => new Date(value).toLocaleString("vi-VN", {
  day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false,
});

export default function ActiveTicketsPage() {
  const router = useRouter();
  const token = useStore((state) => state.user?.token);
  const holdSpot = useStore((state) => state.holdSpot);
  const [tickets, setTickets] = useState<ActiveReservation[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [now, setNow] = useState(Date.now());

  const loadTickets = useCallback(async () => {
    if (!token) {
      setTickets([]);
      setError("Đăng nhập để xem các vé đang hoạt động của bạn.");
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    try {
      const [list, latest] = await Promise.all([
        getReservationsApi(token, "active", 100),
        getActiveReservationApi(token),
      ]);
      if (!list?.success || !Array.isArray(list.data)) {
        throw new Error(list?.message || "Không tải được danh sách vé. Vui lòng thử lại.");
      }
      const active = list.data as ActiveReservation[];
      const newest = latest?.success ? latest.data as ActiveReservation | null : null;
      if (newest && ["holding", "paid", "entered"].includes(newest.status) &&
          (newest.status !== "holding" || new Date(newest.hold_expires_at || 0).getTime() > Date.now()) &&
          !active.some((ticket) => Number(ticket.id) === Number(newest.id))) {
        active.push(newest);
      }
      setTickets(active.sort((a, b) => new Date(a.start_time).getTime() - new Date(b.start_time).getTime()));
      useStore.getState().setActiveTicketsCount(
        active.filter((t) => t.status === "paid" || t.status === "entered").length
      );
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không tải được vé. Vui lòng thử lại.");
      setTickets([]);
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => { void loadTickets(); }, [loadTickets]);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  return (
    <div className="flex h-full min-h-full w-full flex-col bg-[#f1f5f9] text-slate-800">
      <header className="shrink-0 border-b border-slate-200 bg-white px-5 py-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-blue-600 text-white"><Ticket size={19} /></span>
            <div>
              <h1 className="text-lg font-extrabold text-slate-900">Vé đang đỗ</h1>
              <p className="text-xs text-slate-500">Mỗi xe có một vé riêng cho khung giờ đang đặt.</p>
            </div>
          </div>
          <button type="button" onClick={() => void loadTickets()} aria-label="Làm mới danh sách vé"
            className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-slate-200 bg-slate-50 text-slate-600">
            <RefreshCw size={16} className={loading ? "animate-spin" : ""} />
          </button>
        </div>
      </header>

      <main className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 pb-6 pt-4">
        {!loading && !error && tickets.length > 0 && (
          <p className="px-1 text-xs font-semibold text-slate-500">{tickets.length} vé đang hoạt động</p>
        )}
        {tickets.map((ticket) => {
          const isHold = ticket.status === "holding";
          const isEntered = ticket.status === "entered";
          const seconds = Math.max(0, Math.ceil((new Date(ticket.hold_expires_at || 0).getTime() - now) / 1000));
          const overdueMs = isEntered ? Math.max(0, now - new Date(ticket.expected_end_time).getTime()) : 0;
          const overdueMinutes = overdueMs > 0 ? Math.ceil(overdueMs / 60_000) : 0;
          const overdueFee = overdueMinutes > 0 ? Math.ceil(overdueMinutes / 5) * 5000 : 0;
          return (
            <article key={ticket.id} className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
              <div className={`flex items-center justify-between px-4 py-2.5 text-xs font-bold ${isHold ? "bg-amber-50 text-amber-800" : overdueMinutes > 0 ? "bg-rose-50 text-rose-800" : isEntered ? "bg-emerald-50 text-emerald-800" : "bg-blue-50 text-blue-800"}`}>
                <span>{isHold ? "Chờ thanh toán cọc" : overdueMinutes > 0 ? `Đang đỗ · Quá giờ ${overdueMinutes} phút` : isEntered ? "Đang đỗ trong bãi" : "Đã đặt cọc · Chờ đến bãi"}</span>
                <span className="font-mono">EZ-{ticket.id}</span>
              </div>
              <div className="space-y-3 p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="truncate text-base font-extrabold text-slate-900">{ticket.lot_name}</h2>
                    <p className="mt-0.5 flex items-start gap-1 text-xs text-slate-500"><MapPin size={13} className="mt-0.5 shrink-0" />{ticket.lot_address}</p>
                  </div>
                  <div className="shrink-0 text-right"><span className="text-[10px] font-semibold text-slate-400">Ô đỗ</span><p className="text-lg font-black text-blue-700">{ticket.slot_code}</p></div>
                </div>
                <div className="grid grid-cols-2 gap-2 rounded-xl border border-slate-100 bg-slate-50 p-3 text-xs">
                  <div className="flex items-start gap-2"><CarFront size={16} className="shrink-0 text-blue-600" /><div><p className="font-bold text-slate-900">{ticket.license_plate || "Chưa rõ biển số"}</p><p className="text-slate-500">{ticket.vehicle_name || "Xe của bạn"}</p></div></div>
                  <div className="flex items-start gap-2"><Clock3 size={16} className="shrink-0 text-blue-600" /><div><p className="font-bold text-slate-900">{dateTime(ticket.start_time)}</p><p className="text-slate-500">Đến {dateTime(ticket.expected_end_time)}</p></div></div>
                </div>
                {isHold && <p className="text-xs text-amber-700">Còn {String(Math.floor(seconds / 60)).padStart(2, "0")}:{String(seconds % 60).padStart(2, "0")} để thanh toán cọc.</p>}
                {overdueMinutes > 0 && (
                  <p className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs font-semibold text-rose-700">
                    Quá giờ {overdueMinutes} phút — Phạt tạm tính {overdueFee.toLocaleString("vi-VN")}đ (5.000đ / mỗi 5 phút). Mở vé để quét QR thanh toán ra bãi.
                  </p>
                )}
                <div className="flex gap-2">
                  {isHold ? (
                    <button
                      type="button"
                      onClick={() => {
                        const startMs = new Date(ticket.start_time).getTime();
                        const endMs = new Date(ticket.expected_end_time).getTime();
                        const estHours =
                          Number.isFinite(startMs) && Number.isFinite(endMs) && endMs > startMs
                            ? Math.max(1, Math.ceil((endMs - startMs) / 3600_000))
                            : 2;
                        const holdExpMs = ticket.hold_expires_at
                          ? new Date(ticket.hold_expires_at).getTime()
                          : Date.now() + 10 * 60_000;
                        holdSpot(
                          String(ticket.parking_lot_id || "1"),
                          ticket.slot_code,
                          String(ticket.vehicle_id || ""),
                          estHours,
                          ticket.start_time,
                          ticket.expected_end_time,
                          ticket.id,
                          holdExpMs,
                          Number(ticket.deposit_amount || 50000)
                        );
                        router.push(`/booking/${encodeURIComponent(ticket.slot_code)}`);
                      }}
                      className="flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl bg-blue-600 px-3 text-xs font-bold text-white cursor-pointer"
                    >
                      <CreditCard size={15} />
                      Thanh toán cọc
                    </button>
                  ) : (
                    <Link href={`/tickets/${ticket.id}`}
                      className={`flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-bold text-white ${overdueMinutes > 0 ? "bg-rose-600" : "bg-blue-600"}`}>
                      {overdueMinutes > 0 ? <CreditCard size={15} /> : <QrCode size={15} />}
                      {overdueMinutes > 0 ? "Thanh toán quá giờ (QR)" : "Xem vé và mã QR"}
                    </Link>
                  )}
                  <Link href={`/tickets/${ticket.id}`} aria-label={`Xem chi tiết vé EZ-${ticket.id}`}
                    className="grid h-10 w-10 place-items-center rounded-xl border border-slate-200 text-slate-600"><ChevronRight size={18} /></Link>
                </div>
              </div>
            </article>
          );
        })}
        {loading && <p className="rounded-2xl bg-white p-6 text-center text-sm text-slate-500">Đang tải vé của bạn...</p>}
        {!loading && error && <p role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">{error}</p>}
        {!loading && !error && tickets.length === 0 && (
          <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center">
            <Ticket size={34} className="mx-auto mb-3 text-slate-300" />
            <h2 className="font-bold text-slate-900">Chưa có vé đang hoạt động</h2>
            <p className="mt-1 text-xs text-slate-500">Chọn một xe và khung giờ để đặt chỗ.</p>
          </div>
        )}
        {!loading && !error && (
          <Link href="/explore" className="flex h-11 items-center justify-center gap-2 rounded-xl border border-blue-200 bg-blue-50 text-sm font-bold text-blue-700">
            <Plus size={17} />{tickets.length ? "Đặt chỗ cho xe khác" : "Tìm bãi đỗ"}
          </Link>
        )}
      </main>
    </div>
  );
}
