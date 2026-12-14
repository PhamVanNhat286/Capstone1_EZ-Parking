"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Building2,
  CarFront,
  ChevronDown,
  CircleHelp,
  Clock3,
  Copy,
  Download,
  MapPin,
  Navigation,
  QrCode,
  RefreshCw,
  Share2,
  Ticket,
  Wallet,
  X,
} from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import {
  getLotByIdApi,
  getReservationByIdApi,
  getRelocationOptionsApi,
  cancelReservationApi,
  requestOccupiedSlotRefundApi,
  switchReservationSlotApi,
  getCheckoutQuoteApi,
  createCheckoutBankQrApi,
  getBankPaymentStatusApi,
  payCheckoutWalletApi,
  type RelocationOption,
  type CheckoutPaymentInfo,
  type CheckoutSummaryData,
} from "@/lib/api";
import { lots } from "@/lib/mock/lots";
import { calculateDetailedFee } from "@/lib/pricing";
import { useStore } from "@/store";
import { formatBookingTime } from "@/lib/booking-time";

const DEPOSIT = 50_000;
const HH_MM_REGEX = /^\d{1,2}:\d{2}$/;
const money = (n: number) => Math.max(0, Math.round(n)).toLocaleString("vi-VN") + "đ";
const timer = (sec: number) =>
  `${String(Math.floor(sec / 60)).padStart(2, "0")}:${String(sec % 60).padStart(2, "0")}`;

const formatClockTime = (value?: string | number | null): string | null => {
  if (value === undefined || value === null || value === "") return null;
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (HH_MM_REGEX.test(trimmed)) {
      const [h, m] = trimmed.split(":");
      return `${h.padStart(2, "0")}:${m.padStart(2, "0")}`;
    }
  }
  const date = new Date(value);
  if (isNaN(date.getTime())) return null;
  return date.toLocaleTimeString("vi-VN", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
};

const formatDateDMY = (value?: string | number | Date | null): string | null => {
  if (value === undefined || value === null || value === "") return null;
  const date = value instanceof Date ? value : new Date(value);
  if (isNaN(date.getTime())) return null;
  const day = String(date.getDate()).padStart(2, "0");
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const year = date.getFullYear();
  return `${day}/${month}/${year}`;
};

const resolveDateObj = (
  raw?: string | number | null,
  fallbackBaseMs?: number,
  addDay = false
): Date | null => {
  if (raw !== undefined && raw !== null && raw !== "") {
    if (typeof raw === "string" && HH_MM_REGEX.test(raw.trim())) {
      const [h, m] = raw.trim().split(":").map(Number);
      const base = new Date(fallbackBaseMs || Date.now());
      base.setHours(h, m, 0, 0);
      if (addDay) base.setDate(base.getDate() + 1);
      return base;
    }
    const parsed = new Date(raw);
    if (!isNaN(parsed.getTime())) return parsed;
  }
  return null;
};

const computeParkingDuration = (
  startRaw?: string | null,
  endRaw?: string | null,
  fallbackHours = 2
): { hours: number; isNextDay: boolean } => {
  if (startRaw && endRaw) {
    const sStr = startRaw.trim();
    const eStr = endRaw.trim();

    if (HH_MM_REGEX.test(sStr) && HH_MM_REGEX.test(eStr)) {
      const [sH, sM] = sStr.split(":").map(Number);
      const [eH, eM] = eStr.split(":").map(Number);
      const startTotal = sH * 60 + sM;
      let endTotal = eH * 60 + eM;
      let isNextDay = false;
      if (endTotal <= startTotal) {
        endTotal += 24 * 60;
        isNextDay = true;
      }
      const hours = Math.max(1, Math.ceil((endTotal - startTotal) / 60));
      return { hours, isNextDay };
    }

    const startDate = new Date(sStr);
    const endDate = new Date(eStr);
    if (!isNaN(startDate.getTime()) && !isNaN(endDate.getTime())) {
      const diffMs = endDate.getTime() - startDate.getTime();
      if (diffMs > 0) {
        const totalMinutes = Math.round(diffMs / 60000);
        const hours = Math.max(1, Math.ceil(totalMinutes / 60));
        const isNextDay =
          startDate.getFullYear() !== endDate.getFullYear() ||
          startDate.getMonth() !== endDate.getMonth() ||
          startDate.getDate() !== endDate.getDate();
        return { hours, isNextDay };
      }
    }
  }

  return { hours: Math.max(1, fallbackHours || 2), isNextDay: false };
};

