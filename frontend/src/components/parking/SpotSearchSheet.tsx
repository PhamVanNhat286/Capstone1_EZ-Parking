"use client";

import { useEffect, useMemo, useState } from "react";
import { CarFront, Clock3, Search, Truck, Zap } from "lucide-react";
import { clsx } from "clsx";
import dayjs from "dayjs";
import "dayjs/locale/vi";
import { DateTimePicker } from "@mui/x-date-pickers/DateTimePicker";
import { LocalizationProvider } from "@mui/x-date-pickers/LocalizationProvider";
import { AdapterDayjs } from "@mui/x-date-pickers/AdapterDayjs";
import BottomSheet from "@/components/ui/BottomSheet";
import type { Kind, Spot } from "@/components/parking/ParkingSpotCard";
import { conflictsWith, kindFits, type TimeRange } from "@/lib/spot-utils";
import { bookingDuration } from "@/lib/booking-time";

export type SpotSearch = TimeRange & { kind: Kind };

type Props = {
  isOpen: boolean;
  onClose: () => void;
  spots: Spot[];
  defaultKind: Kind;
  current: SpotSearch | null;
  onApply: (search: SpotSearch) => void;
};

function roundedNow() {
  const d = new Date();
  d.setSeconds(0, 0);
  d.setMinutes(d.getMinutes() + 5 - (d.getMinutes() % 5));
  return d;
}

const PICKER_FIELD_SX = {
  "& .MuiOutlinedInput-root": {
    backgroundColor: "#ffffff",
    borderRadius: "10px",
    "& fieldset": { borderColor: "#cbd5e1 !important" },
    "&:hover fieldset": { borderColor: "#94a3b8 !important" },
    "&.Mui-focused fieldset": { borderColor: "#2563eb !important" },
  },
  "& .MuiInputLabel-root": { color: "#64748b !important" },
  "& .MuiInputLabel-root.Mui-focused": { color: "#2563eb !important" },
};

const QUICK = [
  { label: "1h", hours: 1 },
  { label: "2h", hours: 2 },
  { label: "4h", hours: 4 },
  { label: "8h", hours: 8 },
] as const;

const KINDS: { value: Kind; label: string; Icon: typeof CarFront }[] = [
  { value: "sedan", label: "Sedan", Icon: CarFront },
  { value: "suv", label: "SUV", Icon: Truck },
  { value: "ev", label: "EV", Icon: Zap },
];

