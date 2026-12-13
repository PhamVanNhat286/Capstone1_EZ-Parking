"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft, Building2, CalendarClock, CarFront, ChevronRight, Clock3, Info, Landmark, MapPin, ShieldCheck, Tag, Wallet, X } from "lucide-react";
import { applyReservationVoucherApi, DEFAULT_PLATFORM_CONFIG, getLotByIdApi, getPlatformConfigApi, getReservationsApi, getWalletApi, releaseSpotApi, type PlatformConfig } from "@/lib/api";
import { lots } from "@/lib/mock/lots";
import { useStore } from "@/store";
import { calculateDetailedFee } from "@/lib/pricing";
import { formatBookingTime, parseBookingTime } from "@/lib/booking-time";
import { calculateVoucherDiscount, checkVoucherEligibility, findVoucherByCode } from "@/lib/vouchers";

const money = (n: number) => Math.max(0, Math.round(n)).toLocaleString("vi-VN") + "đ";
const clock = (seconds: number) => `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
const formatBookingHour = (value?: string | null): string => {
  const d = parseBookingTime(value);
  if (!d) return "--:--";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
const formatBookingDate = (value?: string | null): string => {
  const d = parseBookingTime(value);
  if (!d) return "--/--/----";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
};
type Method = "wallet" | "vnpay" | "bank";

export default function CheckoutPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const booking = useStore((s) => s.activeBooking);
  const vehicles = useStore((s) => s.vehicles);
  const history = useStore((s) => s.history);
  const user = useStore((s) => s.user);
  const walletBalance = useStore((s) => s.walletBalance ?? 0);
  const setWalletBalance = useStore((s) => s.setWalletBalance);
  const appliedVoucherCode = useStore((s) => s.appliedVoucherCode);
  const clearVoucher = useStore((s) => s.clearVoucher);
  const releaseSpot = useStore((s) => s.releaseSpot);
  const addToast = useStore((s) => s.addToast);
  const [ready, setReady] = useState(false);
  const [now, setNow] = useState(Date.now());
  const [method, setMethod] = useState<Method>("wallet");
  const [agree, setAgree] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [platformConfig, setPlatformConfig] = useState<PlatformConfig>(DEFAULT_PLATFORM_CONFIG);
  const [dbHasPastPaidBooking, setDbHasPastPaidBooking] = useState<boolean | null>(null);
  const methodStorageKey = `ez_checkout_method_${booking?.id || id}`;

  useEffect(() => {
    try {
      const saved = window.sessionStorage.getItem(methodStorageKey);
      if (saved === "wallet" || saved === "vnpay" || saved === "bank") {
        setMethod(saved);
      }
    } catch {
      // ignore storage error
    }
  }, [methodStorageKey]);

  const handleSelectMethod = (next: Method) => {
    setMethod(next);
    try {
      window.sessionStorage.setItem(methodStorageKey, next);
    } catch {
      // ignore storage error
    }
  };

  useEffect(() => { void getPlatformConfigApi().then(setPlatformConfig); }, []);
  useEffect(() => {
    if (!user?.token) return;
    let cancelled = false;
    void getWalletApi(user.token).then((res) => {
      if (!cancelled && res?.success && res.data?.balance !== undefined) {
        setWalletBalance(Number(res.data.balance));
      }
    });
    void getReservationsApi(user.token, "all", 20).then((res) => {
      if (!cancelled && res?.success && Array.isArray(res.data)) {
        const hasPast = res.data.some((r: { status?: string }) =>
          ["paid", "entered", "completed"].includes(String(r.status || ""))
        );
        setDbHasPastPaidBooking(hasPast);
      }
    });
    return () => { cancelled = true; };
  }, [user?.token, setWalletBalance]);
  const depositAmount = booking?.depositAmount ?? platformConfig.deposit_amount;
  const fallback = lots.find((l) => l.id === booking?.lotId) || lots[0];
  const [lotName, setLotName] = useState(fallback.name);
  const [address, setAddress] = useState(fallback.address);
  const [rate, setRate] = useState(fallback.price);
  const hours = booking?.estimatedHours || 2;
  const vehicle = vehicles.find((v) => v.id === booking?.vehicleId);
  const valid = booking?.status === "holding" && booking.spotId === decodeURIComponent(id);
  const remaining = valid ? Math.max(0, Math.ceil((booking.holdExpiresAt - now) / 1000)) : 0;
  const paid = booking?.status === "paid";

  const bookingStart = parseBookingTime(booking?.startTime);
  const feeDetails = calculateDetailedFee(booking?.lotId || "1", bookingStart ? `${String(bookingStart.getHours()).padStart(2, "0")}:${String(bookingStart.getMinutes()).padStart(2, "0")}` : "", hours, rate, bookingStart || new Date());
  const hasPastPaidBooking = dbHasPastPaidBooking ?? history.some((h) => ["paid", "entered", "completed"].includes(h.status));
  const voucherCtx = {
    lotId: booking?.lotId,
    lotName,
    vehicleType: vehicle?.type,
    hours,
    startTime: booking?.startTime,
    paymentMethod: method,
    isFirstBooking: !hasPastPaidBooking,
  };
  const rawVoucher = findVoucherByCode(appliedVoucherCode);
  const appliedVoucher = rawVoucher && checkVoucherEligibility(rawVoucher, voucherCtx).eligible ? rawVoucher : null;
  const discountAmount = calculateVoucherDiscount(appliedVoucher, feeDetails.totalFee, feeDetails.averageRate, voucherCtx);
  const finalEstimatedFee = Math.max(0, feeDetails.totalFee - discountAmount);

  useEffect(() => {
    if (rawVoucher && !checkVoucherEligibility(rawVoucher, voucherCtx).eligible) {
      clearVoucher();
      if (booking?.backendId && user?.token) {
        void applyReservationVoucherApi(booking.backendId, null, method, user.token);
      }
    }
  }, [rawVoucher, method, booking?.lotId, booking?.backendId, vehicle?.type, hours, booking?.startTime, lotName, hasPastPaidBooking, clearVoucher, user?.token]);

  useEffect(() => {
    if (!valid || !booking?.backendId || !user?.token || !appliedVoucher) return;
    let cancelled = false;
    void applyReservationVoucherApi(booking.backendId, appliedVoucher.code, method, user.token).then((res) => {
      if (!cancelled && res && !res.success) {
        clearVoucher();
        if (res.message) addToast(res.message, "error");
      }
    });
    return () => { cancelled = true; };
  }, [valid, booking?.backendId, user?.token, appliedVoucher?.code, method, clearVoucher, addToast]);

  useEffect(() => { setReady(true); const timer = window.setInterval(() => setNow(Date.now()), 1000); return () => window.clearInterval(timer); }, []);
  useEffect(() => {
    if (!booking?.lotId) return;
    const fallbackLot = lots.find((l) => l.id === booking.lotId) || lots[0];
    setLotName(fallbackLot.name); setAddress(fallbackLot.address); setRate(fallbackLot.price);
    let cancelled = false;
    void getLotByIdApi(booking.lotId).then((lot) => {
      if (!lot || cancelled) return;
      setLotName(lot.name || fallbackLot.name);
      setAddress(lot.address || fallbackLot.address);
      const price = Number(lot.pricing_rules?.[0]?.hourly_rate || lot.price || 0);
      if (price > 0) setRate(price);
    });
    return () => { cancelled = true; };
  }, [booking?.lotId]);

  const returnToLot = () => {
    if (booking?.backendId) {
      void releaseSpotApi(booking.backendId, user?.token);
    }
    releaseSpot();
    router.replace(`/lots/${booking?.lotId || "hai-chau-a"}`);
  };
  const proceed = () => {
    if (!booking || !valid || remaining <= 0) { addToast("Giữ chỗ đã hết hạn. Vui lòng chọn ô khác.", "error"); return; }
    if (!agree) { addToast("Vui lòng xác nhận chính sách giữ chỗ trước khi tiếp tục", "error"); return; }
    router.push(`/payment/${method}`);
  };

  if (!ready) return <div className="min-h-full flex items-center justify-center text-slate-500">Đang tải đặt chỗ...</div>;
  if (paid && booking) return <div className="min-h-full bg-slate-50 p-6 text-center"><p className="font-bold text-slate-900">Khoản cọc đã được xác nhận.</p><button onClick={() => router.replace(`/tickets/${booking.id}`)} className="mt-5 w-full rounded-xl bg-blue-600 py-3 font-bold text-white">Xem vé của bạn</button></div>;
  if (!valid || !booking) return <div className="min-h-full bg-slate-50 p-6 flex flex-col justify-center text-center"><h2 className="text-xl font-extrabold">Không có ô đang giữ</h2><p className="text-slate-500 text-sm mt-2">Vui lòng chọn ô đỗ trước khi thanh toán cọc.</p><button onClick={() => router.replace("/explore")} className="mt-5 bg-blue-600 text-white rounded-2xl py-3 font-bold">Tìm bãi đỗ</button></div>;

  return <div className="min-h-full flex flex-col bg-[#f1f5f9] text-slate-900">
    <header className="bg-white sticky top-0 z-20 border-b border-slate-100 px-4 py-3 grid grid-cols-[36px_1fr_36px] items-center shadow-sm">
      <button aria-label="Quay lại" onClick={() => setConfirmLeave(true)} className="w-9 h-9 bg-slate-100 rounded-full grid place-items-center"><ArrowLeft size={19}/></button>
      <div className="text-center">
        <h1 className="font-extrabold text-base">Thanh toán</h1>
        <p className="text-[11px] text-slate-500">Hoàn tất để giữ ô đỗ của bạn</p>
      </div>
      <div className="w-9 h-9" />
    </header>
    <div className="p-4 space-y-4 flex-1">
      <div className="bg-amber-50 border border-amber-200 rounded-2xl px-4 py-3 flex items-center gap-3">
        <div className="h-12 w-12 bg-white rounded-full grid place-items-center shrink-0 text-amber-600"><Clock3 size={23}/></div>
        <div className="flex-1 min-w-0"><p className="text-sm font-extrabold text-amber-950">Ô {booking.spotId} đang được giữ</p><p className="text-[11px] text-amber-700">Hết giờ ô sẽ tự động mở lại</p></div>
        <div className="text-right"><p className="text-xl font-black tabular-nums text-amber-700">{clock(remaining)}</p><button onClick={() => setConfirmLeave(true)} className="text-xs underline text-amber-900">Hủy</button></div>
      </div>
      <section className="bg-white rounded-3xl shadow-sm border border-slate-100 overflow-hidden">
        <div className="px-4 py-4 flex gap-3 items-start"><div className="w-11 h-11 shrink-0 bg-blue-50 text-blue-600 rounded-xl grid place-items-center"><Building2 size={22}/></div><div className="min-w-0 flex-1"><h2 className="text-base font-extrabold">{lotName}</h2><p className="text-xs text-slate-500 mt-1 flex items-start gap-1"><MapPin size={13} className="shrink-0 mt-0.5"/>{address}</p></div></div>
        <div className="mx-4 border-t border-dashed border-slate-200"/>
        <div className="px-4 py-3 flex items-center justify-between"><div><span className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Vị trí giữ chỗ</span><div className="mt-1 flex items-center gap-2"><b className="text-2xl text-blue-700">{booking.spotId}</b><span className="text-[11px] bg-green-100 text-green-800 rounded-full px-2 py-1 font-bold">Đang giữ</span></div></div><span className="text-sm font-bold text-slate-600">{vehicle?.type === "EV" ? "EV" : vehicle?.type === "SUV" ? "SUV" : "Sedan"}</span></div>
        <div className="mx-4 mb-4 bg-slate-50 border border-slate-100 rounded-2xl p-3 flex items-center gap-3"><CarFront size={20} className="text-blue-600"/><div className="flex-1 min-w-0"><p className="font-extrabold text-sm">{vehicle?.plate || "Chưa rõ biển số"}</p><p className="text-[11px] text-slate-500">{vehicle?.name || "Xe của bạn"}</p></div><span className="text-[10px] bg-blue-100 rounded-md text-blue-700 font-bold px-2 py-1">{vehicle?.type || "Xe"}</span></div>
      </section>
      <section className="bg-white p-4 rounded-3xl border border-slate-100 shadow-sm space-y-3">
        <div className="flex justify-between items-center">
          <h3 className="text-sm font-extrabold flex items-center gap-2"><CalendarClock size={17} className="text-blue-600"/> Thời gian dự kiến</h3>
          <button onClick={() => setConfirmLeave(true)} className="text-xs font-bold text-blue-600">Đổi thời gian / chọn lại ô</button>
        </div>
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 bg-slate-50 rounded-2xl p-3">
          <div>
            <span className="text-[10px] text-slate-500 font-semibold block">Giờ vào</span>
            <p className="font-black text-lg text-slate-900 leading-tight">{formatBookingHour(booking.startTime)}</p>
            <span className="text-[11px] text-slate-500 font-medium block mt-0.5">{formatBookingDate(booking.startTime)}</span>
          </div>
          <div className="text-blue-600 font-black text-base text-center">→</div>
          <div className="text-right">
            <span className="text-[10px] text-slate-500 font-semibold block">Giờ ra</span>
            <p className="font-black text-lg text-slate-900 leading-tight">{formatBookingHour(booking.endTime)}</p>
            <span className="text-[11px] text-slate-500 font-medium block mt-0.5">{formatBookingDate(booking.endTime)}</span>
          </div>
        </div>
      </section>
      <section className="space-y-2">
        <h3 className="text-sm font-extrabold px-1">Phương thức thanh toán</h3>
        {([
          {
            key: "wallet",
            name: "Ví EZ-Space",
            desc: `Số dư ví: ${walletBalance.toLocaleString("vi-VN")}đ • Thanh toán ngay`,
            symbol: "EZ",
            color: "text-blue-600",
          },
          {
            key: "vnpay",
            name: "VNPay",
            desc: "Chọn ngân hàng hoặc thẻ trên cổng VNPay",
            symbol: "VNP",
            color: "text-blue-700",
          },
          {
            key: "bank",
            name: "Chuyển khoản ngân hàng",
            desc: "Quét VietQR, xác nhận tự động qua SePay",
            symbol: "QR",
            color: "text-emerald-700",
          },
        ] as const).map((m) => (
          <button
            key={m.key}
            onClick={() => handleSelectMethod(m.key)}
            className={`w-full bg-white rounded-2xl p-3.5 flex items-center gap-3 border-2 text-left transition-all ${
              method === m.key ? "border-blue-600 shadow-sm" : "border-transparent"
            }`}
          >
            <div className={`w-12 h-11 bg-slate-50 rounded-xl grid place-items-center font-black ${m.color}`}>
              {m.key === "wallet" ? (
                <Wallet size={24} strokeWidth={2.2} />
              ) : m.key === "bank" ? (
                <Landmark size={24} strokeWidth={2.2} />
              ) : (
                m.symbol
              )}
            </div>
            <span className="flex-1 min-w-0">
              <strong className="block text-sm text-slate-900">{m.name}</strong>
              <span className="block text-[11px] text-slate-500 truncate">{m.desc}</span>
            </span>
            <div
              className={`w-5 h-5 rounded-full border-2 grid place-items-center ${
                method === m.key ? "border-blue-600" : "border-slate-300"
              }`}
            >
              {method === m.key && <span className="w-2.5 h-2.5 rounded-full bg-blue-600" />}
            </div>
          </button>
        ))}
      </section>
      <section className="bg-white rounded-3xl border border-slate-100 shadow-sm p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="font-extrabold text-sm flex items-center gap-1.5">
            <Tag size={15} className="text-blue-600" /> Mã ưu đãi
          </h3>
          <button
            type="button"
            onClick={() => router.push(`/booking/vouchers?method=${method}`)}
            className="text-xs font-bold text-blue-600 hover:underline"
          >
            {appliedVoucher ? "Đổi mã" : "Xem tất cả"}
          </button>
        </div>
        {appliedVoucher ? (
          <div className="flex items-center justify-between gap-2 rounded-2xl bg-emerald-50 border border-emerald-200 px-3 py-2.5">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="font-mono text-xs font-extrabold text-emerald-800">{appliedVoucher.code}</span>
                <span className="text-[10px] font-bold bg-emerald-600 text-white px-1.5 py-0.5 rounded-md">
                  {appliedVoucher.discount}
                </span>
              </div>
              <p className="text-[11px] text-emerald-700 truncate mt-0.5">{appliedVoucher.title}</p>
            </div>
            <button
              type="button"
              onClick={() => {
                clearVoucher();
                if (booking?.backendId && user?.token) {
                  void applyReservationVoucherApi(booking.backendId, null, method, user.token);
                }
              }}
              aria-label="Bỏ mã ưu đãi"
              className="w-7 h-7 rounded-full bg-white text-slate-500 hover:text-rose-600 grid place-items-center shrink-0 border border-emerald-200"
            >
              <X size={14} />
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => router.push(`/booking/vouchers?method=${method}`)}
            className="w-full flex items-center justify-between gap-2 rounded-2xl border border-dashed border-slate-200 bg-slate-50 hover:bg-blue-50/50 hover:border-blue-300 px-3.5 py-3 text-left transition"
          >
            <span className="text-xs font-semibold text-slate-600">
              Nhấn để xem và chọn mã ưu đãi
            </span>
            <ChevronRight size={16} className="text-slate-400 shrink-0" />
          </button>
        )}
      </section>
      <section className="bg-white rounded-3xl border border-slate-100 shadow-sm p-4 space-y-3">
        <h3 className="font-extrabold text-sm">Chi tiết giá tạm tính</h3>
        <div className="text-xs text-slate-600 flex justify-between items-center">
          <span>{feeDetails.isCrossTier ? "Đơn giá bình quân" : `Đơn giá (${feeDetails.summaryLabel})`}</span>
          <span className="font-bold text-slate-800">
            {money(feeDetails.averageRate)}/giờ
          </span>
        </div>
        <div className="text-xs text-slate-600 flex justify-between">
          <span>Thời lượng dự kiến</span>
          <strong>{hours} giờ</strong>
        </div>
        {appliedVoucher && (
          <div className="text-xs text-emerald-700 flex justify-between items-center font-semibold">
            <span>Ưu đãi ({appliedVoucher.code})</span>
            <strong>{discountAmount > 0 ? `-${money(discountAmount)}` : appliedVoucher.discount}</strong>
          </div>
        )}
        <div className="border-t border-dashed border-slate-200 pt-3 flex justify-between items-center text-sm">
          <span>{appliedVoucher && discountAmount > 0 ? "Tổng phí sau ưu đãi" : feeDetails.isCrossTier ? `Tổng phí dự kiến (${hours} giờ · lũy tiến)` : `Tổng phí dự kiến (${hours} giờ x ${money(feeDetails.averageRate)})`}</span>
          <strong className="text-base font-black text-blue-700">{money(finalEstimatedFee)}</strong>
        </div>
        <div className="bg-blue-50 border border-blue-100 rounded-xl p-3 flex justify-between items-center">
          <div>
            <p className="font-extrabold text-xs text-blue-900">Tiền cọc thanh toán ngay</p>
            <p className="text-[10px] text-blue-700">Được khấu trừ 100% khi trả xe</p>
          </div>
          <strong className="text-xl text-blue-700">{money(depositAmount)}</strong>
        </div>
        <p className="text-[11px] text-slate-500 flex items-start gap-1">
          <Info size={14} className="shrink-0 mt-0.5"/>
          <span>
            {finalEstimatedFee <= depositAmount
              ? `Phí còn lại cần trả: 0đ (Tiền cọc ${money(depositAmount)} đã đủ cho ${hours} giờ đỗ, bãi xe sẽ hoàn lại ${money(depositAmount - finalEstimatedFee)} khi bạn trả xe).`
              : `Phí thanh toán thêm khi xuất bãi: ${money(finalEstimatedFee - depositAmount)} (đã trừ cọc ${money(depositAmount)}).`}
          </span>
        </p>
      </section>
      <label className="flex gap-2.5 text-xs leading-5 text-slate-600 px-1 cursor-pointer"><input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} className="accent-blue-600 mt-1 w-4 h-4 shrink-0"/><span>Tôi đồng ý với chính sách đặt cọc của EZ-Parking và hiểu rằng có thể mất cọc khi đến quá hạn.</span></label>
      <div className="bg-blue-50 border border-blue-100 text-blue-800 rounded-xl p-3 flex items-start gap-2"><ShieldCheck size={17} className="shrink-0"/><p className="text-[11px]">Chỉ thanh toán khi thông tin đơn đặt chỗ và số tiền cọc đã chính xác.</p></div>
    </div>
    <div className="sticky bottom-0 z-10 bg-white border-t border-slate-200 p-4 shadow-lg"><button disabled={!agree || remaining <= 0} onClick={proceed} className="w-full bg-blue-600 disabled:bg-slate-300 text-white rounded-2xl py-3.5 font-extrabold flex items-center justify-center gap-2 shadow-sm">Xác nhận</button></div>

    {confirmLeave && <div className="fixed inset-0 z-50 bg-slate-900/55 grid place-items-center p-5"><div className="w-full max-w-sm bg-white rounded-3xl p-5 space-y-4"><h3 className="font-extrabold text-lg">Rời khỏi thanh toán?</h3><p className="text-sm text-slate-500">Ô {booking.spotId} sẽ được nhả nếu bạn rời đi. Bạn cần chọn lại chỗ đỗ.</p><div className="flex gap-3"><button onClick={() => setConfirmLeave(false)} className="flex-1 rounded-xl bg-slate-100 py-3 font-bold">Ở lại</button><button onClick={returnToLot} className="flex-1 rounded-xl bg-rose-600 text-white py-3 font-bold">Rời đi</button></div></div></div>}
  </div>;
}