export default function TicketPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const user = useStore((s) => s.user);
  const activeBooking = useStore((s) => s.activeBooking);
  const history = useStore((s) => s.history);
  const vehicles = useStore((s) => s.vehicles);
  const markExpired = useStore((s) => s.markExpired);
  const markCompleted = useStore((s) => s.markCompleted);
  const cancelBooking = useStore((s) => s.cancelBooking);
  const setWalletBalance = useStore((s) => s.setWalletBalance);
  const addToast = useStore((s) => s.addToast);
  const isDemo = useStore((s) => s.isDemo);

  const [dbBooking, setDbBooking] = useState<any | null>(null);
  const [isLoadingDb, setIsLoadingDb] = useState(false);
  const [relocation, setRelocation] = useState<{ originalSlot: string; options: RelocationOption[] } | null>(null);
  const [moving, setMoving] = useState(false);
  const [checkoutQuote, setCheckoutQuote] = useState<CheckoutSummaryData | null>(null);
  const [checkoutPayment, setCheckoutPayment] = useState<CheckoutPaymentInfo | null>(null);
  const [checkoutLoading, setCheckoutLoading] = useState(false);
  const [checkoutError, setCheckoutError] = useState("");

  // Fetch real reservation detail & QR from PostgreSQL Database
  const fetchDbReservation = async () => {
    if (!id) return;
    setIsLoadingDb(true);
    try {
      const res = await getReservationByIdApi(id, user?.token);
      if (res && res.success && res.data) {
        setDbBooking(res.data);
      }
    } catch (err) {
      console.warn("Không thể tải chi tiết vé từ CSDL:", err);
    } finally {
      setIsLoadingDb(false);
    }
  };

  useEffect(() => {
    fetchDbReservation();
  }, [id, user?.token]);

  // Merge DB booking or Fallback to Store
  const booking = dbBooking
    ? {
        id: `EZ-${dbBooking.id}`,
        backendId: dbBooking.id,
        lotId: String(dbBooking.parking_lot_id),
        spotId: dbBooking.slot_code,
        vehicleId: String(dbBooking.vehicle_id || ""),
        status: dbBooking.status,
        holdExpiresAt: dbBooking.hold_expires_at ? new Date(dbBooking.hold_expires_at).getTime() : 0,
        arrivalExpiresAt: dbBooking.arrival_expires_at ? new Date(dbBooking.arrival_expires_at).getTime() : 0,
        startTime: dbBooking.start_time,
        endTime: dbBooking.expected_end_time,
        estimatedHours: computeParkingDuration(dbBooking.start_time, dbBooking.expected_end_time, 2).hours,
        createdAt: new Date(dbBooking.created_at).getTime(),
        depositAmount: Number(dbBooking.deposit_amount) || DEPOSIT,
        hourlyRate: Number(dbBooking.hourly_rate) || 20000,
        totalAmount: dbBooking.total_amount != null ? Number(dbBooking.total_amount) : undefined,
        qrPayload: dbBooking.qr_payload,
        licensePlate: dbBooking.license_plate,
        vehicleType: dbBooking.vehicle_type,
        vehicleName: dbBooking.vehicle_name,
        lotName: dbBooking.lot_name,
        lotAddress: dbBooking.lot_address,
        latitude: dbBooking.latitude,
        longitude: dbBooking.longitude,
        checkInAt: dbBooking.check_in_at,
        checkOutAt: dbBooking.check_out_at,
        refundPending: Boolean(dbBooking.refund_pending),
        cancelReason: dbBooking.cancel_reason,
      }
    : activeBooking?.id === id || String(activeBooking?.backendId) === id
    ? activeBooking
    : history.find((item) => item.id === id || String(item.backendId) === id);

  const vehicle = dbBooking
    ? {
        plate: dbBooking.license_plate || "43A-123.45",
        type: dbBooking.vehicle_type || "SUV",
        name: dbBooking.vehicle_name || "Xe của bạn",
      }
    : vehicles.find((v) => v.id === booking?.vehicleId) || {
        plate: "43A-123.45",
        type: "SUV",
        name: "Xe của bạn",
      };

  const fallback = lots.find((l) => l.id === booking?.lotId) || lots[0];

  const [lot, setLot] = useState({
    name: dbBooking?.lot_name || fallback.name,
    address: dbBooking?.lot_address || fallback.address,
    price: dbBooking ? Number(dbBooking.hourly_rate) || fallback.price : fallback.price,
    latitude: dbBooking ? Number(dbBooking.latitude) || fallback.latitude : fallback.latitude,
    longitude: dbBooking ? Number(dbBooking.longitude) || fallback.longitude : fallback.longitude,
  });
  const [now, setNow] = useState(Date.now());
  const [ready, setReady] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [showRules, setShowRules] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const [showCancel, setShowCancel] = useState(false);
  const [showCancelConfirm, setShowCancelConfirm] = useState(false);
  const [canceling, setCanceling] = useState(false);
  const [expandLate, setExpandLate] = useState(false);

  const reservationKey = booking?.backendId || booking?.id;
  const bookingStatus = booking?.status;
  const bookingStart = booking?.startTime;
  const arrivalExpiry = booking?.arrivalExpiresAt;
  useEffect(() => {
    if (bookingStatus !== "paid" || !reservationKey || !user?.token) return;
    let cancelled = false;
    const check = async () => {
      if (!bookingStart || Date.now() < new Date(bookingStart).getTime() ||
          !arrivalExpiry || Date.now() > arrivalExpiry) return;
      try {
        const result = await getRelocationOptionsApi(reservationKey, user.token);
        if (!cancelled && result.success) setRelocation(result.data?.needsMove ? {
          originalSlot: result.data.originalSlot, options: result.data.options,
        } : null);
      } catch { /* Thử lại khi lần làm mới tiếp theo chạy. */ }
    };
    void check();
    const timerId = window.setInterval(() => void check(), 10000);
    return () => { cancelled = true; window.clearInterval(timerId); };
  }, [reservationKey, bookingStatus, bookingStart, arrivalExpiry, user?.token]);

  useEffect(() => {
    if (bookingStatus !== "entered" || !reservationKey || !user?.token) {
      setCheckoutQuote(null);
      return;
    }
    let cancelled = false;
    const loadQuote = async () => {
      const res = await getCheckoutQuoteApi(reservationKey, user.token);
      if (cancelled || !res.success || !res.data) return;
      setCheckoutQuote(res.data);
      const serverPayment = res.data.active_payment;
      if (serverPayment) {
        setCheckoutPayment((prev) => {
          if (!prev || prev.status !== "pending" || prev.attempt_id !== serverPayment.attempt_id) {
            return serverPayment;
          }
          return prev;
        });
      }
    };
    void loadQuote();
    const timerId = window.setInterval(() => void loadQuote(), 15000);
    return () => {
      cancelled = true;
      window.clearInterval(timerId);
    };
  }, [reservationKey, bookingStatus, user?.token]);

  const activeCheckoutAttemptId = checkoutPayment?.status === "pending" ? checkoutPayment.attempt_id : "";
  useEffect(() => {
    if (!activeCheckoutAttemptId) return;
    let stopped = false;
    const poll = async () => {
      const res = await getBankPaymentStatusApi(activeCheckoutAttemptId);
      if (stopped || !res.success || !res.payment) return;
      const mergedPayment: CheckoutPaymentInfo = {
        ...res.payment,
        attempt_id: res.payment.attempt_id || activeCheckoutAttemptId,
      };
      setCheckoutPayment(mergedPayment);
      if (mergedPayment.status === "success") {
        stopped = true;
        if (activeBooking && (activeBooking.id === `EZ-${dbBooking?.id}` || String(activeBooking.backendId) === String(dbBooking?.id))) {
          markCompleted();
        }
        addToast("Thanh toán QR ra bãi thành công! Cổng đã mở.", "success");
        await fetchDbReservation();
      }
    };
    void poll();
    const timerId = window.setInterval(() => {
      if (!stopped) void poll();
    }, 3000);
    return () => {
      stopped = true;
      window.clearInterval(timerId);
    };
  }, [activeCheckoutAttemptId]);

  const handleCreateCheckoutQr = async () => {
    if (!reservationKey || !user?.token || checkoutLoading) return;
    setCheckoutLoading(true);
    setCheckoutError("");
    try {
      const res = await createCheckoutBankQrApi(reservationKey, user.token);
      if (!res?.success) {
        setCheckoutError(res?.message || "Không tạo được mã QR thanh toán ra bãi.");
        if (res?.quote) setCheckoutQuote(res.quote);
        return;
      }
      if (res.quote) setCheckoutQuote(res.quote);
      if (res.paymentRequired === false) {
        addToast(res.message || "Tiền cọc đã đủ, không cần thanh toán thêm.", "info");
        return;
      }
      if (res.payment) {
        setCheckoutPayment(res.payment);
      }
    } catch {
      setCheckoutError("Không kết nối được máy chủ để tạo mã QR.");
    } finally {
      setCheckoutLoading(false);
    }
  };

  const handlePayCheckoutWallet = async () => {
    if (!reservationKey || !user?.token || checkoutLoading) return;
    setCheckoutLoading(true);
    setCheckoutError("");
    try {
      const res = await payCheckoutWalletApi(reservationKey, user.token);
      if (!res?.success) {
        setCheckoutError(res?.message || "Không thanh toán được bằng Ví EZ-Space.");
        return;
      }
      if (res.data?.wallet_balance !== undefined) {
        setWalletBalance(Number(res.data.wallet_balance));
      }
      if (activeBooking && (activeBooking.id === `EZ-${dbBooking?.id}` || String(activeBooking.backendId) === String(dbBooking?.id))) {
        markCompleted();
      }
      setCheckoutPayment(null);
      addToast(res.message || "Thanh toán ra bãi thành công!", "success");
      await fetchDbReservation();
    } catch {
      setCheckoutError("Không kết nối được máy chủ thanh toán.");
    } finally {
      setCheckoutLoading(false);
    }
  };

  const moveToSlot = async (slot: RelocationOption) => {
    if (!reservationKey || moving) return;
    setMoving(true);
    try {
      const result = await switchReservationSlotApi(reservationKey, slot.id, user?.token);
      if (!result.success) { addToast(result.message || "Không đổi được ô", "error"); return; }
      addToast(`Đã chuyển vé sang ô ${result.data?.slot_code || slot.code}`, "success");
      setRelocation(null);
      await fetchDbReservation();
    } catch { addToast("Không kết nối được máy chủ để đổi ô", "error"); }
    finally { setMoving(false); }
  };

  const requestRefund = async () => {
    if (!reservationKey || moving) return;
    setMoving(true);
    try {
      const result = await requestOccupiedSlotRefundApi(reservationKey, user?.token);
      if (!result.success) { addToast(result.message || "Không gửi được yêu cầu hoàn cọc", "error"); return; }
      if (result.data) setWalletBalance(Number(result.data.wallet_balance));
      addToast("Đã hoàn cọc vào Ví EZ-Space.", "success");
      useStore.getState().releaseSpot();
      router.replace("/history");
    } catch { addToast("Không kết nối được máy chủ để yêu cầu hoàn cọc", "error"); }
    finally { setMoving(false); }
  };

  useEffect(() => {
    if (dbBooking) {
      setLot({
        name: dbBooking.lot_name || fallback.name,
        address: dbBooking.lot_address || fallback.address,
        price: Number(dbBooking.hourly_rate) || fallback.price,
        latitude: Number(dbBooking.latitude) || fallback.latitude,
        longitude: Number(dbBooking.longitude) || fallback.longitude,
      });
    }
  }, [dbBooking, fallback]);

  useEffect(() => {
    setReady(true);
    const intervalId = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(intervalId);
  }, []);

  useEffect(() => {
    if (!booking?.lotId) return;
    const base = lots.find((l) => l.id === booking.lotId) || lots[0];
    setLot({
      name: base.name,
      address: base.address,
      price: base.price,
      latitude: base.latitude,
      longitude: base.longitude,
    });
    let cancelled = false;
    void getLotByIdApi(booking.lotId).then((data) => {
      if (cancelled || !data) return;
      const lockedRate = dbBooking ? Number(dbBooking.hourly_rate) : 0;
      const price = lockedRate > 0 ? lockedRate : Number(data.pricing_rules?.[0]?.hourly_rate || data.price || base.price);
      setLot({
        name: data.name || base.name,
        address: data.address || base.address,
        price: price > 0 ? price : base.price,
        latitude: Number(data.latitude) || base.latitude,
        longitude: Number(data.longitude) || base.longitude,
      });
    });
    return () => {
      cancelled = true;
    };
  }, [booking?.lotId, dbBooking?.hourly_rate]);

  useEffect(() => {
    const matchesActive =
      activeBooking &&
      (activeBooking.id === id || String(activeBooking.backendId) === String(id).replace(/^EZ-/i, ""));
    if (
      ready &&
      matchesActive &&
      activeBooking.status === "paid" &&
      activeBooking.arrivalExpiresAt &&
      activeBooking.arrivalExpiresAt <= now
    ) {
      markExpired();
    }
  }, [ready, activeBooking, id, now, markExpired]);

  if (!ready) {
    return <div className="min-h-full bg-slate-50 grid place-items-center">Đang tải vé...</div>;
  }

  if (!booking) {
    return (
      <div className="min-h-full bg-slate-50 flex flex-col items-center justify-center p-6 text-center">
        <Ticket size={40} className="text-slate-400" />
        <h2 className="text-lg font-extrabold mt-3">Không tìm thấy vé</h2>
        <p className="text-sm text-slate-500 mt-1">Hãy kiểm tra lịch sử hoặc đặt chỗ mới.</p>
        <button
          onClick={() => router.push("/history")}
          className="w-full py-3 bg-blue-600 text-white rounded-xl font-bold mt-5"
        >
          Lịch sử đặt chỗ
        </button>
      </div>
    );
  }

  const qrOpensAt = new Date(booking.startTime).getTime() - 20 * 60_000;
  const beforeQrWindow = booking.status === "paid" && now < qrOpensAt;
  const showQR = booking.status === "entered" || (booking.status === "paid" && now <= (booking.arrivalExpiresAt || 0));
  const validQR = showQR && !beforeQrWindow;
  const isRefunded = booking.status === "refunded";
  const isForfeited = booking.status === "forfeited";
  const refundPending = "refundPending" in booking && Boolean(booking.refundPending);
  const isCancelledWithoutDeposit = booking.status === "cancelled" && !refundPending;
  const refundDestination = " vào Ví EZ-Space";
  const remaining =
    booking.status === "paid" ? Math.max(0, Math.ceil(((booking.arrivalExpiresAt || 0) - now) / 1000)) : 0;
  const qrPayload =
    dbBooking?.qr_payload ||
    `EZPARKING-DEMO-TICKET|ID=${booking.id}|LOT=${booking.lotId}|SPOT=${booking.spotId}|VEHICLE=${vehicle?.plate || "UNKNOWN"}`;

  const startTimeFormatted = formatClockTime(booking.startTime);
  const endTimeFormatted = formatClockTime(booking.endTime);
  const parkingDuration = computeParkingDuration(
    booking.startTime,
    booking.endTime,
    booking.estimatedHours || 2
  );
  const billableHours = parkingDuration.hours;
  const createdTimeFormatted = formatClockTime(booking.createdAt);
  const createdDateFormatted = formatDateDMY(booking.createdAt);
  const arrivalTimeFormatted = formatClockTime(booking.arrivalExpiresAt);
  const arrivalDateFormatted = formatDateDMY(booking.arrivalExpiresAt);
  const startDateObj = resolveDateObj(booking.startTime, booking.createdAt);
  const endDateObj = resolveDateObj(booking.endTime, booking.createdAt, parkingDuration.isNextDay);
  const startDateFormatted = formatDateDMY(startDateObj);
  const endDateFormatted = formatDateDMY(endDateObj);
  const parkingDateRange =
    startDateFormatted && endDateFormatted
      ? startDateFormatted === endDateFormatted
        ? startDateFormatted
        : `${startDateFormatted} → ${endDateFormatted}`
      : startDateFormatted || createdDateFormatted;
  const depositAmount = dbBooking ? Number(dbBooking.deposit_amount) || DEPOSIT : DEPOSIT;
  const startRefDate = startDateObj || new Date(booking.createdAt || Date.now());
  const estimatedFeeDetails = calculateDetailedFee(
    booking.lotId,
    startTimeFormatted || "",
    billableHours,
    lot.price,
    startRefDate
  );
  const isCompletedWithActualTotal =
    booking.status === "completed" && Number(dbBooking?.total_amount) > 0;
  const penaltyBlockMinutes = checkoutQuote?.penalty_block_minutes || 5;
  const penaltyPerBlock = checkoutQuote?.penalty_per_block || 5000;
  const liveOverdueMs =
    booking.status === "entered" && endDateObj ? Math.max(0, now - endDateObj.getTime()) : 0;
  const liveOverdueMinutes =
    booking.status === "entered"
      ? Math.max(checkoutQuote?.overdue_minutes || 0, liveOverdueMs > 0 ? Math.ceil(liveOverdueMs / 60_000) : 0)
      : 0;
  const liveOverdueBlocks = liveOverdueMinutes > 0 ? Math.ceil(liveOverdueMinutes / penaltyBlockMinutes) : 0;
  const liveOverdueFee = liveOverdueBlocks * penaltyPerBlock;
  const bookedFeeBase = checkoutQuote?.booked_fee ?? estimatedFeeDetails.totalFee;
  const total = isCompletedWithActualTotal
    ? Number(dbBooking.total_amount)
    : bookedFeeBase + liveOverdueFee;
  const remainingFee = Math.max(0, total - depositAmount);
  const estimatedRefund = Math.max(0, depositAmount - total);
  const checkoutQrExpiresMs = checkoutPayment?.expires_at ? new Date(checkoutPayment.expires_at).getTime() : 0;
  const checkoutQrSec = Number.isFinite(checkoutQrExpiresMs) ? Math.max(0, Math.ceil((checkoutQrExpiresMs - now) / 1000)) : 0;
  const checkoutQrExpired = Boolean(
    checkoutPayment && (checkoutPayment.status === "expired" || (checkoutPayment.status === "pending" && checkoutQrSec === 0))
  );

  const handleCancelBooking = async () => {
    if (canceling) return;
    setCanceling(true);
    try {
      const resId = dbBooking?.id || booking?.backendId || booking?.id;
      if (!resId) throw new Error("Không tìm thấy mã vé để hủy. Vui lòng tải lại trang.");
      const cancelRes = await cancelReservationApi(resId, user?.token);
      if (cancelRes?.success) {
        if (cancelRes.data?.refunded) {
          const refundAmt = Number(cancelRes.data.refund_amount || 50000);
          setWalletBalance(Number(cancelRes.data.wallet_balance));
          addToast(`Đã hủy vé và hoàn ${refundAmt.toLocaleString("vi-VN")}đ vào Ví EZ-Space.`, "success");
        } else {
          throw new Error(cancelRes?.message || "Không hủy được vé trên máy chủ.");
        }
      } else {
        throw new Error(cancelRes?.message || "Không hủy được vé trên máy chủ.");
      }
      if (activeBooking?.id === booking.id) cancelBooking();
      setShowCancel(false);
      setShowCancelConfirm(false);
      router.replace("/history");
    } catch (error) {
      addToast(error instanceof Error ? error.message : "Không hủy được vé. Vui lòng thử lại.", "error");
    } finally {
      setCanceling(false);
    }
  };

  const doCopy = async () => {
    try {
      await navigator.clipboard.writeText(booking.id);
      addToast("Đã sao chép mã vé", "success");
    } catch {
      addToast("Không sao chép được", "error");
    }
  };

  const share = async () => {
    const text = `Vé EZ-Parking ${booking.id} – ${lot.name} – Ô ${booking.spotId}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: "Vé EZ-Parking", text });
      } else {
        await navigator.clipboard.writeText(text);
        addToast("Đã sao chép thông tin vé", "success");
      }
    } catch {
      /* Người dùng đóng hộp thoại chia sẻ */
    }
  };

  const saveQR = () => {
    if (!showQR) {
      const reason = refundPending ? "vé đang chờ hoàn cọc."
        : isRefunded ? "vé đã được hoàn cọc."
        : booking.status === "forfeited" ? "vé đã quá hạn vào bãi."
        : booking.status === "cancelled" ? "vé đã bị hủy."
        : booking.status === "completed" ? "lượt đỗ đã hoàn thành."
        : "vé đã quá hạn vào bãi.";
      addToast(`Không thể tải mã QR vì ${reason}`, "info");
      return;
    }
    const svg = document.querySelector("#ticket-qr svg");
    if (!svg) { addToast("Không tạo được mã QR. Vui lòng thử lại.", "error"); return; }
    const el = svg.cloneNode(true) as SVGElement;
    el.setAttribute("xmlns", "http://www.w3.org/2000/svg");
    const blob = new Blob([new XMLSerializer().serializeToString(el)], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `ve-demo-${booking.id}.svg`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    addToast("Đã lưu ảnh QR mô phỏng", "success");
  };

  const openGoogleMaps = () => {
    const destinationQuery = encodeURIComponent(`${lot.name}, ${lot.address || "Đà Nẵng"}`);
    const url = `https://www.google.com/maps/dir/?api=1&destination=${destinationQuery}&travelmode=driving`;
    window.open(url, "_blank");
  };

  const statusText =
    refundPending
      ? "CHỜ HOÀN CỌC"
      : booking.status === "paid"
      ? "ĐÃ ĐẶT CỌC"
      : booking.status === "entered"
      ? "ĐÃ CHECK-IN"
      : booking.status === "completed"
      ? "ĐÃ HOÀN THÀNH"
      : booking.status === "cancelled"
      ? "ĐÃ HỦY"
      : booking.status === "refunded"
      ? "ĐÃ HOÀN CỌC"
      : booking.status === "forfeited"
      ? "QUÁ HẠN · MẤT CỌC"
      : "CHƯA THANH TOÁN";

  return (
    <div className="h-full flex flex-col bg-[#f1f5f9] text-slate-900 overflow-hidden">
      {/* 1. Header cố định phía trên */}
      <header className="shrink-0 bg-white sticky top-0 z-20 px-4 py-3 flex justify-between items-center border-b border-slate-100 shadow-xs">
        <button
          aria-label="Quay lại"
          onClick={() => router.push(booking.status === "paid" ? "/explore" : "/history")}
          className="w-9 h-9 rounded-full bg-slate-100 grid place-items-center active:scale-95 transition-transform"
        >
          <ArrowLeft size={19} />
        </button>
        <div className="text-center">
          <h1 className="font-extrabold text-base">{isForfeited ? "Chi tiết vé quá hạn" : isRefunded || refundPending || isCancelledWithoutDeposit ? "Chi tiết vé đã hủy" : "Vé vào bãi"}</h1>
          <p className="text-[11px] text-slate-500">{isForfeited ? "Vé hết hiệu lực và tiền cọc đã bị khấu trừ" : isRefunded ? "Cọc đã được hoàn vào Ví EZ-Space" : refundPending ? "Yêu cầu hoàn cọc đang xử lý" : isCancelledWithoutDeposit ? "Lượt giữ chỗ đã hủy" : "Đưa mã QR cho nhân viên quét tại cổng"}</p>
        </div>
        <button
          aria-label="Trợ giúp"
          onClick={() => setShowHelp(true)}
          className="w-9 h-9 rounded-full bg-slate-100 grid place-items-center active:scale-95 transition-transform"
        >
          <CircleHelp size={18} />
        </button>
      </header>

      {/* 2. Thân nội dung cuộn (kéo lên kéo xuống thoải mái) */}
      <div className="flex-1 overflow-y-auto px-4 pt-4 pb-4 space-y-4 no-scrollbar">
        {/* Card trạng thái & Countdown */}
        <div
          className={`${
            refundPending
              ? "bg-amber-50 border-amber-200"
              : isForfeited
              ? "bg-rose-50 border-rose-200"
              : isRefunded
              ? "bg-emerald-50 border-emerald-200"
              : booking.status === "paid"
              ? "bg-blue-50 border-blue-100"
              : booking.status === "entered"
              ? "bg-emerald-50 border-emerald-100"
              : "bg-slate-200 border-slate-300"
          } border rounded-2xl p-4 flex items-center gap-3`}
        >
          <div className="w-11 h-11 rounded-full bg-white grid place-items-center text-blue-600 shrink-0">
            <Clock3 size={23} />
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex gap-1.5 items-center flex-wrap">
              <span className="text-[10px] font-black bg-blue-600 text-white rounded-md px-2 py-1">{statusText}</span>
              {booking.status === "paid" && (
                <span className="text-base font-black tabular-nums text-blue-700">{beforeQrWindow ? "Chưa đến giờ quét" : timer(remaining)}</span>
              )}
            </div>
            <p className="text-xs font-extrabold mt-1">
              {isForfeited ? "Quá hạn check-in; vé đã hết hiệu lực và mất cọc"
                : refundPending ? "Vé đã hủy; yêu cầu hoàn cọc đang được xử lý"
                : isRefunded ? "Vé đã hủy và tiền cọc đã được hoàn"
                : booking.status === "paid"
                ? beforeQrWindow
                  ? `Quét vào bãi từ ${new Date(qrOpensAt).toLocaleString("vi-VN", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" })}`
                  : `Đến bãi trước ${new Date(booking.arrivalExpiresAt || 0).toLocaleString("vi-VN", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" })}`
                : booking.status === "entered"
                ? "Xe đã được xác nhận vào bãi"
                : "Vé không còn dùng để vào bãi"}
            </p>
            {booking.status === "paid" && <p className="text-[11px] text-slate-500 mt-0.5">Quá hạn có thể mất tiền cọc</p>}
          </div>
          <button onClick={() => setShowRules(true)} className="text-[11px] text-blue-700 font-bold underline shrink-0">
            Quy định
          </button>
        </div>

        {/* Card mã QR & Thông tin chi tiết */}
        <section className="bg-white rounded-3xl shadow-sm border border-slate-100 overflow-hidden">
          <div className="text-center p-5">
            <div className="text-blue-600 text-xs font-extrabold flex items-center justify-center gap-1.5">
              <QrCode size={17} /> MÃ QR VÀO CỔNG
            </div>
            <p className="min-h-8 flex items-center justify-center text-[11px] text-slate-500 mt-1">
              {isForfeited ? "Vé quá hạn vào bãi" : refundPending ? "Vé đang chờ hoàn cọc" : isRefunded ? "Vé đã hoàn cọc" : isCancelledWithoutDeposit ? "Vé đã hủy" : booking.status === "completed" ? "Lượt đỗ đã hoàn thành" : beforeQrWindow ? "Mã vé đã có; quét được từ 20 phút trước giờ vào" : validQR ? "Mở mã tại thanh chắn barrier" : "Vé đã quá hạn vào bãi"}
            </p>
            <button
              onClick={() => setFullscreen(true)}
              title={showQR ? "Phóng to mã QR" : "Mã QR không còn hiệu lực"}
              disabled={!showQR}
              className={`mx-auto my-4 bg-white p-3 border-2 rounded-2xl relative ${
                validQR ? "border-blue-600" : beforeQrWindow ? "border-amber-400" : "border-slate-200 bg-slate-50"
              }`}
              id="ticket-qr"
            >
              {showQR ? <QRCodeSVG value={qrPayload} size={216} marginSize={1} fgColor="#0f172a" /> : <div className="w-[216px] h-[216px] grid place-items-center text-xs font-semibold text-slate-500 text-center">Mã QR không còn hiệu lực</div>}
              {showQR && <span className="absolute -bottom-3 left-1/2 -translate-x-1/2 bg-blue-600 text-white text-[10px] rounded-full px-3 py-1 whitespace-nowrap">Nhấn để phóng to</span>}
            </button>
            <div className="mt-6 flex justify-center gap-1.5 items-center">
              <strong className="text-lg tracking-wider font-black font-mono">{booking.id}</strong>
              <button onClick={doCopy} title="Sao chép mã vé" className="text-blue-600 p-1 active:scale-95 transition-transform">
                <Copy size={17} />
              </button>
            </div>
            <p className="text-[11px] text-slate-500 mt-2">
              {isForfeited ? `Cọc ${money(depositAmount)} đã bị khấu trừ do quá hạn đến bãi.` : refundPending ? "Yêu cầu hoàn cọc đang được xử lý." : isRefunded ? `Cọc ${money(depositAmount)} đã được hoàn${refundDestination}.` : isCancelledWithoutDeposit ? "Vé đã hủy trước khi trả cọc." : "Mã vé chỉ có hiệu lực trong luồng thử nghiệm EZ-Parking, chưa kết nối máy quét tại bãi."}
            </p>
            <div className="flex gap-2 mt-3">
              <button
                onClick={saveQR}
                className="flex-1 rounded-xl bg-slate-100 py-2 text-xs font-bold flex items-center justify-center gap-1 active:scale-95 transition-transform"
              >
                <Download size={15} /> Lưu mã
              </button>
              <button
                onClick={share}
                className="flex-1 rounded-xl bg-slate-100 py-2 text-xs font-bold flex items-center justify-center gap-1 active:scale-95 transition-transform"
              >
                <Share2 size={15} /> Chia sẻ
              </button>
            </div>
          </div>

          <div className="relative border-t-2 border-dashed border-slate-200 mx-4">
            <span className="absolute -left-7 -top-3 w-5 h-5 rounded-full bg-[#f1f5f9]" />
            <span className="absolute -right-7 -top-3 w-5 h-5 rounded-full bg-[#f1f5f9]" />
          </div>

          <div className="p-4 space-y-4">
            <div className="flex gap-3 items-start">
              <div className="w-11 h-11 rounded-xl bg-blue-50 text-blue-600 grid place-items-center shrink-0">
                <Building2 size={22} />
              </div>
              <div>
                <h2 className="font-extrabold">{lot.name}</h2>
                <p className="text-xs mt-1 text-slate-500">{lot.address}</p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 bg-slate-50 rounded-2xl p-3">
              <div>
                <p className="text-[10px] text-slate-500">Ô đỗ đã đặt</p>
                <p className="text-blue-700 text-xl font-black">{booking.spotId}</p>
              </div>
              <div>
                <p className="text-[10px] text-slate-500">Loại xe</p>
                <p className="font-black text-sm">{vehicle?.type || "Xe hơi"}</p>
              </div>
            </div>

            <div className="flex items-center gap-3">
              <CarFront className="text-blue-600" size={19} />
              <div>
                <strong className="text-sm">{vehicle?.plate || "Không rõ biển số"}</strong>
                <p className="text-xs text-slate-500">{vehicle?.name || "Xe của bạn"}</p>
              </div>
            </div>

            <div className="text-xs">
              <span className="text-slate-500">Thời gian đỗ</span>
              <p className="font-bold text-sm text-slate-900 mt-1">
                {startTimeFormatted && endTimeFormatted
                  ? `${startTimeFormatted} - ${endTimeFormatted}`
                  : booking.startTime && booking.endTime
                  ? `${formatClockTime(booking.startTime)} - ${formatClockTime(booking.endTime)}`
                  : `${booking.estimatedHours || 2} giờ`}
              </p>
              {parkingDateRange && (
                <p className="text-xs text-slate-600 mt-0.5">{parkingDateRange}</p>
              )}
            </div>

            <div className="border-t border-slate-100 pt-3 text-xs space-y-2">
              {isForfeited ? (
                <>
                  <div className="flex justify-between"><span className="text-slate-500">Tiền cọc đã thanh toán</span><b>{money(depositAmount)}</b></div>
                  <div className="flex justify-between text-rose-700 font-bold"><span>Khấu trừ do quá hạn đến bãi</span><b>-{money(depositAmount)}</b></div>
                  <p className="text-[11px] text-slate-500">Lượt đỗ chưa bắt đầu nên không phát sinh phí đỗ.</p>
                </>
              ) : isCancelledWithoutDeposit ? (
                <p className="text-slate-600">Đã hủy trước khi thanh toán cọc. Không phát sinh khoản khấu trừ.</p>
              ) : isRefunded || refundPending ? (
                <>
                  <div className="flex justify-between"><span className="text-slate-500">Tiền cọc đã thanh toán</span><b>{money(depositAmount)}</b></div>
                  <div className="flex justify-between"><span className={refundPending ? "text-amber-700" : "text-emerald-700"}>{refundPending ? "Đang chờ hoàn cọc" : "Đã hoàn cọc"}</span><b className={refundPending ? "text-amber-700" : "text-emerald-700"}>{money(depositAmount)}</b></div>
                </>
              ) : (
              <>
              <div className="flex justify-between">
                <span className="text-slate-500">
                  {isCompletedWithActualTotal
                    ? "Tổng phí đỗ thực tế"
                    : `Phí đỗ đã đặt (${billableHours} giờ)`}
                </span>
                <b className="text-slate-800">{money(isCompletedWithActualTotal ? total : bookedFeeBase)}</b>
              </div>
              {!isCompletedWithActualTotal && liveOverdueFee > 0 && (
                <div className="flex justify-between text-rose-700 font-bold">
                  <span>
                    Phạt quá giờ ({liveOverdueMinutes}p · {liveOverdueBlocks} mốc {penaltyBlockMinutes}p × {money(penaltyPerBlock)})
                  </span>
                  <b>+{money(liveOverdueFee)}</b>
                </div>
              )}
              {!isCompletedWithActualTotal && liveOverdueFee > 0 && (
                <div className="flex justify-between border-t border-slate-100 pt-1.5 font-extrabold text-slate-900">
                  <span>Tổng tạm tính hiện tại</span>
                  <b>{money(total)}</b>
                </div>
              )}
              <div className="flex justify-between">
                <span className="text-slate-500">Cọc đã thanh toán</span>
                <b className="text-emerald-700">
                  {["paid", "entered", "completed"].includes(booking.status)
                    ? money(depositAmount)
                    : "Chưa thanh toán"}
                </b>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">
                  {isCompletedWithActualTotal ? "Phí thanh toán thêm" : "Phí cần thanh toán thêm"}
                </span>
                <b className={remainingFee > 0 && booking.status === "entered" ? "text-rose-700 text-sm" : ""}>{money(remainingFee)}</b>
              </div>
              {!isCompletedWithActualTotal &&
                estimatedRefund > 0 &&
                ["paid", "entered"].includes(booking.status) && (
                  <p className="text-[11px] text-slate-400">
                    Tiền cọc đã đủ trả phí dự kiến (dự kiến hoàn lại {money(estimatedRefund)} khi ra bãi nếu đúng thời gian).
                  </p>
                )}
              </>
              )}
            </div>
          </div>
        </section>

        {/* Cảnh báo quá giờ & Thanh toán QR khi ra bãi */}
        {booking.status === "entered" && (liveOverdueMinutes > 0 || remainingFee > 0 || checkoutPayment) && (
          <section className="rounded-3xl border-2 border-rose-200 bg-white p-4 space-y-3 shadow-sm">
            <div className="flex items-start gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-rose-50 text-rose-600 grid place-items-center shrink-0">
                <AlertTriangle size={19} />
              </div>
              <div className="flex-1 min-w-0">
                <h3 className="text-sm font-extrabold text-rose-800">
                  {liveOverdueMinutes > 0
                    ? `Đang đỗ quá giờ ${liveOverdueMinutes} phút`
                    : "Cần thanh toán phần chênh lệch trước khi ra bãi"}
                </h3>
                <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                  {liveOverdueMinutes > 0
                    ? `Phạt ${money(penaltyPerBlock)} / mỗi ${penaltyBlockMinutes} phút (${liveOverdueBlocks} mốc = ${money(liveOverdueFee)}).`
                    : "Tổng phí đỗ vượt tiền cọc đã thanh toán."}
                  {remainingFee > 0 ? ` Số tiền cần thanh toán thêm: ${money(remainingFee)}.` : " Tiền cọc hiện vẫn đủ khấu trừ."}
                </p>
              </div>
            </div>

            {remainingFee > 0 && (
              <div className="space-y-3">
                {checkoutPayment ? (
                  <div className="rounded-2xl border border-blue-200 bg-blue-50/50 p-3.5 space-y-3">
                    <div className="flex items-center justify-between text-xs font-bold">
                      <span className="text-blue-700 flex items-center gap-1.5">
                        <QrCode size={15} /> Mã QR thanh toán ra bãi
                      </span>
                      {!checkoutQrExpired && (
                        <span className="rounded-full bg-amber-100 text-amber-800 px-2 py-0.5 tabular-nums">
                          {timer(checkoutQrSec)}
                        </span>
                      )}
                    </div>
                    <div className="flex flex-col items-center">
                      <img
                        src={checkoutPayment.qr_url}
                        alt="Mã QR VietQR thanh toán quá giờ"
                        className={`w-56 max-w-full rounded-xl border border-slate-200 bg-white p-2 ${checkoutQrExpired ? "opacity-40 grayscale" : ""}`}
                      />
                      <p className="text-[11px] text-slate-600 text-center mt-2">
                        {checkoutQrExpired
                          ? "Mã QR đã hết hạn 5 phút. Nhấn tạo lại để lấy số tiền mới nhất."
                          : "Quét mã bằng app ngân hàng — hệ thống tự động đối soát SePay và mở cổng ra."}
                      </p>
                    </div>
                    <div className="rounded-xl bg-white border border-slate-200 p-2.5 text-xs space-y-1">
                      <div className="flex justify-between">
                        <span className="text-slate-500">Số tiền</span>
                        <strong className="text-rose-700">{money(checkoutPayment.amount_vnd)}</strong>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-500">Ngân hàng</span>
                        <strong>{checkoutPayment.bank_name}</strong>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-500">Số tài khoản</span>
                        <strong className="font-mono">{checkoutPayment.account_number}</strong>
                      </div>
                      <div className="flex justify-between items-center gap-2">
                        <span className="text-slate-500">Nội dung CK</span>
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await navigator.clipboard.writeText(checkoutPayment.transfer_content);
                              addToast("Đã sao chép nội dung chuyển khoản", "success");
                            } catch {
                              addToast("Không sao chép được", "error");
                            }
                          }}
                          className="inline-flex items-center gap-1 font-mono font-extrabold text-blue-700"
                        >
                          {checkoutPayment.transfer_content} <Copy size={13} />
                        </button>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={checkoutLoading}
                      onClick={() => void handleCreateCheckoutQr()}
                      className="w-full rounded-xl border border-slate-300 bg-white py-2 text-xs font-bold text-slate-700 flex items-center justify-center gap-1.5 disabled:opacity-50"
                    >
                      <RefreshCw size={14} /> Tạo lại mã QR mới
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={checkoutLoading}
                    onClick={() => void handleCreateCheckoutQr()}
                    className="w-full rounded-2xl bg-blue-600 hover:bg-blue-700 text-white py-3 text-xs font-extrabold flex items-center justify-center gap-2 disabled:opacity-50"
                  >
                    <QrCode size={16} />
                    {checkoutLoading ? "Đang tạo mã QR..." : `Lấy mã QR thanh toán (${money(remainingFee)})`}
                  </button>
                )}

                <button
                  type="button"
                  disabled={checkoutLoading}
                  onClick={() => void handlePayCheckoutWallet()}
                  className="w-full rounded-2xl border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 py-2.5 text-xs font-extrabold flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  <Wallet size={15} /> Thanh toán nhanh bằng Ví EZ-Space ({money(remainingFee)})
                </button>

                {checkoutError && (
                  <p className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs text-rose-700">{checkoutError}</p>
                )}
              </div>
            )}
          </section>
        )}

        {/* Accordion đến trễ */}
        <button
          onClick={() => setExpandLate((v) => !v)}
          className="bg-white border border-slate-100 w-full px-4 py-3 rounded-2xl text-left flex items-center gap-3 active:scale-[0.99] transition-transform"
        >
          <Clock3 size={17} className="text-amber-600" />
          <span className="flex-1 text-xs font-extrabold">Tôi đến trễ hơn dự kiến thì sao?</span>
          <ChevronDown size={17} className={expandLate ? "rotate-180 transition-transform" : "transition-transform"} />
        </button>
        {expandLate && (
          <div className="bg-amber-50 border border-amber-200/70 rounded-xl px-4 py-3 text-xs text-amber-950 leading-relaxed space-y-1.5 animate-fadeIn">
            <p>
              • <strong>Thời gian giữ chỗ:</strong> Hệ thống giữ ô đỗ thêm tối đa <strong>20 phút</strong> sau giờ vào đã đặt
              {arrivalTimeFormatted ? (
                <>
                  {" "}
                  (hạn chót vào bãi của vé này là <strong>{arrivalTimeFormatted}</strong>)
                </>
              ) : null}
              . Bạn cũng có thể quét QR vào sớm tối đa 20 phút nếu ô đã trống.
            </p>
            <p>
              • <strong>Nếu quá hạn chưa check-in:</strong> Lượt đặt sẽ tự động bị hủy để giải phóng ô đỗ và{" "}
              <strong>không hoàn lại tiền cọc ({money(depositAmount)})</strong>.
            </p>
            <p>
              • <strong>Cách xử lý khi không kịp đến:</strong> Hệ thống chưa hỗ trợ gia hạn giờ vào tự động. Bạn hãy chủ động bấm{" "}
              <strong>Hủy vé</strong> trước khi hết hạn giữ chỗ để được hoàn 100% cọc về Ví EZ-Space rồi đặt lại khung giờ mới.
            </p>
          </div>
        )}

        {booking.status === "paid" && relocation && (
          <section role="alert" className="rounded-2xl border-2 border-rose-300 bg-rose-50 p-4 space-y-3 text-sm">
            <p className="font-extrabold text-rose-800">Ô {relocation.originalSlot} vẫn còn xe của lượt trước</p>
            {relocation.options.length ? <>
              <p className="text-slate-700">Bãi có ô cùng loại và cùng mức giá. Chọn ô mới để cập nhật vé trước khi quét vào:</p>
              <div className="flex flex-wrap gap-2">{relocation.options.map((slot) => <button key={slot.id} type="button" disabled={moving} onClick={() => void moveToSlot(slot)} className="rounded-xl bg-blue-600 px-4 py-2 text-white font-bold disabled:opacity-50">Đồng ý chuyển sang {slot.code}</button>)}</div>
            </> : <>
              <p className="text-slate-700">Hiện không có ô tương đương. Bạn có thể hủy vé và nhận lại cọc trong Ví EZ-Space.</p>
              <button type="button" disabled={moving} onClick={() => void requestRefund()} className="rounded-xl bg-rose-600 px-4 py-2 text-white font-bold disabled:opacity-50">Hoàn cọc vào ví</button>
              <p className="text-xs text-rose-700">Hệ thống ghi yêu cầu để nhân viên đối soát; tiền chưa được hoàn tự động.</p>
            </>}
          </section>
        )}
      </div>

      {/* 3. Khung 3 nút cố định LUÔN Ở DƯỚI CÙNG (không bị cuộn mất) */}
      <div className="shrink-0 bg-white border-t border-slate-200/90 px-4 py-3 space-y-2 z-20 shadow-[0_-4px_20px_rgba(0,0,0,0.06)] pb-[calc(14px+env(safe-area-inset-bottom))]">
        {/* Nút 1: Dẫn đường đến bãi (Đi thẳng vào Google Maps) */}
        {validQR && (
          <button
            onClick={openGoogleMaps}
            className="w-full rounded-2xl bg-blue-600 hover:bg-blue-700 active:scale-[0.99] text-white py-3.5 font-extrabold flex items-center justify-center gap-2 shadow-md shadow-blue-500/20 transition-all"
          >
            <Navigation size={18} /> Dẫn đường đến bãi <ArrowRight size={17} />
          </button>
        )}

        {/* Nút 2: Trợ giúp */}
        <button
          onClick={() => setShowHelp(true)}
          className="w-full bg-white hover:bg-slate-50 active:scale-[0.99] rounded-2xl border border-slate-200 py-3 text-blue-700 font-bold flex items-center justify-center gap-2 transition-all text-sm"
        >
          <CircleHelp size={17} /> Trợ giúp
        </button>

        {/* Nút 3: Hủy đặt chỗ */}
        {booking.status === "paid" && (
          <button
            onClick={() => setShowCancel(true)}
            className="block mx-auto pt-1 pb-0.5 text-xs font-semibold text-rose-500 hover:text-rose-700 active:scale-95 transition-transform"
          >
            Hủy đặt chỗ
          </button>
        )}
      </div>

      {/* Fullscreen QR Modal — gọn đúng khung màn hình điện thoại (max-w-[430px]) */}
      {fullscreen && (
        <div
          onClick={() => setFullscreen(false)}
          className="fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-xs flex items-center justify-center"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-[430px] h-[100dvh] bg-white shadow-2xl flex flex-col items-center justify-center px-6 py-8 text-center"
          >
            <button
              type="button"
              aria-label="Đóng"
              onClick={() => setFullscreen(false)}
              className="absolute top-5 right-5 w-10 h-10 bg-slate-100 hover:bg-slate-200 active:scale-95 transition rounded-full grid place-items-center text-slate-700"
            >
              <X size={20} />
            </button>
            <p className="font-extrabold text-lg mb-1 text-slate-900">Đưa mã vào ô quét</p>
            <p className="text-sm text-slate-500 mb-6">
              {lot.name} • Ô {booking.spotId}
            </p>
            <div className="border-4 border-blue-600 rounded-3xl p-4 bg-white shadow-sm">
              <QRCodeSVG
                value={qrPayload}
                size={250}
                marginSize={1}
              />
            </div>
            <p className="mt-6 text-lg font-mono font-black tracking-wider text-slate-900">{booking.id}</p>
            <p className="text-xs text-slate-500 mt-1.5">QR mô phỏng • {vehicle?.plate}</p>
          </div>
        </div>
      )}

      {showRules && (
        <Popup title="Quy định giữ chỗ và tiền cọc" close={() => setShowRules(false)}>
          <ul className="space-y-2.5 list-disc pl-5 marker:text-blue-600">
            <li>Thanh toán cọc <strong>50.000đ</strong> trong thời gian giữ chỗ 10 phút để xác nhận vé.</li>
            <li>Có thể quét mã vào bãi từ <strong>20 phút trước giờ vào đã đặt</strong> nếu ô đã trống. Hạn check-in là <strong>20 phút sau giờ vào</strong>, theo thời hạn hiển thị trên vé.</li>
            <li>Quá hạn mà chưa check-in, lượt đặt bị hủy và mất cọc.</li>
            <li>Phí đỗ tính theo toàn bộ thời gian đã đặt, kể cả khi ra sớm. Nếu ra trễ hơn giờ hẹn, hệ thống tính phạt <strong>5.000đ cho mỗi 5 phút quá giờ</strong>.</li>
            <li>Tiền cọc được trừ vào tổng phí đỗ & phí phạt. Nếu phát sinh thêm tiền, hệ thống sẽ hiện <strong>mã QR thanh toán</strong> (hoặc trừ Ví EZ-Space) trước khi mở barie ra bãi.</li>
          </ul>
        </Popup>
      )}

      {showHelp && (
        <Popup title="Trợ giúp nhanh" close={() => setShowHelp(false)}>
          <p>
            Bạn có thể lưu mã QR, chia sẻ thông tin đặt chỗ hoặc bấm nút Dẫn đường để mở ứng dụng Google Maps trực tiếp chỉ
            đường tới bãi xe. Nếu vé đã hết hạn, hãy quay lại để chọn ô khác.
          </p>
        </Popup>
      )}

      {showCancel && (
        <Popup title="Xác nhận hủy vé" close={() => setShowCancel(false)}>
          <div className="space-y-3 text-sm text-slate-700">
            <p className="leading-relaxed">
              Bạn đang yêu cầu hủy đơn đặt chỗ tại <strong>{lot.name}</strong> (Ô <strong>{booking.spotId}</strong>).
            </p>
            <p className="text-xs text-slate-500">
              * Ô đỗ sẽ được giải phóng ngay lập tức trên hệ thống cho tài xế khác.
            </p>
          </div>
          <div className="flex gap-2.5 mt-4">
            <button
              className="flex-1 rounded-xl bg-slate-100 text-slate-700 py-3 font-semibold text-xs active:scale-95 transition-transform"
              onClick={() => setShowCancel(false)}
            >
              Giữ lại vé
            </button>
            <button
              className="flex-1 rounded-xl bg-rose-600 text-white py-3 font-bold text-xs shadow-md shadow-rose-200 active:scale-95 transition-transform"
              onClick={() => {
                setShowCancel(false);
                setShowCancelConfirm(true);
              }}
            >
              Xác nhận hủy
            </button>
          </div>
        </Popup>
      )}

      {showCancelConfirm && (
        <Popup
          title="Thông báo hoàn cọc"
          close={() => {
            if (!canceling) setShowCancelConfirm(false);
          }}
        >
          <div className="space-y-3 text-sm text-slate-700">
            <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-xl space-y-1.5">
              <div className="flex justify-between items-center text-xs font-semibold text-emerald-800">
                <span>Tiền cọc được hoàn lại:</span>
                <span className="text-base font-extrabold text-emerald-600">{money(depositAmount)}</span>
              </div>
              <p className="text-xs text-emerald-800 leading-relaxed">
                Nếu hủy vé lúc này, bạn vẫn sẽ nhận lại được <strong>{money(depositAmount)}</strong> tiền cọc hoàn về{" "}
                <strong>Ví EZ-Space</strong> để sử dụng cho lần đặt chỗ tiếp theo.
              </p>
            </div>
          </div>
          <div className="flex gap-2.5 mt-4">
            <button
              disabled={canceling}
              className="flex-1 rounded-xl bg-slate-100 text-slate-700 py-3 font-semibold text-xs active:scale-95 transition-transform disabled:opacity-50"
              onClick={() => setShowCancelConfirm(false)}
            >
              Quay lại
            </button>
            <button
              disabled={canceling}
              className="flex-1 rounded-xl bg-rose-600 text-white py-3 font-bold text-xs shadow-md shadow-rose-200 active:scale-95 transition-transform disabled:opacity-50"
              onClick={handleCancelBooking}
            >
              {canceling ? "Đang hủy..." : "Đồng ý hủy"}
            </button>
          </div>
        </Popup>
      )}
    </div>
  );
}

function Popup({ title, close, children }: { title: string; close: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 bg-slate-950/50 grid place-items-center p-4">
      <div className="bg-white w-full max-w-sm max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-3xl p-5 shadow-2xl">
        <div className="flex items-center justify-between gap-2 mb-4">
          <h3 className="font-extrabold text-base">{title}</h3>
          <button aria-label="Đóng" onClick={close}>
            <X size={20} />
          </button>
        </div>
        <div className="text-sm text-slate-600 leading-6">{children}</div>
      </div>
    </div>
  );
}