export default function SpotSearchSheet({ isOpen, onClose, spots, defaultKind, current, onApply }: Props) {
  const [startTime, setStartTime] = useState("");
  const [endTime, setEndTime] = useState("");
  const [kind, setKind] = useState<Kind>(defaultKind);

  // Mỗi lần mở: nạp lại bộ lọc đang dùng hoặc giá trị mặc định
  useEffect(() => {
    if (!isOpen) return;
    const start = current && new Date(current.start).getTime() > Date.now() ? new Date(current.start) : roundedNow();
    const end = current && new Date(current.end).getTime() >= start.getTime() + 3600_000
      ? new Date(current.end) : new Date(start.getTime() + 2 * 3600_000);
    setStartTime(start.toISOString());
    setEndTime(end.toISOString());
    setKind(current?.kind || defaultKind);
  }, [isOpen, current, defaultKind]);

  const durationInfo = useMemo(() => bookingDuration(startTime, endTime), [startTime, endTime]);

  const range = useMemo(() => {
    if (!startTime || !endTime) return null;
    const s = new Date(startTime);
    const e = new Date(endTime);
    if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime())) return null;
    return { start: s, end: e };
  }, [startTime, endTime]);

  const error = !range
    ? "Vui lòng chọn ngày giờ"
    : range.start.getTime() < Date.now()
      ? "Giờ bắt đầu phải ở tương lai"
      : range.end.getTime() - range.start.getTime() < 3600_000
        ? "Thời gian đỗ tối thiểu 1 giờ"
        : null;

  const preview = useMemo(() => {
    if (!range || error) return null;
    const r = { start: range.start.toISOString(), end: range.end.toISOString() };
    const fit = spots.filter((s) => s.status !== "disabled" && kindFits(s.type, kind));
    const busy = fit.filter((s) => conflictsWith(s, r).length > 0).length;
    return { free: fit.length - busy, busy };
  }, [spots, range, kind, error]);

  function quick(hours: number) {
    const s = startTime ? new Date(startTime) : roundedNow();
    if (Number.isNaN(s.getTime())) return;
    const e = new Date(s.getTime() + hours * 3600_000);
    setEndTime(e.toISOString());
  }

  const activeQuick = range ? Math.round((range.end.getTime() - range.start.getTime()) / 3600_000) : -1;

  return (
    <BottomSheet isOpen={isOpen} onClose={onClose} title="Tìm ô đỗ">
      <div className="space-y-4">
        {/* Khung thời gian đỗ xe giống hệt bảng đặt chỗ (MUI DateTimePicker + viền ảnh 2) */}
        <div className="bg-slate-50 border border-slate-200 rounded-2xl p-3.5 space-y-3">
          <div className="flex justify-between items-center">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
              <Clock3 size={13} className="text-blue-600" /> Thời gian đỗ xe
            </span>
            <span className="text-xs font-bold text-blue-700 bg-blue-100/70 px-2.5 py-0.5 rounded-full">
              Thời lượng: {durationInfo?.text || "Chọn thời gian"}
            </span>
          </div>

          <LocalizationProvider dateAdapter={AdapterDayjs} adapterLocale="vi">
            <div className="grid grid-cols-1 gap-2.5">
              <DateTimePicker
                label="Giờ vào"
                value={startTime ? dayjs(startTime) : null}
                onChange={(value) => {
                  if (!value?.isValid()) {
                    setStartTime("");
                    return;
                  }
                  const nextStart = value.toDate();
                  setStartTime(nextStart.toISOString());
                  if (endTime && new Date(endTime).getTime() - nextStart.getTime() < 3600_000) {
                    setEndTime(new Date(nextStart.getTime() + 3600_000).toISOString());
                  }
                }}
                format="DD/MM/YYYY HH:mm"
                ampm={false}
                minutesStep={5}
                disablePast
                minDateTime={dayjs()}
                maxDateTime={dayjs().add(30, "day")}
                slotProps={{
                  popper: { sx: { zIndex: 200 } },
                  dialog: { sx: { zIndex: 200 } },
                  textField: { size: "small", fullWidth: true, error: false, sx: PICKER_FIELD_SX },
                }}
              />
              <DateTimePicker
                label="Giờ ra"
                value={endTime ? dayjs(endTime) : null}
                onChange={(value) => setEndTime(value?.isValid() ? value.toDate().toISOString() : "")}
                format="DD/MM/YYYY HH:mm"
                ampm={false}
                minutesStep={5}
                minDateTime={startTime ? dayjs(startTime).add(1, "hour") : dayjs().startOf("day")}
                slotProps={{
                  popper: { sx: { zIndex: 200 } },
                  dialog: { sx: { zIndex: 200 } },
                  textField: { size: "small", fullWidth: true, error: false, sx: PICKER_FIELD_SX },
                }}
              />
            </div>
          </LocalizationProvider>

          <div className="flex items-center gap-1.5">
            <span className="text-[10px] font-semibold text-slate-400 shrink-0">Chọn nhanh:</span>
            {QUICK.map((q) => {
              const isSelected = activeQuick === q.hours;
              return (
                <button
                  key={q.label}
                  type="button"
                  onClick={() => quick(q.hours)}
                  className={clsx(
                    "text-[11px] font-bold px-2.5 py-1 rounded-lg border transition-all active:scale-95",
                    isSelected
                      ? "bg-blue-600 text-white border-blue-600 shadow-sm"
                      : "bg-white text-slate-600 border-slate-200 hover:bg-slate-100"
                  )}
                >
                  +{q.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Loại xe - khung viền đồng bộ kiểu ảnh 2 */}
        <div className="bg-slate-50 border border-slate-200 rounded-2xl p-3.5 space-y-2.5">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Loại xe</p>
          <div className="grid grid-cols-3 gap-2">
            {KINDS.map(({ value, label, Icon }) => (
              <button
                key={value}
                type="button"
                onClick={() => setKind(value)}
                className={clsx(
                  "py-2.5 rounded-xl border flex flex-col items-center gap-1 text-xs font-bold transition active:scale-95",
                  kind === value
                    ? "bg-blue-600 border-blue-600 text-white shadow-sm"
                    : "bg-white border-slate-200 text-slate-700 hover:bg-slate-100"
                )}
              >
                <Icon size={18} />
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Kết quả xem trước */}
        <div
          className={clsx(
            "rounded-xl p-3 text-xs font-semibold border",
            error
              ? "bg-rose-50 border-rose-200 text-rose-600"
              : "bg-emerald-50 border-emerald-200 text-emerald-700"
          )}
        >
          {error ? (
            error
          ) : (
            preview && (
              <>
                Có <b>{preview.free}</b> ô trống phù hợp
                {preview.busy > 0 && (
                  <span className="text-rose-600"> · {preview.busy} ô đã có người đặt khung giờ này</span>
                )}
              </>
            )
          )}
        </div>

        <button
          type="button"
          disabled={!!error}
          onClick={() => range && onApply({ start: range.start.toISOString(), end: range.end.toISOString(), kind })}
          className="w-full py-3.5 rounded-xl bg-gradient-to-r from-blue-600 to-blue-700 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-md shadow-blue-500/25 transition active:scale-95 disabled:opacity-50"
        >
          <Search size={16} /> Tìm ô phù hợp
        </button>
      </div>
    </BottomSheet>
  );
}
