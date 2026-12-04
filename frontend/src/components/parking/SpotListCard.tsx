"use client";

import { forwardRef } from "react";
import { motion } from "framer-motion";
import { CalendarClock, CarFront, Truck, Zap } from "lucide-react";
import { clsx } from "clsx";
import type { SpotView } from "@/lib/mock/spots";
import { KIND_LABEL, STATUS_META, fmtRange, maskPlate, zoneOf } from "@/lib/spot-utils";

type Props = {
  spot: SpotView;
  pricePerHour: number;
  /** Khung giờ đang chọn có thể đặt ngay. */
  bookable: boolean;
  /** Có thể mở ô để xem lịch và chọn một khung giờ khác. */
  selectable: boolean;
  /** Lý do không đặt được (hiển thị nhỏ dưới card). */
  reason?: string;
  highlighted: boolean;
  selected: boolean;
  onBook: () => void;
  onViewSchedule: () => void;
};

const money = (n: number) => Math.round(n).toLocaleString("vi-VN") + "đ";

const SpotListCard = forwardRef<HTMLDivElement, Props>(function SpotListCard(
  { spot, pricePerHour, bookable, selectable, reason, highlighted, selected, onBook, onViewSchedule },
  ref
) {
  const meta = STATUS_META[spot.status];
  const KindIcon = spot.type === "ev" ? Zap : spot.type === "suv" ? Truck : CarFront;
  const upcoming = (spot.bookedIntervals || [])
    .filter((b) => new Date(b.endTime).getTime() > Date.now())
    .sort((a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime());
  const ownBooking = upcoming.find((booking) => booking.isMine);
  const preview = ownBooking || upcoming[0];
  const showOwnScheduleAction = !!ownBooking && !bookable;

  return (
    <motion.div
      ref={ref}
      id={`spot-card-${spot.id}`}
      layout="position"
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      className={clsx(
        "relative bg-white rounded-[20px] p-4 transition-all min-h-[184px]",
        highlighted
          ? "border-2 border-blue-600 ring-4 ring-blue-600/20 shadow-md"
          : selected
          ? "border-2 border-blue-500 ring-2 ring-blue-400/20 shadow-sm"
          : "border border-slate-200/90 shadow-sm"
      )}
    >
      <div className="flex gap-3">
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

        </div>

        {/* Cột giá + nút */}
        <div className="shrink-0 flex flex-col items-end justify-between gap-2">
          <div className="text-right">
            <p className="text-base font-black text-slate-900 leading-none">{money(pricePerHour)}</p>
            <p className="text-[10px] text-slate-400 font-semibold">/giờ</p>
          </div>
          <button
            type="button"
            disabled={!selectable && !showOwnScheduleAction}
            onClick={(e) => { e.stopPropagation(); if (showOwnScheduleAction) onViewSchedule(); else onBook(); }}
            className="px-3.5 py-2.5 rounded-[14px] bg-gradient-to-r from-blue-600 to-blue-700 text-white text-xs font-bold shadow-md shadow-blue-500/25 transition active:scale-95 disabled:from-slate-200 disabled:to-slate-200 disabled:text-slate-400 disabled:shadow-none"
          >
            {showOwnScheduleAction ? "Xem lịch" : bookable ? "Đặt ô này" : selectable ? "Chọn giờ khác" : "Đặt ô này"}
          </button>
        </div>
      </div>

      <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs">
        <div className="flex items-center justify-between gap-2">
          <span className="font-bold text-slate-700 inline-flex items-center gap-1.5"><CalendarClock size={14} /> Lịch đặt {upcoming.length ? `(${upcoming.length})` : ""}</span>
          {upcoming.length > 0 && <button type="button" onClick={(e) => { e.stopPropagation(); onViewSchedule(); }} className="shrink-0 font-bold text-blue-700">Xem tất cả</button>}
        </div>
        {preview ? (
          <p className={clsx("mt-1.5 leading-5 break-words", preview.isMine ? "font-semibold text-blue-700" : "text-slate-600")}>
            {preview.isMine ? "Bạn đã đặt: " : "Lịch sắp tới: "}{fmtRange(preview.startTime, preview.endTime)}
          </p>
        ) : <p className="mt-1.5 text-emerald-700">Chưa có lịch đặt sắp tới</p>}
      </div>

      {showOwnScheduleAction && selectable && (
        <button type="button" onClick={(e) => { e.stopPropagation(); onBook(); }} className="mt-2 text-xs font-semibold text-blue-700">
          Đặt khung giờ khác
        </button>
      )}

      {reason && !showOwnScheduleAction ? (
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
