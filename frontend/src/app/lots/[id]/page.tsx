"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import {
  BatteryCharging, CarFront, CheckCircle2,
  ChevronLeft, ChevronRight, Clock3, Heart, Map as MapIcon, MapPin,
  RefreshCw, Search, Sparkles, X, Zap,
} from "lucide-react";
import { DEFAULT_PLATFORM_CONFIG, getLotByIdApi, getLotSlotsApi, getPlatformConfigApi, getVehiclesApi, holdSpotApi, type PlatformConfig } from "@/lib/api";
import { lots } from "@/lib/mock/lots";
import { type SpotView } from "@/lib/mock/spots";
import { clsx } from "clsx";
import { useStore, type Vehicle } from "@/store";
import { type Spot, type Kind, type Status } from "@/components/parking/ParkingSpotCard";
import SpotListCard, { SpotCardSkeleton } from "@/components/parking/SpotListCard";
import SpotSearchSheet, { type SpotSearch } from "@/components/parking/SpotSearchSheet";
import LotMapModal from "@/components/parking/LotMapModal";
import BottomSheet from "@/components/ui/BottomSheet";
import { KIND_LABEL, conflictsWith, fmtDay, fmtHm, kindFits } from "@/lib/spot-utils";
import { calculateDetailedFee, getRateForHour } from "@/lib/pricing";
import { bookingDuration, formatBookingTime } from "@/lib/booking-time";
import dayjs from "dayjs";
import "dayjs/locale/vi";
import { DateTimePicker } from "@mui/x-date-pickers/DateTimePicker";
import { LocalizationProvider } from "@mui/x-date-pickers/LocalizationProvider";
import { AdapterDayjs } from "@mui/x-date-pickers/AdapterDayjs";

const money = (n: number) => Math.round(n).toLocaleString("vi-VN") + "đ";

function normalizeSlot(s: any): SpotView {
  const type: Kind = s.type === "ev" || s.type === "suv" ? s.type : "sedan";
  const status: Status = s.status === "available" || s.status === "empty" ? "empty"
    : s.status === "occupied" || s.status === "holding" ? s.status : "disabled";
  return {
    id: String(s.id), dbId: s.dbId, type, status,
    rowIndex: s.rowIndex, colIndex: s.colIndex, nearExit: !!s.isElevator,
    bookedIntervals: Array.isArray(s.bookedIntervals) ? s.bookedIntervals : [],
    plate: s.plate || s.licensePlate || s.license_plate || undefined,
    floor: s.floor || undefined,
  };
}
function carKind(car: Vehicle | null, charge: boolean | null): Kind {
  if (!car) return "sedan";
  if (car.type === "SUV") return "suv";
  if (car.type === "EV") return charge === false ? (car.evBodyType === "Sedan" ? "sedan" : "suv") : "ev";
  return "sedan";
}
type StatusFilter = "empty" | "occupied" | "holding" | null;
function isSuitable(spot: Spot, car: Vehicle | null, charge: boolean | null) {
  if (!car) return false;
  if (car.type === "SUV") return spot.type === "suv";
  if (car.type === "Sedan") return spot.type === "sedan" || spot.type === "suv";
  if (charge === null) return false;
  if (charge) return spot.type === "ev";
  return car.evBodyType === "Sedan"
    ? spot.type === "sedan" || spot.type === "suv"
    : spot.type === "suv";
}
function nameOf(type: Kind) {
  return type === "ev" ? "Sạc EV" : type === "suv" ? "SUV" : "Sedan";
}

function formatHHmm(date: Date) {
  const h = String(date.getHours()).padStart(2, "0");
  const m = String(date.getMinutes()).padStart(2, "0");
  return `${h}:${m}`;
}

function getInitialStartTime() {
  const now = new Date();
  now.setSeconds(0, 0);
  now.setMinutes(now.getMinutes() + 5 - (now.getMinutes() % 5));
  return now.toISOString();
}

