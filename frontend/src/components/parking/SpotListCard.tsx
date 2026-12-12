"use client";

import { forwardRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { CalendarClock, CarFront, ChevronDown, ChevronUp, Truck, Zap, AlertTriangle } from "lucide-react";
import { clsx } from "clsx";
import type { SpotView } from "@/lib/mock/spots";
import { KIND_LABEL, STATUS_META, fmtRange, maskPlate, zoneOf } from "@/lib/spot-utils";

type Props = {
  spot: SpotView;
  pricePerHour: number;
  /** Có thể bấm "Đặt ô này" hay không. */
  bookable: boolean;
  /** Lý do không đặt được (hiển thị nhỏ dưới card). */
  reason?: string;
  /** Trùng khung giờ đang lọc. */
  conflict: boolean;
  highlighted: boolean;
  selected: boolean;
  onBook: () => void;
  onConflictTap: () => void;
};

const money = (n: number) => Math.round(n).toLocaleString("vi-VN") + "đ";
const VISIBLE_BOOKINGS = 2;

const SpotListCard = forwardRef<HTMLDivElement, Props>(function SpotListCard(
  { spot, pricePerHour, bookable, reason, conflict, highlighted, selected, onBook, onConflictTap },
  ref
) {
  const [expanded, setExpanded] = useState(false);
  const meta = STATUS_META[spot.status];
  const KindIcon = spot.type === "ev" ? Zap : spot.type === "suv" ? Truck : CarFront;
  const upcoming = (spot.bookedIntervals || [])
    .filter((b) => new Date(b.endTime).getTime() > Date.now())
    .sort((a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime());
  const first = upcoming.slice(0, VISIBLE_BOOKINGS);
  const rest = upcoming.slice(VISIBLE_BOOKINGS);
  const dimmed = !bookable;

  return (
    <motion.div
      ref={ref}
      id={`spot-card-${spot.id}`}
      layout="position"
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      onClick={conflict ? onConflictTap : undefined}
      className={clsx(
        "relative bg-white rounded-[22px] p-3.5 transition-all min-h-[140px]",
        highlighted
          ? "border-2 border-blue-600 ring-4 ring-blue-600/20 shadow-md"
          : selected
          ? "border-2 border-blue-500 ring-2 ring-blue-400/20 shadow-sm"
          : "border border-slate-200/90 shadow-sm",
        conflict && "cursor-pointer"
      )}
    >
      <div className={clsx("flex gap-3 transition-opacity", dimmed && "opacity-55")}>
        {/* Cột thông tin */}
        <div className="flex-1 min-w-0 space-y-1.5">
          <div className="flex items-center gap-2 flex-wrap">
            <h3 className="text-lg font-black text-slate-900 leading-none">{spot.id}</h3>
            <span className={clsx("inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-bold", meta.badge)}>
              <span className={clsx("w-1.5 h-1.5 rounded-full", meta.dot)} />
              {meta.label}
            </span>
          </div>
          <p className="text-[11px] text-slate-500">
            Khu {zoneOf(spot.id)} · {spot.floor || "Tầng trệt"}
            {spot.nearExit && <span className="text-blue-600 font-semibold"> · Gần lối ra</span>}
          </p>
          <div className="flex items-center gap-2 text-[11px] text-slate-700 flex-wrap">
            <span className="inline-flex items-center gap-1 bg-blue-50 text-blue-700 px-2 py-0.5 rounded-lg font-semibold">
              <KindIcon size={12} /> {KIND_LABEL[spot.type]}
            </span>
            {spot.plate && (spot.status === "occupied" || spot.status === "holding") && (
              <span className="font-mono font-bold text-slate-600 bg-slate-100 px-2 py-0.5 rounded-lg">{maskPlate(spot.plate)}</span>
            )}
          </div>

          {/* Lịch đã đặt */}
          {upcoming.length > 0 && (
            <div className="pt-1 space-y-0.5">
              {first.map((b, i) => (
                <p key={`${b.startTime}-${i}`} className={clsx("text-[11px] flex items-center gap-1", b.isMine ? "text-blue-700 font-semibold" : "text-slate-600")}>
                  <CalendarClock size={11} className="shrink-0 text-slate-400" />
                  {fmtRange(b.startTime, b.endTime)}{b.isMine && " · Của bạn"}
                </p>
              ))}
              <AnimatePresence initial={false}>
                {expanded && (
                  <motion.div
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: "auto", opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    className="overflow-hidden space-y-0.5"
                  >
                    {rest.map((b, i) => (
                      <p key={`${b.startTime}-r${i}`} className="text-[11px] flex items-center gap-1 text-slate-600">
                        <CalendarClock size={11} className="shrink-0 text-slate-400" />
                        {fmtRange(b.startTime, b.endTime)}
                      </p>
                    ))}
                  </motion.div>
                )}
              </AnimatePresence>
              {rest.length > 0 && (
                <button
                  type="button"
                  onClick={(e) => { e.stopPropagation(); setExpanded((v) => !v); }}
                  className="text-[11px] font-bold text-blue-600 inline-flex items-center gap-0.5 active:scale-95"
                >
                  {expanded ? <>Thu gọn <ChevronUp size={12} /></> : <>Xem thêm (+{rest.length}) <ChevronDown size={12} /></>}
                </button>
              )}
            </div>
          )}
        </div>

        {/* Cột giá + nút */}
        <div className="shrink-0 flex flex-col items-end justify-between gap-2">
          <div className="text-right">
            <p className="text-base font-black text-slate-900 leading-none">{money(pricePerHour)}</p>
            <p className="text-[10px] text-slate-400 font-semibold">/giờ</p>
          </div>
          <button
            type="button"
            disabled={!bookable}
            onClick={(e) => { e.stopPropagation(); onBook(); }}
            className="px-3.5 py-2.5 rounded-[14px] bg-gradient-to-r from-blue-600 to-blue-700 text-white text-xs font-bold shadow-md shadow-blue-500/25 transition active:scale-95 disabled:from-slate-200 disabled:to-slate-200 disabled:text-slate-400 disabled:shadow-none"
          >
            Đặt ô này
          </button>
        </div>
      </div>

      {conflict ? (
        <p className="mt-2 inline-flex items-center gap-1 text-[10px] font-bold text-rose-600 bg-rose-50 border border-rose-200 rounded-full px-2 py-0.5">
          <AlertTriangle size={11} /> Đã có người đặt khung giờ này
        </p>
      ) : reason ? (
        <p className="mt-2 text-[10px] font-semibold text-slate-400">{reason}</p>
      ) : null}
    </motion.div>
  );
});

export default SpotListCard;

export function SpotCardSkeleton() {
  return (
    <div className="bg-white rounded-[22px] border border-slate-200/90 p-3.5 min-h-[140px] animate-pulse flex gap-3">
      <div className="flex-1 space-y-2">
        <div className="h-5 w-24 bg-slate-200 rounded-md" />
        <div className="h-3 w-32 bg-slate-100 rounded" />
        <div className="h-4 w-20 bg-slate-100 rounded-lg" />
        <div className="h-3 w-40 bg-slate-100 rounded" />
      </div>
      <div className="flex flex-col items-end justify-between">
        <div className="h-5 w-16 bg-slate-200 rounded" />
        <div className="h-9 w-20 bg-slate-200 rounded-[14px]" />
      </div>
    </div>
  );
}
