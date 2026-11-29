"use client";

import { useMemo } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { ArrowDown, ArrowRight, ArrowUp, LogIn, LogOut, X } from "lucide-react";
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

/** Sơ đồ bãi nhìn từ trên xuống: cổng vào/ra, đường chạy và các khu ô đỗ, căn vừa trang. */
export default function LotMapModal({ isOpen, onClose, lotName, spots, onPick }: Props) {
  const zones = useMemo(() => {
    const map = new Map<string, Spot[]>();
    [...spots]
      .sort((a, b) => (a.colIndex ?? 0) - (b.colIndex ?? 0) || a.id.localeCompare(b.id))
      .forEach((s) => {
        const z = zoneOf(s.id);
        map.set(z, [...(map.get(z) || []), s]);
      });
    return [...map.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [spots]);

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
            <button onClick={onClose} aria-label="Đóng sơ đồ" className="w-9 h-9 rounded-full bg-slate-100 text-slate-600 flex items-center justify-center active:scale-95 transition">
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

          {/* Vùng sơ đồ vừa khít trang */}
          <div className="flex-1 min-h-0 overflow-y-auto px-3 pt-2.5 pb-[calc(12px+env(safe-area-inset-bottom))] flex flex-col">
            {/* Cổng vào & Cổng ra */}
            <div className="shrink-0 flex justify-between items-center mb-2 px-1">
              <span className="inline-flex items-center gap-1.5 bg-emerald-600 text-white text-[11px] font-black px-3 py-1.5 rounded-xl shadow-sm">
                <LogIn size={14} /> CỔNG VÀO
              </span>
              <span className="inline-flex items-center gap-1.5 bg-rose-600 text-white text-[11px] font-black px-3 py-1.5 rounded-xl shadow-sm">
                <LogOut size={14} /> CỔNG RA
              </span>
            </div>

            <div className="flex-1 bg-slate-300 rounded-[22px] p-2.5 grid grid-cols-[30px_minmax(0,1fr)_30px] gap-2 shadow-inner">
              {/* Làn trái: đi xuống từ cổng vào */}
              <div className="rounded-xl bg-slate-500/80 border-x-2 border-dashed border-white/70 flex flex-col items-center justify-around py-3">
                {Array.from({ length: Math.max(4, zones.length * 2) }).map((_, i) => (
                  <ArrowDown key={i} size={15} className="text-white" />
                ))}
              </div>

              {/* Các khu giãn đều vừa chiều cao trang */}
              <div className="flex flex-col justify-between gap-2.5">
                {zones.length === 0 && (
                  <p className="bg-white rounded-xl p-6 text-center text-sm text-slate-500 my-auto">Chưa có dữ liệu ô đỗ.</p>
                )}
                {zones.map(([zone, list], zi) => (
                  <div key={zone} className="flex-1 flex flex-col gap-2.5">
                    <div className="flex-1 bg-white rounded-2xl p-3 border border-slate-200 flex flex-col">
                      <p className="text-xs font-black text-slate-700 mb-2">
                        Khu {zone} <span className="font-semibold text-slate-400">· {list.length} ô</span>
                      </p>
                      <div className="flex-1 grid grid-cols-4 auto-rows-fr gap-2">
                        {list.map((s) => (
                          <button
                            key={s.id}
                            type="button"
                            onClick={() => onPick(s.id)}
                            className={clsx(
                              "min-h-[54px] rounded-xl text-xs font-black flex flex-col items-center justify-center border-2 border-white shadow-sm active:scale-95 transition",
                              STATUS_META[s.status].tile
                            )}
                            title={`${s.id} · ${STATUS_META[s.status].label}`}
                          >
                            <span className="leading-tight text-[11px]">{s.id}</span>
                            <span className="text-[9px] opacity-85 font-bold mt-0.5">
                              {s.type === "suv" ? "SUV" : s.type === "ev" ? "EV" : "Sedan"}
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                    {/* Làn ngang giữa các khu */}
                    {zi < zones.length - 1 && (
                      <div className="shrink-0 h-8 rounded-xl bg-slate-500/80 border-y-2 border-dashed border-white/70 flex items-center justify-around">
                        {Array.from({ length: 5 }).map((_, i) => (
                          <ArrowRight key={i} size={15} className="text-white" />
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>

              {/* Làn phải: đi lên ra cổng ra */}
              <div className="rounded-xl bg-slate-500/80 border-x-2 border-dashed border-white/70 flex flex-col items-center justify-around py-3">
                {Array.from({ length: Math.max(4, zones.length * 2) }).map((_, i) => (
                  <ArrowUp key={i} size={15} className="text-white" />
                ))}
              </div>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