export default function ParkingMapPage() {
  const router = useRouter();
  const params = useParams();
  const lotId = String(params?.id || "hai-chau-a");
  const fallbackLot = lots.find((x) => x.id === lotId) || lots[0];
  const vehicles = useStore((s) => s.vehicles);
  const setVehicles = useStore((s) => s.setVehicles);
  const booking = useStore((s) => s.activeBooking);
  const user = useStore((s) => s.user);
  const holdSpot = useStore((s) => s.holdSpot);
  const toast = useStore((s) => s.addToast);
  const favoriteLots = useStore((s) => s.favoriteLots || []);
  const toggleFavoriteLot = useStore((s) => s.toggleFavoriteLot);
  const isFavorite =
    favoriteLots.includes(lotId) ||
    ((lotId === "3" || lotId === "san-bay-t1") && favoriteLots.some((id) => id === "3" || id === "san-bay-t1")) ||
    ((lotId === "1" || lotId === "hai-chau-a") && favoriteLots.some((id) => id === "1" || id === "hai-chau-a")) ||
    ((lotId === "2" || lotId === "cau-rong") && favoriteLots.some((id) => id === "2" || id === "cau-rong"));
  const scrollRef = useRef<HTMLDivElement>(null);
  const lastSelectedSpotRef = useRef<string | null>(null);
  const justReservedSpotRef = useRef<string | null>(null);

  const [lot, setLot] = useState({ name: fallbackLot.name, address: fallbackLot.address, price: fallbackLot.price });
  const [spots, setSpots] = useState<SpotView[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>(null);
  const [search, setSearch] = useState<SpotSearch | null>(null);
  const [showSearch, setShowSearch] = useState(false);
  const [showMap, setShowMap] = useState(false);
  const [highlightId, setHighlightId] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [vehicleId, setVehicleId] = useState<string | null>(null);
  const [dialog, setDialog] = useState<"choose" | "charge" | null>(null);
  const [vehicleInitialized, setVehicleInitialized] = useState(false);
  const [vehiclesReady, setVehiclesReady] = useState(false);
  const [vehicleSyncError, setVehicleSyncError] = useState<string | null>(null);
  const [vehicleReloadKey, setVehicleReloadKey] = useState(0);
  const [needsCharging, setNeedsCharging] = useState<boolean | null>(null);
  const [spotId, setSpotId] = useState<string | null>(null);
  const [startTime, setStartTime] = useState<string>(getInitialStartTime);
  const [endTime, setEndTime] = useState<string>(() => new Date(new Date(startTime).getTime() + 120 * 60_000).toISOString());
  const [submitting, setSubmitting] = useState(false);
  const [platformConfig, setPlatformConfig] = useState<PlatformConfig>(DEFAULT_PLATFORM_CONFIG);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [showLotSchedule, setShowLotSchedule] = useState(false);
  const [scheduleSpotId, setScheduleSpotId] = useState<string | null>(null);
  const [rebookSpotId, setRebookSpotId] = useState<string | null>(null);

  useEffect(() => {
    setRebookSpotId(new URLSearchParams(window.location.search).get("spot"));
  }, []);

  const durationInfo = useMemo(() => {
    return bookingDuration(startTime, endTime);
  }, [startTime, endTime]);

  const selectedRateInfo = useMemo(() => {
    const selectedStart = new Date(startTime);
    const at = Number.isFinite(selectedStart.getTime()) ? selectedStart : new Date();
    return getRateForHour(lotId, at.getHours(), lot.price, at.getDay());
  }, [lotId, lot.price, startTime]);

  const feeDetails = useMemo(() => {
    const start = new Date(startTime);
    const at = Number.isFinite(start.getTime()) ? start : new Date();
    return calculateDetailedFee(lotId, formatHHmm(at), durationInfo?.hours || 1, lot.price, at);
  }, [lotId, startTime, durationInfo?.hours, lot.price]);

  const [showFeeBreakdown, setShowFeeBreakdown] = useState(false);

  function applyQuickHours(addHours: number) {
    if (!startTime) return;
    const start = new Date(startTime);
    if (Number.isNaN(start.getTime())) return;
    setEndTime(new Date(start.getTime() + addHours * 3600_000).toISOString());
  }

  const car = vehiclesReady ? vehicles.find((v) => v.id === vehicleId) || null : null;

  useEffect(() => {
    let cancelled = false;
    setVehiclesReady(false);
    setVehicleSyncError(null);
    setVehicleId(null);
    setVehicleInitialized(false);
    if (!user?.token) {
      setVehicleSyncError("Vui lòng đăng nhập lại để chọn xe và đặt chỗ.");
      return;
    }
    getVehiclesApi(user.token).then((result) => {
      if (cancelled) return;
      if (!result?.success || !Array.isArray(result.data)) {
        setVehicleSyncError(result?.status === 401 || result?.status === 403
          ? "Phiên đăng nhập đã hết hạn. Đăng nhập lại để tiếp tục."
          : result?.message || "Không tải được danh sách xe. Vui lòng thử lại.");
        return;
      }
      const prevVehicles = useStore.getState().vehicles || [];
      const serverVehicles: Vehicle[] = result.data.map((v: any) => {
        const idStr = String(v.id);
        const existing = prevVehicles.find((pv) => pv.id === idStr);
        const type: "Sedan" | "SUV" | "EV" =
          v.vehicle_type === "EV" ? "EV" : v.vehicle_type === "SUV" ? "SUV" : "Sedan";
        return {
          id: idStr,
          name: v.vehicle_name || v.license_plate,
          plate: v.license_plate,
          type,
          evBodyType: type === "EV" ? existing?.evBodyType : undefined,
          isPrimary: Boolean(v.is_default),
        };
      });
      setVehicles(serverVehicles);
      setVehiclesReady(true);
    }).catch(() => {
      if (!cancelled) setVehicleSyncError("Không tải được danh sách xe. Kiểm tra kết nối rồi thử lại.");
    });
    return () => { cancelled = true; };
  }, [user?.token, setVehicles, vehicleReloadKey]);

  useEffect(() => {
    if (!vehiclesReady || vehicleInitialized) return;
    if (vehicles.length > 1) {
      setVehicleId(null);
      setDialog("choose");
    } else if (vehicles.length === 1) {
      setVehicleId(vehicles[0].id);
      if (vehicles[0].type === "EV") setDialog("charge");
    } else {
      setVehicleId(null);
      setDialog("choose");
    }
    setVehicleInitialized(true);
  }, [vehicles, vehiclesReady, vehicleInitialized]);

  const refresh = useCallback(async () => {
    setIsRefreshing(true);
    try {
      const [apiSpots, apiLot, cfg] = await Promise.all([getLotSlotsApi(lotId, user?.token), getLotByIdApi(lotId), getPlatformConfigApi()]);
      setPlatformConfig(cfg);
      if (apiSpots !== null && apiSpots.length > 0) {
        setSpots(apiSpots.map(normalizeSlot));
        setLoadError(null);
      } else {
        setSpots([]);
        setLoadError("Bãi này chưa có ô đỗ để hiển thị.");
      }
      if (apiLot) {
        const rate = Number(Array.isArray(apiLot.pricing_rules) ? apiLot.pricing_rules[0]?.hourly_rate : 0);
        setLot({
          name: apiLot.name || fallbackLot.name, address: apiLot.address || fallbackLot.address,
          price: rate > 0 ? rate : fallbackLot.price
        });
      }
    } catch (e) {
      console.warn("Auto refresh error:", e);
      setSpots([]);
      setLoadError("Không tải được ô đỗ từ máy chủ. Kiểm tra backend rồi thử lại.");
    } finally {
      setIsRefreshing(false);
      setLoaded(true);
    }
  }, [lotId, fallbackLot.name, fallbackLot.address, fallbackLot.price, user?.token]);

  useEffect(() => {
    setSpotId(null);
    lastSelectedSpotRef.current = null;
    setLot({ name: fallbackLot.name, address: fallbackLot.address, price: fallbackLot.price });
    setSpots([]);
    setLoaded(false);
    setSearch(null);
    setLoadError(null);
  }, [lotId, fallbackLot.name, fallbackLot.address, fallbackLot.price]);

  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => void refresh(), 5000);
    const handleVisibility = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [refresh]);

  const displayed = spots;

  const selected = displayed.find((s) => s.id === spotId) || null;
  const selectedBookings = selected?.bookedIntervals || [];
  const ownBookings = selectedBookings.filter((item) => item.isMine);
  const lotSchedule = spots.flatMap((spot) => (spot.bookedIntervals || []).map((item) => ({ ...item, spotId: spot.id })))
    .sort((a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime());
  const visibleSchedule = scheduleSpotId ? lotSchedule.filter((item) => item.spotId === scheduleSpotId) : lotSchedule;
  const conflictingBookings = selectedBookings.filter((item) => {
    const bookedStart = new Date(item.startTime).getTime();
    const requestedStart = new Date(startTime).getTime();
    return bookedStart < new Date(endTime).getTime() &&
      new Date(item.endTime).getTime() > requestedStart;
  });
  const best = useMemo(() => displayed.filter((s) => s.status === "empty" && isSuitable(s, car, needsCharging))
    .sort((a, b) => Number(!!b.nearExit) - Number(!!a.nearExit) || a.id.localeCompare(b.id))[0],
    [displayed, car, needsCharging]);
  const matching = displayed.filter((s) => s.status === "empty" && isSuitable(s, car, needsCharging)).length;
  const freeCount = displayed.filter((s) => s.status === "empty").length;
  const occupiedCount = displayed.filter((s) => s.status === "occupied").length;
  const holdingCount = displayed.filter((s) => s.status === "holding").length;

  // ===== Danh sách card ô đỗ (lọc theo chip trạng thái + bộ lọc kính lúp) =====
  const listItems = useMemo(() => {
    const items = [...displayed]
      .filter((s) => !search || kindFits(s.type, search.kind))
      .filter((s) => !statusFilter || s.status === statusFilter)
      .map((s) => {
        // Danh sách chỉ dùng khung giờ khi khách đã chủ động áp dụng bộ lọc.
        const activeRange = search;
        const overlappingBookings = conflictsWith(s, activeRange);
        const conflict = overlappingBookings.length > 0;
        const suitable = isSuitable(s, car, needsCharging);
        // Khi lọc theo giờ tương lai, ô đang có xe lúc này vẫn có thể trống trong khung đã chọn
        const freeInWindow = search
          ? s.status !== "disabled" && !conflict && (s.status === "empty" || ((s.bookedIntervals?.length || 0) > 0 && new Date(search.start).getTime() > Date.now()))
          : s.status === "empty" && !conflict;
        const bookable = freeInWindow && suitable && !!car && (!activeRange || !!bookingDuration(activeRange.start, activeRange.end));
        const selectable = s.status !== "disabled" && suitable && !!car;
        const reason = bookable ? undefined
          : s.status === "disabled" ? "Ô đang bảo trì"
            : !car ? "Chọn xe để đặt ô"
              : conflict ? undefined
              : selectable ? "Xem lịch để chọn giờ trống"
              : undefined;
        return { spot: s, bookable, selectable, reason };
      });
    return items.sort((a, b) => a.spot.id.localeCompare(b.spot.id, "vi", { numeric: true }));
  }, [displayed, search, statusFilter, car, needsCharging]);

  const scrollToSpot = useCallback((id: string) => {
    setHighlightId(id);
    window.setTimeout(() => {
      document.getElementById(`spot-card-${id}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 80);
    window.setTimeout(() => setHighlightId((cur) => (cur === id ? null : cur)), 2200);
  }, []);

  function handleMapPick(id: string) {
    setShowMap(false);
    const target = displayed.find((s) => s.id === id);
    if (!target) return;
    // Bỏ lọc nếu ô bị ẩn để người dùng thấy được card
    if (statusFilter && target.status !== statusFilter) setStatusFilter(null);
    if (search && !kindFits(target.type, search.kind)) setSearch(null);
    scrollToSpot(id);
  }

  function applySearch(next: SpotSearch) {
    lastSelectedSpotRef.current = null;
    setSearch(next);
    setStatusFilter(null);
    setStartTime(next.start);
    setEndTime(next.end);
    setSpotId(null);
    setShowSearch(false);
    scrollRef.current?.scrollTo({ top: 0, behavior: "smooth" });
  }

  function bookSpot(s: Spot) {
    if (search && new Date(search.start).getTime() >= Date.now()) {
      // Giữ khung giờ mà khách vừa chọn rõ ràng trong bộ lọc tìm ô.
      setStartTime(search.start);
      setEndTime(search.end);
    } else if (lastSelectedSpotRef.current !== s.id) {
      // Kể cả ô đầu tiên: không mang giờ mặc định hoặc giờ của ô trước sang ô này.
      setStartTime("");
      setEndTime("");
      setSearch(null);
    } else if (new Date(startTime).getTime() < Date.now()) {
      setStartTime("");
      setEndTime("");
    }
    lastSelectedSpotRef.current = s.id;
    pickSpot(s);
  }

  useEffect(() => {
    if (!selected) return;

    // Không báo lỗi nếu ô này vừa được đặt thành công hoặc thuộc lượt giữ chỗ của chính mình
    if (
      justReservedSpotRef.current === selected.id ||
      submitting ||
      (booking?.spotId === selected.id &&
        ["holding", "paid", "entered"].includes(booking.status))
    ) {
      return;
    }

    if (!isSuitable(selected, car, needsCharging)) {
      setSpotId(null);
    }
  }, [selected, car, needsCharging, booking, submitting]);

  function pickVehicle(v: Vehicle) {
    setVehicleId(v.id); setSpotId(null);
    lastSelectedSpotRef.current = null;
    setStartTime(""); setEndTime("");
    setSearch(null);
    setNeedsCharging(null);
    setDialog(v.type === "EV" ? "charge" : null);
  }
  function pickSpot(s: Spot) {
    if (!car) { setDialog("choose"); return; }
    if (car.type === "EV" && needsCharging === null) { setDialog("charge"); return; }
    if (s.status === "disabled") { toast("Ô đang bảo trì", "error"); return; }
    if (!isSuitable(s, car, needsCharging)) { toast("Ô này không phù hợp với xe của bạn", "error"); return; }
    setSpotId(s.id);
  }
  useEffect(() => {
    if (!rebookSpotId || !loaded || !vehicleInitialized || !car || (car.type === "EV" && needsCharging === null)) return;
    const target = displayed.find((spot) => spot.id === rebookSpotId);
    setRebookSpotId(null);
    if (!target) { toast("Ô đỗ này không còn trong bãi. Vui lòng chọn ô khác.", "info"); return; }
    if (statusFilter && target.status !== statusFilter) setStatusFilter(null);
    if (search && !kindFits(target.type, search.kind)) setSearch(null);
    bookSpot(target);
  }, [rebookSpotId, loaded, vehicleInitialized, car, needsCharging, displayed, statusFilter, search]);
  function chooseBest() {
    if (!best) { toast("Không còn ô trống phù hợp", "error"); return; }
    if (statusFilter && best.status !== statusFilter) setStatusFilter("empty");
    if (search && !kindFits(best.type, search.kind)) setSearch(null);
    setHighlightId(best.id);
    window.setTimeout(() => {
      document.getElementById(`spot-card-${best.id}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 80);
  }
  async function reserve() {
    if (!selected || !car || submitting || loadError || !selected.dbId) return;
    if (!vehiclesReady || !user?.token) {
      toast("Vui lòng đăng nhập lại và chọn xe thuộc tài khoản của bạn.", "error"); return;
    }
    if (selected.status === "disabled" || conflictingBookings.length ||
      (selected.status !== "empty" && new Date(startTime).getTime() <= Date.now())) {
      toast("Ô đã có người đặt trong khoảng giờ này. Hãy chọn giờ khác hoặc ô khác.", "error"); return;
    }
    if (!durationInfo || !startTime || new Date(startTime).getTime() < Date.now()) {
      toast(!durationInfo && startTime && endTime ? "Thời gian đặt tối thiểu 1 giờ." : "Hãy chọn giờ vào trong tương lai.", "error"); return;
    }
    if (booking?.status === "holding" && booking.holdExpiresAt > Date.now()) {
      toast("Bạn đang có một đơn chờ thanh toán cọc. Hoàn tất đơn đó trước khi đặt xe tiếp theo.", "error"); return;
    }
    setSubmitting(true);
    try {
      let serverReservationId: number | undefined;
      let serverHoldExpiresAt: number | undefined;

      // Gọi API giữ chỗ chống trùng (Atomic Update) ở Backend
      const holdRes = await holdSpotApi({
        parking_lot_id: lotId,
        slot_id: selected.dbId || selected.id,
        vehicle_id: car.id,
        estimated_hours: durationInfo.hours,
        start_time: startTime,
        expected_end_time: endTime,
        token: user?.token,
      });

      // Nếu ô bị tranh chấp (HTTP 409) hoặc thất bại
      if (holdRes.status === 409 || !holdRes.success) {
        if (holdRes.status === 400 && String(holdRes.message || "").includes("xe thuộc tài khoản")) {
          setVehicleReloadKey((key) => key + 1);
          setSpotId(null);
          toast("Danh sách xe đã thay đổi. Hãy chọn lại xe sau khi tải xong.", "error");
          return;
        }
        toast(holdRes.message || `Ô ${selected.id} vừa có người khác giữ chỗ. Vui lòng chọn ô khác!`, "error");
        setSpotId(null);
        await refresh();
        return;
      }

      if (holdRes.data) {
        serverReservationId = holdRes.data.reservation_id;
        if (holdRes.data.hold_expires_at) {
          serverHoldExpiresAt = new Date(holdRes.data.hold_expires_at).getTime();
        }
      }

      const targetSpotId = selected.id;
      justReservedSpotRef.current = targetSpotId;
      setSpotId(null);

      // Giữ chỗ với thời gian bắt đầu và kết thúc
      holdSpot(
        lotId,
        targetSpotId,
        car.id,
        Number(holdRes.data?.estimated_hours || durationInfo.hours),
        String(holdRes.data?.start_time || startTime),
        String(holdRes.data?.expected_end_time || endTime),
        serverReservationId,
        serverHoldExpiresAt,
        Number(holdRes.data?.deposit_amount || platformConfig.deposit_amount)
      );

      // Xóa sạch thông báo và chuyển thẳng sang màn thanh toán cọc
      useStore.getState().clearToasts();
      router.push(`/booking/${encodeURIComponent(targetSpotId)}`);
    } catch (err) {
      console.error("Lỗi khi giữ ô đỗ:", err);
      toast("Lỗi kết nối khi giữ chỗ. Vui lòng thử lại!", "error");
    } finally {
      setSubmitting(false);
    }
  }

  return <div className="relative h-full min-h-[530px] flex flex-col bg-slate-100 text-slate-800 overflow-hidden">
    <header className="shrink-0 bg-white px-4 pt-3 pb-2 shadow-sm z-20">
      <div className="flex justify-between gap-2 items-center">
        <button onClick={() => router.push("/explore")} className="w-9 h-9 rounded-full bg-slate-100 flex items-center justify-center"><ChevronLeft size={21} /></button>
        <div className="min-w-0 flex-1 text-center"><h1 className="font-black text-base text-slate-900 truncate">{lot.name}</h1>
          <p className="text-[11px] text-slate-500 truncate"><MapPin size={11} className="inline mr-1" />{lot.address}</p></div>
        <button
          onClick={() => {
            toggleFavoriteLot(lotId);
            toast(
              isFavorite
                ? `Đã bỏ ${lot.name} khỏi danh sách yêu thích`
                : `Đã thêm ${lot.name} vào bãi đỗ yêu thích`,
              "success"
            );
          }}
          className={clsx(
            "w-9 h-9 rounded-full flex items-center justify-center transition-transform active:scale-90",
            isFavorite ? "bg-rose-50 text-rose-500" : "bg-slate-100 text-slate-500"
          )}
          aria-label="Yêu thích"
        >
          <Heart size={19} fill={isFavorite ? "currentColor" : "none"} />
        </button>
      </div>
      <button onClick={() => setDialog("choose")} className="w-full mt-2 rounded-xl bg-blue-50 border border-blue-100 p-2.5 flex justify-between items-center gap-2 text-left">
        <div className="flex items-center gap-2 min-w-0"><CarFront size={20} className="text-blue-600 shrink-0" />
          <div className="min-w-0"><p className="text-xs font-bold text-blue-950 truncate">{car ? `${car.name} · ${car.plate}` : "Chọn xe của bạn"}</p>
            <p className="text-[10px] text-blue-700 truncate">{car ? (car.type === "EV" ? (needsCharging === null ? "Chưa chọn nhu cầu sạc" : needsCharging ? "Xe điện · cần sạc" : "Xe điện · không sạc") : car.type) : "Chưa chọn xe"} · {car ? `${matching} ô phù hợp` : "Vui lòng chọn xe"}</p></div></div>
        <span className="shrink-0 bg-white text-blue-700 border border-blue-200 rounded-lg px-2 py-1 text-[10px] font-bold">{car ? "Đổi xe" : "Chọn xe"}</span>
      </button>
      {vehicleSyncError && <div role="alert" className="mt-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 flex items-center justify-between gap-2">
        <span>{vehicleSyncError}</span>
        {/đăng nhập|token|phiên|xác thực/i.test(vehicleSyncError)
          ? <Link href={`/login?from=${encodeURIComponent(`/lots/${lotId}`)}`} className="shrink-0 font-bold underline">Đăng nhập</Link>
          : <button type="button" onClick={() => setVehicleReloadKey((key) => key + 1)} className="shrink-0 font-bold underline">Thử lại</button>}
      </div>}
      {platformConfig.maintenance_mode && <div role="alert" className="mt-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900">
        Hệ thống đang bảo trì, tạm ngưng nhận lượt đặt chỗ mới.
      </div>}
    </header>

    {/* ================= THANH CÔNG CỤ ================= */}
    <div className="shrink-0 bg-white px-3 pt-2.5 pb-2.5 border-b border-slate-200 space-y-2 z-10">
      {/* Hàng 1: 4 chip tình trạng dàn vừa khít không cần kéo ngang */}
      <div className="grid grid-cols-4 gap-1.5">
        {([
          [null, "Tất cả", displayed.length, "bg-slate-900 border-slate-900 text-white", "bg-slate-100 border-slate-200 text-slate-700"],
          ["empty", "Trống", freeCount, "bg-emerald-600 border-emerald-600 text-white", "bg-emerald-50 border-emerald-200 text-emerald-700"],
          ["occupied", "Đã đỗ", occupiedCount, "bg-rose-600 border-rose-600 text-white", "bg-rose-50 border-rose-200 text-rose-600"],
          ["holding", "Đang giữ", holdingCount, "bg-amber-500 border-amber-500 text-white", "bg-amber-50 border-amber-200 text-amber-700"],
        ] as const).map(([value, label, count, on, off]) => (
          <button
            key={value ?? "all"}
            type="button"
            onClick={() => { setStatusFilter((cur) => (value === null ? null : cur === value ? null : value)); setSpotId(null); }}
            className={clsx("rounded-full border px-1.5 py-1.5 text-[11px] font-bold whitespace-nowrap text-center transition active:scale-95", statusFilter === value ? on : off)}
          >
            {label} ({count})
          </button>
        ))}
      </div>

      {/* Hàng 2: Tìm ô đỗ (kính lúp) + Sơ đồ bãi (review bãi đỗ) */}
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => setShowSearch(true)}
          className={clsx(
            "py-2 px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 transition active:scale-95",
            search ? "bg-blue-600 border-blue-600 text-white shadow-sm" : "bg-slate-50 border-slate-200 text-slate-700 hover:border-blue-300 hover:text-blue-600"
          )}
        >
          <Search size={15} />
          <span>Tìm ô đỗ</span>
        </button>
        <button
          type="button"
          onClick={() => setShowMap(true)}
          className="py-2 px-3 rounded-xl border bg-slate-50 border-slate-200 text-slate-700 hover:border-blue-300 hover:text-blue-600 text-xs font-bold flex items-center justify-center gap-1.5 transition active:scale-95"
        >
          <MapIcon size={15} />
          <span>Sơ đồ bãi</span>
        </button>
      </div>

      {search && (
        <div className="flex items-center justify-between gap-2 bg-blue-50 border border-blue-100 rounded-[14px] px-3 py-1.5">
          <button type="button" onClick={() => setShowSearch(true)} className="text-[11px] font-bold text-blue-800 truncate text-left">
            {fmtDay(new Date(search.start))} • {fmtHm(new Date(search.start))}–{fmtHm(new Date(search.end))} • {KIND_LABEL[search.kind]}
          </button>
          <button type="button" onClick={() => setSearch(null)} aria-label="Xoá bộ lọc" className="shrink-0 w-6 h-6 rounded-full bg-white text-blue-700 flex items-center justify-center active:scale-95">
            <X size={13} />
          </button>
        </div>
      )}
    </div>

    {/* ================= DANH SÁCH CARD Ô ĐỖ ================= */}
    <div ref={scrollRef} className="flex-1 min-h-0 overflow-y-auto bg-slate-100 px-3 pt-3 pb-3 space-y-2.5">
      {!loaded ? (
        <>{[0, 1, 2].map((i) => <SpotCardSkeleton key={i} />)}</>
      ) : listItems.length === 0 ? (
        <div className="bg-white rounded-[22px] border border-slate-200 p-6 text-center space-y-3">
          <p className="text-sm font-semibold text-slate-600">{loadError || "Không có ô phù hợp, thử đổi giờ hoặc loại xe"}</p>
          <button type="button" onClick={() => setShowSearch(true)} className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-[14px] bg-blue-600 text-white text-xs font-bold active:scale-95 transition">
            <Search size={14} /> Mở bộ lọc tìm ô
          </button>
        </div>
      ) : (
        listItems.map(({ spot, bookable, selectable, reason }) => (
          <SpotListCard
            key={spot.id}
            spot={spot}
            pricePerHour={selectedRateInfo.rate}
            bookable={bookable}
            selectable={selectable}
            reason={reason}
            highlighted={highlightId === spot.id}
            selected={selected?.id === spot.id}
            onBook={() => bookSpot(spot)}
            onViewSchedule={() => { setScheduleSpotId(spot.id); setShowLotSchedule(true); }}
          />
        ))
      )}
      {loaded && best && !selected && (
        <div className="sticky bottom-1 flex justify-center pt-1 pointer-events-none">
          <button onClick={chooseBest} className="pointer-events-auto text-white bg-gradient-to-r from-blue-600 to-indigo-600 px-4 py-2.5 rounded-full shadow-lg text-xs font-black flex items-center gap-1 active:scale-95 transition">
            <Sparkles size={14} className="text-amber-300" /> Gợi ý ô tốt nhất
          </button>
        </div>
      )}
    </div>

    <SpotSearchSheet
      isOpen={showSearch}
      onClose={() => setShowSearch(false)}
      spots={displayed}
      defaultKind={carKind(car, needsCharging)}
      current={search}
      onApply={applySearch}
    />
    <LotMapModal isOpen={showMap} onClose={() => setShowMap(false)} lotName={lot.name} spots={displayed} onPick={handleMapPick} />

    <BottomSheet
      isOpen={!!selected}
      onClose={() => setSpotId(null)}
      title={
        selected ? (
          <div>
            <span className="flex gap-2 items-center flex-wrap">
              <b className="text-xl">{selected.id}</b>
              <span className="text-xs bg-blue-100 text-blue-700 px-2 py-1 rounded-lg font-bold">{nameOf(selected.type)}</span>
              <span className="text-emerald-700 text-[10px] font-bold flex gap-1 items-center"><CheckCircle2 size={13} /> Phù hợp xe</span>
            </span>
            <span className="text-[11px] font-normal text-slate-500 mt-1 flex items-center gap-1.5 flex-wrap">
              <span>{car?.plate}</span>
              <span>·</span>
              <span>Giá giờ vào: <strong className="text-slate-800">{money(selectedRateInfo.rate)}/giờ</strong></span>
              {selectedRateInfo.tier !== "STANDARD" && (
                <span className={clsx(
                  "text-[10px] font-bold px-1.5 py-0.5 rounded-md",
                  selectedRateInfo.tier === "NIGHT" ? "bg-indigo-50 text-indigo-700" : "bg-amber-50 text-amber-700"
                )}>
                  {selectedRateInfo.label}
                </span>
              )}
            </span>
          </div>
        ) : ""
      }
    >
      {selected && (
        <div className="space-y-4">
          <div className="bg-slate-50 border border-slate-200 rounded-2xl p-3.5 space-y-3">
            <div className="flex justify-between items-center">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                <Clock3 size={13} className="text-blue-600" /> Thời gian đỗ xe
              </span>
              <span className="text-xs font-bold text-blue-700 bg-blue-100/70 px-2.5 py-0.5 rounded-full">
                Thời lượng: {durationInfo?.text || "Chọn thời gian"}
              </span>
            </div>

            <LocalizationProvider dateAdapter={AdapterDayjs} adapterLocale="vi" localeText={{
              fieldDayPlaceholder: () => "--",
              fieldMonthPlaceholder: () => "--",
              fieldYearPlaceholder: () => "----",
              fieldHoursPlaceholder: () => "--",
              fieldMinutesPlaceholder: () => "--",
            }}>
              <div className="grid grid-cols-1 gap-2">
                <DateTimePicker label="Giờ vào" value={startTime ? dayjs(startTime) : null}
                  onChange={(value) => setStartTime(value?.isValid() ? value.toDate().toISOString() : "")}
                  format="DD/MM/YYYY HH:mm" ampm={false} minutesStep={5} disablePast minDateTime={dayjs()} maxDateTime={dayjs().add(30, "day")}
                  slotProps={{ popper: { sx: { zIndex: 200 } }, dialog: { sx: { zIndex: 200 } }, textField: { size: "small", fullWidth: true, error: false, sx: { "& .MuiOutlinedInput-root": { backgroundColor: "#ffffff", borderRadius: "10px", "& fieldset": { borderColor: "#cbd5e1 !important" }, "&:hover fieldset": { borderColor: "#94a3b8 !important" }, "&.Mui-focused fieldset": { borderColor: "#2563eb !important" } }, "& .MuiInputLabel-root": { color: "#64748b !important" }, "& .MuiInputLabel-root.Mui-focused": { color: "#2563eb !important" } } } }} />
                <DateTimePicker label="Giờ ra" value={endTime ? dayjs(endTime) : null}
                  onChange={(value) => setEndTime(value?.isValid() ? value.toDate().toISOString() : "")}
                  format="DD/MM/YYYY HH:mm" ampm={false} minutesStep={5}
                  minDateTime={startTime ? dayjs(startTime).add(1, "hour") : dayjs().startOf("day")}
                  slotProps={{ popper: { sx: { zIndex: 200 } }, dialog: { sx: { zIndex: 200 } }, textField: { size: "small", fullWidth: true, error: false, sx: { "& .MuiOutlinedInput-root": { backgroundColor: "#ffffff", borderRadius: "10px", "& fieldset": { borderColor: "#cbd5e1 !important" }, "&:hover fieldset": { borderColor: "#94a3b8 !important" }, "&.Mui-focused fieldset": { borderColor: "#2563eb !important" } }, "& .MuiInputLabel-root": { color: "#64748b !important" }, "& .MuiInputLabel-root.Mui-focused": { color: "#2563eb !important" } } } }} />
              </div>
            </LocalizationProvider>
            {startTime && new Date(startTime).getTime() < Date.now() ? (
              <p role="alert" className="text-xs font-semibold text-rose-600">Giờ vào phải sau thời điểm hiện tại.</p>
            ) : !durationInfo && startTime && endTime ? (
              <p role="alert" className="text-xs font-semibold text-rose-600">Thời gian đặt tối thiểu 1 giờ.</p>
            ) : null}
            <div className="rounded-xl border border-slate-200 bg-white p-2.5 text-xs text-slate-700">
              <div className="flex items-center justify-between gap-2">
                <p className="font-bold">Lịch đặt ô {selected.id}</p>
                {selectedBookings.length > 0 && <button type="button" onClick={() => { setScheduleSpotId(selected.id); setShowLotSchedule(true); }} className="shrink-0 font-semibold text-blue-700 underline underline-offset-2">Xem chi tiết</button>}
              </div>
              {selectedBookings.length === 0 ? <p className="mt-1 text-emerald-700">Trống · Chưa có giờ nào được đặt</p> : <>
                <p className="mt-1 text-slate-500">{selectedBookings.length} lượt đã đặt{ownBookings.length > 0 ? ` · ${ownBookings.length} lượt của bạn` : ""}</p>
                {ownBookings.map((item, index) => <p key={`mine-${item.startTime}-${index}`} className="mt-1 leading-5 text-blue-700"><b>Bạn đã đặt:</b> {formatBookingTime(item.startTime)} → {formatBookingTime(item.endTime)}</p>)}
              </>}
            </div>
            {startTime && endTime && conflictingBookings.length > 0 && <p role="alert" className="rounded-xl border border-rose-300 bg-rose-50 p-2.5 text-xs font-bold text-rose-700">{conflictingBookings[0].isMine ? "Khung giờ bạn chọn trùng với lịch bạn đã đặt tại ô" : "Khung giờ bạn chọn trùng với lịch đã có tại ô"} {selected.id} ({formatBookingTime(conflictingBookings[0].startTime)}–{formatBookingTime(conflictingBookings[0].endTime)}). Vui lòng chọn giờ khác.</p>}

            {/* Nút chọn nhanh */}
            <div className="flex items-center gap-1.5">
              <span className="text-[10px] font-semibold text-slate-400 shrink-0">Chọn nhanh:</span>
              {[1, 2, 3, 4, 8].map((h) => (
                <button
                  key={h}
                  type="button"
                  onClick={() => applyQuickHours(h)}
                  className={clsx(
                    "text-[11px] font-bold px-2.5 py-1 rounded-lg border transition-all active:scale-95",
                    durationInfo?.hours === h && !durationInfo?.isNextDay
                      ? "bg-blue-600 text-white border-blue-600 shadow-sm"
                      : "bg-white text-slate-600 border-slate-200 hover:bg-slate-100"
                  )}
                >
                  +{h}h
                </button>
              ))}
            </div>

            {/* Chi tiết chi phí */}
            <div className="pt-2.5 border-t border-slate-200">
              <div className="flex justify-between items-center">
                <div>
                  <div className="flex items-center gap-1.5">
                    <p className="text-[10px] font-bold uppercase text-slate-500">Phí dự kiến ({durationInfo?.hours || 0} giờ tính phí)</p>
                    <button
                      type="button"
                      onClick={() => setShowFeeBreakdown((v) => !v)}
                      className="text-[10px] text-blue-600 font-bold underline hover:text-blue-800"
                    >
                      {showFeeBreakdown ? "Ẩn chi tiết" : "Xem chi tiết"}
                    </button>
                  </div>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    {durationInfo && (feeDetails.isCrossTier
                      ? `Bình quân: ${money(feeDetails.averageRate)}/giờ`
                      : `Đơn giá: ${money(feeDetails.averageRate)}/giờ`)}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-xl text-blue-600 font-black">{durationInfo ? money(feeDetails.totalFee) : "—"}</p>
                  <p className="text-[10px] text-slate-500">Cọc: <b className="text-slate-800">{money(platformConfig.deposit_amount)}</b></p>
                </div>
              </div>

              {/* Bảng chi tiết từng giờ */}
              {showFeeBreakdown && durationInfo && (
                <div className="mt-2.5 p-2 bg-white rounded-xl border border-slate-200 text-xs space-y-1">
                  <div className="text-[10px] font-bold text-slate-400 uppercase border-b pb-1 mb-1">
                    Chi tiết cước từng giờ:
                  </div>
                  {feeDetails.breakdown.map((item, idx) => (
                    <div key={idx} className="flex justify-between items-center text-[11px] text-slate-600">
                      <span>
                        • {item.hourLabel} <em className="not-italic text-[10px] text-slate-400">({item.label})</em>
                      </span>
                      <strong className="text-slate-900 font-mono">{money(item.rate)}</strong>
                    </div>
                  ))}
                  <div className="pt-1.5 border-t border-slate-100 flex justify-between font-bold text-slate-900 text-[11px]">
                    <span>Tổng cộng ({durationInfo?.hours || 0} giờ):</span>
                    <span className="text-blue-600">{money(feeDetails.totalFee)}</span>
                  </div>
                </div>
              )}
            </div>
          </div>
          <button onClick={() => void reserve()} disabled={platformConfig.maintenance_mode || submitting || !!loadError || !selected.dbId || !durationInfo || !startTime || selected.status === "disabled" || (selected.status !== "empty" && new Date(startTime).getTime() <= Date.now()) || conflictingBookings.length > 0 || new Date(startTime).getTime() < Date.now()} className="w-full py-3.5 bg-gradient-to-r from-blue-600 to-blue-700 text-white font-bold rounded-xl flex justify-center items-center gap-2 shadow-md shadow-blue-500/25 transition active:scale-95 disabled:opacity-50">
            <Clock3 size={16} /> {platformConfig.maintenance_mode ? "Hệ thống đang bảo trì" : submitting ? "Đang kiểm tra ô..." : "Tiếp tục đặt chỗ & thanh toán cọc"}</button>
        </div>
      )}
    </BottomSheet>

    {showLotSchedule && <div className="fixed inset-0 z-[120] bg-slate-950/60 flex items-end sm:items-center justify-center sm:p-4" role="dialog" aria-modal="true" aria-label={scheduleSpotId ? `Lịch đặt ô ${scheduleSpotId}` : "Lịch đặt cả bãi"}>
      <div className="w-full max-w-[430px] max-h-[85dvh] flex flex-col rounded-t-[24px] sm:rounded-[24px] bg-white shadow-2xl overflow-hidden">
        <div className="flex items-start justify-between gap-3 px-4 py-4 border-b border-slate-100">
          <div className="min-w-0"><h2 className="text-base font-bold text-slate-900">{scheduleSpotId ? `Lịch đặt ô ${scheduleSpotId}` : "Lịch đặt cả bãi"}</h2>
            <p className="text-xs text-slate-500 mt-0.5">{lot.name} · {visibleSchedule.length} lượt đặt sắp tới</p></div>
          <button type="button" onClick={() => setShowLotSchedule(false)} aria-label="Đóng lịch đặt" className="shrink-0 p-1.5 rounded-full bg-slate-100 text-slate-600"><X size={17} /></button>
        </div>
        <div className="overflow-y-auto px-4 py-3 space-y-2">
          {visibleSchedule.length === 0 ? <p className="py-10 text-center text-sm text-slate-500">Chưa có lịch đặt sắp tới.</p> : visibleSchedule.map((item, index) =>
            <div key={`${item.spotId}-${item.startTime}-${index}`} className={clsx("rounded-xl border p-3", item.isMine ? "border-blue-200 bg-blue-50" : "border-slate-200 bg-white")}>
              <div className="flex items-center justify-between gap-2 text-xs"><b className="text-slate-900">Ô {item.spotId}</b>
                <span className={clsx("font-semibold", item.isMine ? "text-blue-700" : "text-slate-500")}>{item.isMine ? "Bạn đã đặt" : "Đã đặt"}</span></div>
              <p className="mt-1 text-xs leading-5 text-slate-700 break-words">{formatBookingTime(item.startTime)}<span className="mx-1 text-slate-400">→</span>{formatBookingTime(item.endTime)}</p>
            </div>)}
        </div>
      </div>
    </div>}

    {dialog && <div className="fixed inset-0 z-50 bg-slate-950/65 flex items-end sm:items-center justify-center sm:p-4">
      <div className="bg-white rounded-t-[28px] sm:rounded-[28px] w-full max-w-[430px] max-h-[88dvh] overflow-y-auto p-5 pb-6 shadow-2xl">
        {dialog === "choose" ? <>
          <div className="flex items-start justify-between mb-4"><div><h2 className="text-lg font-black">Bạn đang đi xe nào?</h2>
            <p className="text-xs text-slate-500">Chọn xe trước để xem ô đỗ phù hợp.</p></div>
            <button onClick={() => setDialog(null)}><X size={19} /></button></div>
          {!vehiclesReady ? <p className="bg-slate-50 rounded-xl p-4 text-sm">{vehicleSyncError || "Đang tải danh sách xe..."}</p> : vehicles.length ? <div className="space-y-2">
            {vehicles.map(v => <button key={v.id} onClick={() => pickVehicle(v)} className="w-full text-left border border-slate-200 rounded-2xl p-3 flex gap-3 items-center bg-slate-50 hover:bg-blue-50/60 hover:border-blue-300 active:scale-[0.99] transition-all">
              {v.type === "EV" ? <BatteryCharging size={23} className="text-blue-600" /> : <CarFront size={23} className="text-blue-600" />}
              <span className="flex-1 min-w-0"><b className="text-sm block truncate">{v.name}</b><small className="text-slate-500">{v.plate} · {v.type === "EV" ? `EV ${v.evBodyType || "SUV"}` : v.type}</small></span>
              <ChevronRight size={18} className="text-slate-400" />
            </button>)}
          </div> : <p className="bg-slate-50 rounded-xl p-4 text-sm">Bạn chưa có xe. Hãy thêm xe vào hồ sơ.</p>}
          <Link href="/my-vehicles" className="block mt-4 rounded-xl bg-slate-100 text-center text-blue-700 font-bold py-3 text-sm">+ Quản lý / thêm xe</Link>
        </> : <>
          <div className="text-center mb-4"><BatteryCharging size={36} className="mx-auto text-blue-600 mb-2" />
            <h2 className="text-lg font-black">Xe điện có cần sạc không?</h2><p className="text-xs text-slate-500">{car?.name} · {car?.plate}</p></div>
          <button onClick={() => { setNeedsCharging(true); setSpotId(null); setDialog(null) }} className="w-full p-4 bg-emerald-50 border-2 border-emerald-300 rounded-2xl flex gap-3 items-center text-left mb-3">
            <Zap size={23} className="text-emerald-600" /><span><b className="block text-sm">Có, tôi cần sạc</b><small className="text-emerald-700">Lọc ô sạc EV đang trống</small></span></button>
          <button onClick={() => { setNeedsCharging(false); setSpotId(null); setDialog(null) }} className="w-full p-4 bg-slate-50 border-2 border-slate-200 rounded-2xl flex gap-3 items-center text-left">
            <CarFront size={23} className="text-blue-600" /><span><b className="block text-sm">Không cần sạc</b><small className="text-slate-600">Lọc ô thường theo kích thước xe</small></span></button>
          <button onClick={() => setDialog("choose")} className="block mx-auto mt-4 text-xs text-blue-600 font-bold">Đổi xe khác</button>
        </>}
      </div>
    </div>}
  </div>;
}
