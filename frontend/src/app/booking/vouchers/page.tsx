"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { AlertCircle, ArrowLeft, Check, Tag } from "lucide-react";
import { clsx } from "clsx";
import { useStore } from "@/store";
import { applyReservationVoucherApi, getReservationsApi } from "@/lib/api";
import { lots } from "@/lib/mock/lots";
import {
  checkVoucherEligibility,
  findVoucherByCode,
  VOUCHERS,
  type Voucher,
  type VoucherContext,
} from "@/lib/vouchers";

function BookingVouchersInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const activeBooking = useStore((s) => s.activeBooking);
  const vehicles = useStore((s) => s.vehicles);
  const history = useStore((s) => s.history);
  const user = useStore((s) => s.user);
  const appliedVoucherCode = useStore((s) => s.appliedVoucherCode);
  const applyVoucher = useStore((s) => s.applyVoucher);
  const clearVoucher = useStore((s) => s.clearVoucher);
  const addToast = useStore((s) => s.addToast);

  const [promoInput, setPromoInput] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [dbHasPastPaidBooking, setDbHasPastPaidBooking] = useState<boolean | null>(null);

  useEffect(() => {
    if (!user?.token) return;
    let cancelled = false;
    void getReservationsApi(user.token, "all", 20).then((res) => {
      if (!cancelled && res?.success && Array.isArray(res.data)) {
        const hasPast = res.data.some((r: { status?: string }) =>
          ["paid", "entered", "completed"].includes(String(r.status || ""))
        );
        setDbHasPastPaidBooking(hasPast);
      }
    });
    return () => { cancelled = true; };
  }, [user?.token]);

  const paymentMethodParam = searchParams?.get("method");
  const paymentMethod: VoucherContext["paymentMethod"] =
    paymentMethodParam === "wallet" ||
    paymentMethodParam === "vnpay" ||
    paymentMethodParam === "bank"
      ? paymentMethodParam
      : "wallet";

  const voucherCtx: VoucherContext = useMemo(() => {
    const vehicle = vehicles.find((v) => v.id === activeBooking?.vehicleId);
    const lot = lots.find((l) => l.id === activeBooking?.lotId);
    const hasPastPaidBooking =
      dbHasPastPaidBooking ??
      history.some((h) => ["paid", "entered", "completed"].includes(h.status));
    return {
      lotId: activeBooking?.lotId,
      lotName: lot?.name,
      vehicleType: vehicle?.type,
      hours: activeBooking?.estimatedHours || 2,
      startTime: activeBooking?.startTime,
      paymentMethod,
      isFirstBooking: !hasPastPaidBooking,
    };
  }, [activeBooking, vehicles, history, dbHasPastPaidBooking, paymentMethod]);

  const evaluatedVouchers = useMemo(() => {
    return VOUCHERS.map((voucher) => ({
      voucher,
      ...checkVoucherEligibility(voucher, voucherCtx),
    })).sort((a, b) => Number(b.eligible) - Number(a.eligible));
  }, [voucherCtx]);

  const syncVoucherWithBackend = async (code: string | null): Promise<boolean> => {
    if (!activeBooking?.backendId || !user?.token) return true;
    setSubmitting(true);
    try {
      const res = await applyReservationVoucherApi(
        activeBooking.backendId,
        code,
        paymentMethod,
        user.token
      );
      if (!res?.success) {
        addToast(res?.message || "Không thể áp dụng mã ưu đãi này", "error");
        return false;
      }
      return true;
    } finally {
      setSubmitting(false);
    }
  };

  const handleSelect = async (voucher: Voucher, eligible: boolean, reason?: string) => {
    if (submitting) return;
    if (!eligible) {
      if (reason) addToast(reason, "error");
      return;
    }
    if (appliedVoucherCode === voucher.code) {
      const ok = await syncVoucherWithBackend(null);
      if (!ok) return;
      clearVoucher();
    } else {
      const ok = await syncVoucherWithBackend(voucher.code);
      if (!ok) return;
      applyVoucher(voucher.code);
    }
    router.back();
  };

  const handleApplyInput = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    const trimmed = promoInput.trim().toUpperCase();
    if (!trimmed) {
      addToast("Vui lòng nhập mã ưu đãi", "error");
      return;
    }
    const matched = findVoucherByCode(trimmed);
    if (!matched) {
      addToast(`Mã "${trimmed}" không hợp lệ hoặc đã hết hạn`, "error");
      return;
    }
    const check = checkVoucherEligibility(matched, voucherCtx);
    if (!check.eligible) {
      addToast(check.reason || "Đơn đặt chỗ chưa đủ điều kiện áp dụng mã này", "error");
      return;
    }
    const ok = await syncVoucherWithBackend(matched.code);
    if (!ok) return;
    applyVoucher(matched.code);
    router.back();
  };

  return (
    <div className="min-h-full flex flex-col bg-[#f1f5f9] text-slate-900">
      {/* Header trắng cố định */}
      <header className="bg-white sticky top-0 z-20 border-b border-slate-100 px-4 py-3 grid grid-cols-[36px_1fr_36px] items-center shadow-sm">
        <button
          type="button"
          aria-label="Quay lại"
          onClick={() => router.back()}
          className="w-9 h-9 bg-slate-100 rounded-full grid place-items-center active:scale-95 transition"
        >
          <ArrowLeft size={19} />
        </button>
        <div className="text-center">
          <h1 className="font-extrabold text-base text-slate-900">Chọn mã ưu đãi</h1>
          <p className="text-[11px] text-slate-500">Áp dụng cho lượt đặt chỗ hiện tại</p>
        </div>
        <div className="w-9 h-9" />
      </header>

      <div className="p-4 space-y-4 flex-1">
        {/* Ô nhập mã ưu đãi */}
        <form
          onSubmit={handleApplyInput}
          className="bg-white rounded-2xl p-3 border border-slate-200/80 shadow-xs flex gap-2"
        >
          <div className="relative flex-1">
            <Tag size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={promoInput}
              onChange={(e) => setPromoInput(e.target.value.toUpperCase())}
              placeholder="Nhập mã ưu đãi (VD: CUOITUAN20)"
              className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-semibold uppercase outline-none focus:border-blue-500 focus:bg-white"
            />
          </div>
          <button
            type="submit"
            className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shrink-0 active:scale-95 transition"
          >
            Áp dụng
          </button>
        </form>

        {/* Danh sách mã ưu đãi để chọn */}
        <div className="space-y-2.5">
          {evaluatedVouchers.map(({ voucher, eligible, reason }) => {
            const isSelected = eligible && appliedVoucherCode === voucher.code;
            return (
              <button
                key={voucher.id}
                type="button"
                disabled={!eligible}
                onClick={() => handleSelect(voucher, eligible, reason)}
                className={clsx(
                  "w-full text-left rounded-2xl p-4 border-2 transition-all flex items-start justify-between gap-3",
                  !eligible
                    ? "bg-slate-50/90 border-slate-200/70 opacity-65 cursor-not-allowed"
                    : isSelected
                      ? "bg-blue-50/40 border-blue-600 shadow-sm active:scale-[0.99]"
                      : "bg-white border-transparent shadow-xs hover:border-slate-200 active:scale-[0.99]"
                )}
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className={clsx("px-2 py-0.5 rounded text-[10px] font-bold border", voucher.badgeColor)}>
                      {voucher.badge}
                    </span>
                    <code className="px-2 py-0.5 rounded bg-slate-100 text-slate-800 font-mono font-bold text-[11px]">
                      {voucher.code}
                    </code>
                    <span className="text-[10px] text-slate-400">HSD: {voucher.expiry}</span>
                  </div>
                  <p className="text-sm font-extrabold text-slate-900 leading-snug">{voucher.title}</p>
                  <p className="text-[11px] text-slate-500 leading-relaxed">{voucher.description}</p>
                  <p className="text-[10px] text-slate-400 font-medium">Áp dụng: {voucher.applicableLots}</p>
                  {!eligible && reason && (
                    <div className="mt-1.5 inline-flex items-start gap-1.5 rounded-lg bg-rose-50 border border-rose-200 px-2 py-1 text-[10.5px] font-semibold text-rose-700">
                      <AlertCircle size={12} className="shrink-0 mt-0.5" />
                      <span>{reason}</span>
                    </div>
                  )}
                </div>

                <div className="flex flex-col items-end justify-between self-stretch shrink-0">
                  <span
                    className={clsx(
                      "text-base font-black",
                      eligible ? "text-blue-600" : "text-slate-400"
                    )}
                  >
                    {voucher.discount}
                  </span>
                  <div
                    className={clsx(
                      "w-6 h-6 rounded-full border-2 grid place-items-center mt-2",
                      !eligible
                        ? "border-slate-200 bg-slate-100"
                        : isSelected
                          ? "border-blue-600 bg-blue-600 text-white"
                          : "border-slate-300 bg-white"
                    )}
                  >
                    {isSelected && <Check size={14} strokeWidth={3} />}
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        {appliedVoucherCode && (
          <button
            type="button"
            disabled={submitting}
            onClick={async () => {
              const ok = await syncVoucherWithBackend(null);
              if (!ok) return;
              clearVoucher();
              router.back();
            }}
            className="w-full py-3 rounded-2xl bg-white border border-slate-200 text-rose-600 font-bold text-xs hover:bg-rose-50 transition"
          >
            Bỏ chọn mã ưu đãi hiện tại
          </button>
        )}
      </div>
    </div>
  );
}

export default function BookingVouchersPage() {
  return (
    <Suspense fallback={<div className="min-h-full bg-[#f1f5f9]" />}>
      <BookingVouchersInner />
    </Suspense>
  );
}
