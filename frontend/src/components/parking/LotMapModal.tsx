"use client";

import { useEffect, useMemo, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { ArrowRight, ChevronLeft, ChevronRight, X } from "lucide-react";
import { clsx } from "clsx";
import type { Spot } from "@/components/parking/ParkingSpotCard";
import { STATUS_META, zoneOf } from "@/lib/spot-utils";

type Props = {
  isOpen: boolean;
  onClose: () => void;
  lotName: string;
  spots: Spot[];
  onPick: (spotId: string) => void;
};

/** Sơ đồ bãi hiển thị từng khu, chuyển khu bằng nút bấm. */
export default function LotMapModal({ isOpen, onClose, lotName, spots, onPick }: Props) {
  const zones = useMemo(() => {
    const map = new Map<string, Spot[]>();
    [...spots]
      .sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true }))
      .forEach((s) => {
        const z = zoneOf(s.id);
        map.set(z, [...(map.get(z) || []), s]);
      });
    return [...map.entries()].sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true }));
  }, [spots]);

  const [activeZone, setActiveZone] = useState<string>("");

  useEffect(() => {
    if (zones.length === 0) {
      setActiveZone("");
      return;
    }
    if (!zones.some(([z]) => z === activeZone)) {
      setActiveZone(zones[0][0]);
    }
  }, [zones, activeZone]);

  const activeIndex = Math.max(0, zones.findIndex(([z]) => z === activeZone));
  const currentEntry = zones[activeIndex];
  const currentZoneName = currentEntry?.[0] ?? "";
  const currentSpots = currentEntry?.[1] ?? [];

  const splitIndex = Math.ceil(currentSpots.length / 2);
  const topRowSpots = currentSpots.slice(0, splitIndex);
  const bottomRowSpots = currentSpots.slice(splitIndex);

  const emptyCount = currentSpots.filter((s) => s.status === "empty").length;

  const goPrevZone = () => {
    if (zones.length <= 1) return;
    const prevIdx = (activeIndex - 1 + zones.length) % zones.length;
    setActiveZone(zones[prevIdx][0]);
  };

  const goNextZone = () => {
    if (zones.length <= 1) return;
    const nextIdx = (activeIndex + 1) % zones.length;
    setActiveZone(zones[nextIdx][0]);
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0, y: 40 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 40 }}
          transition={{ type: "spring", damping: 26, stiffness: 240 }}
          className="fixed inset-0 z-[110] max-w-[430px] mx-auto bg-slate-50 flex flex-col"
          role="dialog"
          aria-modal="true"
          aria-label="Sơ đồ bãi"
        >
          {/* Header */}
          <div className="shrink-0 bg-white px-4 pt-3 pb-2.5 border-b border-slate-100 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <h2 className="text-base font-black text-slate-900">Sơ đồ bãi</h2>
              <p className="text-[11px] text-slate-500 truncate">{lotName} · Bấm vào ô để xem chi tiết</p>
            </div>
            <button
              onClick={onClose}
              aria-label="Đóng sơ đồ"
              className="w-9 h-9 rounded-full bg-slate-100 text-slate-600 flex items-center justify-center active:scale-95 transition cursor-pointer"
            >
              <X size={18} />
            </button>
          </div>

          {/* Chú thích */}
          <div className="shrink-0 bg-white px-4 py-2 border-b border-slate-100 flex flex-wrap gap-x-4 gap-y-1 text-[11px] font-semibold text-slate-600">
            {(["empty", "occupied", "holding", "disabled"] as const).map((k) => (
              <span key={k} className="inline-flex items-center gap-1.5">
                <span className={clsx("w-3 h-3 rounded", STATUS_META[k].tile)} /> {STATUS_META[k].label}
              </span>
            ))}
          </div>

          {/* Thanh chọn khu */}
          {zones.length > 0 && (
            <div className="shrink-0 bg-white px-3 py-2.5 border-b border-slate-100 flex items-center gap-2">
              <div className="flex-1 flex items-center gap-2 overflow-x-auto no-scrollbar">
                {zones.map(([zone]) => {
                  const isSelected = zone === currentZoneName;
                  return (
                    <button
                      key={zone}
                      type="button"
                      onClick={() => setActiveZone(zone)}
                      className={clsx(
                        "shrink-0 px-3.5 py-2 rounded-xl text-xs font-extrabold transition-all active:scale-95 cursor-pointer border",
                        isSelected
                          ? "bg-blue-600 text-white border-blue-600 shadow-sm shadow-blue-500/25"
                          : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                      )}
                    >
                      Khu {zone}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Vùng sơ đồ 1 khu */}
          <div className="flex-1 min-h-0 overflow-y-auto px-3 pt-3 pb-[calc(14px+env(safe-area-inset-bottom))] flex flex-col gap-3">
            {zones.length === 0 ? (
              <div className="bg-white rounded-2xl p-8 text-center text-sm text-slate-500 border border-slate-200 my-auto">
                Chưa có dữ liệu ô đỗ.
              </div>
            ) : (
              <div className="flex-1 bg-slate-200/80 rounded-[24px] p-3 flex flex-col gap-3 shadow-inner border border-slate-300/60">
                {/* Tiêu đề khu hiện tại */}
                <div className="flex items-center justify-between px-1">
                  <h3 className="text-sm font-black text-slate-800">Khu {currentZoneName}</h3>
                  {zones.length > 1 && (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={goPrevZone}
                        aria-label="Khu trước"
                        className="h-8 px-2.5 rounded-xl bg-white border border-slate-200 text-slate-700 text-xs font-bold flex items-center gap-1 shadow-xs active:scale-95 transition cursor-pointer hover:bg-slate-50"
                      >
                        <ChevronLeft size={15} />
                        <span>Trước</span>
                      </button>
                      <button
                        type="button"
                        onClick={goNextZone}
                        aria-label="Khu tiếp theo"
                        className="h-8 px-2.5 rounded-xl bg-white border border-slate-200 text-slate-700 text-xs font-bold flex items-center gap-1 shadow-xs active:scale-95 transition cursor-pointer hover:bg-slate-50"
                      >
                        <span>Sau</span>
                        <ChevronRight size={15} />
                      </button>
                    </div>
                  )}
                </div>

                {/* Dãy ô trên */}
                <div className="bg-white rounded-2xl p-3 border border-slate-200/90 shadow-xs">
                  <div className="grid grid-cols-3 gap-2.5">
                    {topRowSpots.map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => onPick(s.id)}
                        className={clsx(
                          "min-h-[64px] rounded-xl text-xs font-black flex flex-col items-center justify-center border-2 border-white shadow-sm active:scale-95 transition cursor-pointer",
                          STATUS_META[s.status].tile
                        )}
                        title={`${s.id} · ${STATUS_META[s.status].label}`}
                      >
                        <span className="leading-tight text-xs">{s.id}</span>
                        <span className="text-[10px] opacity-90 font-bold mt-0.5">
                          {s.type === "suv" ? "SUV" : s.type === "ev" ? "EV" : "Sedan"}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Làn đường chạy ở giữa */}
                {bottomRowSpots.length > 0 && (
                  <div className="shrink-0 h-9 rounded-xl bg-slate-500/80 border-y-2 border-dashed border-white/75 flex items-center justify-around px-4">
                    {Array.from({ length: 5 }).map((_, i) => (
                      <ArrowRight key={i} size={15} className="text-white" />
                    ))}
                  </div>
                )}

                {/* Dãy ô dưới */}
                {bottomRowSpots.length > 0 && (
                  <div className="bg-white rounded-2xl p-3 border border-slate-200/90 shadow-xs">
                    <div className="grid grid-cols-3 gap-2.5">
                      {bottomRowSpots.map((s) => (
                        <button
                          key={s.id}
                          type="button"
                          onClick={() => onPick(s.id)}
                          className={clsx(
                            "min-h-[64px] rounded-xl text-xs font-black flex flex-col items-center justify-center border-2 border-white shadow-sm active:scale-95 transition cursor-pointer",
                            STATUS_META[s.status].tile
                          )}
                          title={`${s.id} · ${STATUS_META[s.status].label}`}
                        >
                          <span className="leading-tight text-xs">{s.id}</span>
                          <span className="text-[10px] opacity-90 font-bold mt-0.5">
                            {s.type === "suv" ? "SUV" : s.type === "ev" ? "EV" : "Sedan"}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
