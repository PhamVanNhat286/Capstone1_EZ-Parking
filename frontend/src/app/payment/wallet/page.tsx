'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowLeft, CheckCircle2, Clock3, Info, LoaderCircle, ShieldCheck, Wallet, PlusCircle } from 'lucide-react';
import { useStore } from '@/store';
import { lots } from '@/lib/mock/lots';
import { DEFAULT_PLATFORM_CONFIG, getLotByIdApi, getPlatformConfigApi, getWalletApi, payDepositApi, type PlatformConfig } from '@/lib/api';
import { formatBookingRange } from '@/lib/booking-time';
import { calculateDetailedFee } from '@/lib/pricing';
import { calculateVoucherDiscount, checkVoucherEligibility, findVoucherByCode } from '@/lib/vouchers';

const money = (n: number) => Math.max(0, Math.round(n)).toLocaleString('vi-VN') + 'đ';

export default function WalletPaymentPage() {
  const router = useRouter();
  const booking = useStore((state) => state.activeBooking);
  const vehicles = useStore((state) => state.vehicles);
  const history = useStore((state) => state.history);
  const user = useStore((state) => state.user);
  const walletBalance = useStore((state) => state.walletBalance ?? 0);
  const appliedVoucherCode = useStore((state) => state.appliedVoucherCode);
  const setWalletBalance = useStore((state) => state.setWalletBalance);
  const payDeposit = useStore((state) => state.payDeposit);
  const addToast = useStore((state) => state.addToast);

  const [loading, setLoading] = useState(false);
  const [balanceLoaded, setBalanceLoaded] = useState(false);
  const [error, setError] = useState('');
  const [now, setNow] = useState(Date.now());
  const [platformConfig, setPlatformConfig] = useState<PlatformConfig>(DEFAULT_PLATFORM_CONFIG);
  useEffect(() => { void getPlatformConfigApi().then(setPlatformConfig); }, []);
  const depositAmount = booking?.depositAmount ?? platformConfig.deposit_amount;

  const fallbackLot = lots.find((lot) => lot.id === booking?.lotId) || lots[0];
  const [hourlyRate, setHourlyRate] = useState(fallbackLot.price);
  const [lotName, setLotName] = useState(fallbackLot.name);

  const hours = booking?.estimatedHours || 2;
  const feeDetails = calculateDetailedFee(
    booking?.lotId || '1',
    booking?.startTime || '',
    hours,
    hourlyRate,
    booking?.createdAt ? new Date(booking.createdAt) : new Date()
  );
  const vehicle = vehicles.find((item) => item.id === booking?.vehicleId);
  const hasPastPaidBooking = history.some((h) => ['paid', 'entered', 'completed'].includes(h.status));
  const voucherCtx = {
    lotId: booking?.lotId,
    lotName,
    vehicleType: vehicle?.type,
    hours,
    startTime: booking?.startTime,
    paymentMethod: 'wallet' as const,
    isFirstBooking: !hasPastPaidBooking,
  };
  const rawVoucher = findVoucherByCode(appliedVoucherCode);
  const appliedVoucher = rawVoucher && checkVoucherEligibility(rawVoucher, voucherCtx).eligible ? rawVoucher : null;
  const discountAmount = calculateVoucherDiscount(appliedVoucher, feeDetails.totalFee, feeDetails.averageRate, voucherCtx);
  const finalEstimatedFee = Math.max(0, feeDetails.totalFee - discountAmount);
  const parkingTimeRange = formatBookingRange(booking?.startTime, booking?.endTime);

  const remaining = booking?.status === 'holding' ? Math.max(0, Math.ceil((booking.holdExpiresAt - now) / 1000)) : 0;
  const hasEnoughBalance = balanceLoaded && walletBalance >= depositAmount;

  useEffect(() => {
    if (!user?.token) {
      setBalanceLoaded(false);
      setError('Vui lòng đăng nhập để dùng ví.');
      return;
    }
    let cancelled = false;
    setBalanceLoaded(false);
    void getWalletApi(user.token).then((res) => {
      if (cancelled) return;
      if (res.success && res.data?.balance !== undefined) {
        setWalletBalance(Number(res.data.balance));
        setBalanceLoaded(true);
      } else {
        setError(res.message || 'Không tải được số dư ví. Vui lòng thử lại.');
      }
    });
    return () => { cancelled = true; };
  }, [user?.token, setWalletBalance]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!user?.token) return;
    void getWalletApi(user.token).then((result) => {
      if (result?.success) setWalletBalance(Number(result.data?.balance || 0));
    }).catch(() => setError('Không tải được số dư ví. Vui lòng thử lại.'));
  }, [user?.token, setWalletBalance]);

  useEffect(() => {
    if (!booking?.lotId) return;
    let cancelled = false;
    const base = lots.find((lot) => lot.id === booking.lotId) || lots[0];
    setHourlyRate(base.price);
    setLotName(base.name);
    void getLotByIdApi(booking.lotId).then((lot) => {
      if (cancelled || !lot) return;
      if (lot.name) setLotName(lot.name);
      const price = Number(lot.pricing_rules?.[0]?.hourly_rate || lot.price || 0);
      if (price > 0) setHourlyRate(price);
    });
    return () => {
      cancelled = true;
    };
  }, [booking?.lotId]);

  const clock = (s: number) =>
    `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;

  const handlePayWithWallet = async () => {
    if (!booking || booking.status !== 'holding' || remaining <= 0) {
      setError('Chỗ giữ đã hết hạn. Vui lòng quay lại đặt chỗ mới.');
      return;
    }

    if (!hasEnoughBalance || !user?.token) {
      setError(`Số dư ví (${money(walletBalance)}) không đủ thanh toán tiền cọc (${money(depositAmount)}).`);
      return;
    }

    setLoading(true);
    setError('');

    try {
      const resId = booking.backendId || String(booking.id).replace(/^[eE][zZ]-/, "");
      if (!resId || !user?.token) {
        setError('Vui lòng đăng nhập lại và chọn chỗ trước khi thanh toán.');
        return;
      }
      const payRes = await payDepositApi(resId, "wallet", user.token);
      if (!payRes?.success) {
        setError(payRes?.message || "Thanh toán cọc không thành công.");
        return;
      }
      const txRef = `EZW-${Date.now().toString(36).toUpperCase()}`;
      const latest = await getWalletApi(user.token);
      if (latest.success && latest.data?.balance !== undefined) setWalletBalance(Number(latest.data.balance));
      const arrivalMs = payRes.data?.arrival_expires_at ? new Date(payRes.data.arrival_expires_at).getTime() : undefined;
      payDeposit("wallet", arrivalMs);
      addToast("Thanh toán cọc bằng Ví EZ-Space thành công!", "success");
      router.replace(`/payment/result?method=wallet&bookingId=${encodeURIComponent(booking.id)}&amount=${depositAmount}&txRef=${encodeURIComponent(txRef)}`);
    } catch (err: any) {
      setError(err?.message || 'Không thể thanh toán bằng ví. Số dư chưa bị trừ.');
    } finally {
      setLoading(false);
    }
  };

  const handleQuickTopup = () => {
    router.push('/wallet');
  };

  if (!booking || booking.status !== 'holding') {
    return (
      <div className="min-h-screen bg-slate-50 p-6 flex flex-col justify-center text-center">
        <h2 className="text-xl font-extrabold text-slate-900">Không tìm thấy lượt giữ chỗ</h2>
        <p className="text-slate-500 text-sm mt-2">Vui lòng chọn lại ô đỗ trước khi thanh toán.</p>
        <button
          onClick={() => router.replace('/explore')}
          className="mt-5 bg-blue-600 text-white rounded-2xl py-3 font-bold"
        >
          Tìm bãi đỗ
        </button>
      </div>
    );
  }

  return (
    <div className="min-h-full flex flex-col bg-[#f1f5f9] text-slate-900">
      {/* Header */}
      <header className="bg-white sticky top-0 z-20 border-b border-slate-100 px-4 py-3 grid grid-cols-[36px_1fr_36px] items-center shadow-sm">
        <button
          aria-label="Quay lại"
          onClick={() => router.replace(`/booking/${encodeURIComponent(booking.spotId)}`)}
          className="w-9 h-9 bg-slate-100 rounded-full grid place-items-center active:scale-95 transition-transform"
        >
          <ArrowLeft size={19} />
        </button>
        <div className="text-center">
          <h1 className="font-extrabold text-base text-slate-900">Thanh toán</h1>
          <p className="text-[11px] text-slate-500">Ví EZ-Space</p>
        </div>
        <div className="w-9 h-9" />
      </header>

      <div className="p-4 space-y-4 flex-1">

        {/* Đồng hồ giữ chỗ */}
        <div className="bg-amber-50 border border-amber-200 rounded-2xl px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Clock3 size={18} className="text-amber-600" />
            <span className="text-xs font-bold text-amber-900">Thời gian giữ ô còn lại:</span>
          </div>
          <span className="text-base font-black tabular-nums text-amber-700">{clock(remaining)}</span>
        </div>

        {/* Card Số dư ví */}
        <section className="bg-gradient-to-br from-blue-600 to-indigo-700 rounded-3xl p-5 text-white shadow-lg shadow-blue-500/20 space-y-3">
          <div className="flex justify-between items-center">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-xl bg-white/20 backdrop-blur-md grid place-items-center">
                <Wallet size={18} className="text-white" />
              </div>
              <span className="text-sm font-bold text-blue-100">Ví EZ-Space</span>
            </div>
          </div>
          <div>
            <p className="text-xs text-blue-100">Số dư khả dụng</p>
            <p className="text-3xl font-black tracking-tight">{balanceLoaded ? money(walletBalance) : 'Đang tải...'}</p>
          </div>
          <div className="pt-2 border-t border-white/15 flex justify-between items-center text-xs text-blue-100">
            <span>Tiền cọc cần trừ: <b className="text-white font-black">{money(depositAmount)}</b></span>
            {!hasEnoughBalance && (
              <button
                type="button"
                onClick={handleQuickTopup}
                className="inline-flex items-center gap-1 bg-white text-blue-700 px-2.5 py-1 rounded-lg font-bold text-[11px] shadow-sm active:scale-95 transition"
              >
                <PlusCircle size={13} />
                Nạp tiền
              </button>
            )}
          </div>
        </section>

        {/* Card Chi tiết đặt chỗ */}
        <section className="bg-white rounded-3xl border border-slate-100 shadow-sm p-4 space-y-3 text-sm">
          <h3 className="font-extrabold text-sm text-slate-800">Thông tin đặt chỗ</h3>
          <div className="flex justify-between text-slate-600 text-xs">
            <span>Bãi đỗ</span>
            <strong className="text-slate-900 text-right">{lotName}</strong>
          </div>
          <div className="flex justify-between text-slate-600 text-xs">
            <span>Ô đỗ xe</span>
            <strong className="text-blue-700 font-extrabold">{booking.spotId}</strong>
          </div>
          <div className="flex justify-between text-slate-600 text-xs">
            <span>Biển số xe</span>
            <strong className="text-slate-900">{vehicle?.plate || 'Chưa rõ biển số'}</strong>
          </div>
          <div className="flex justify-between gap-3 text-slate-600 text-xs">
            <span className="shrink-0">Thời gian đỗ</span>
            <strong className="text-slate-900 text-right tabular-nums">{parkingTimeRange}</strong>
          </div>
          <div className="flex justify-between text-slate-600 text-xs">
            <span>Thời lượng dự kiến</span>
            <strong className="text-slate-900">{hours} giờ</strong>
          </div>
          {appliedVoucher && (
            <div className="flex justify-between text-emerald-700 text-xs font-semibold">
              <span>Ưu đãi ({appliedVoucher.code})</span>
              <strong>{discountAmount > 0 ? `-${money(discountAmount)}` : appliedVoucher.discount}</strong>
            </div>
          )}
          <div className="border-t border-dashed border-slate-200 pt-3 flex justify-between items-center">
            <span className="text-xs font-semibold text-slate-600">
              {appliedVoucher && discountAmount > 0
                ? 'Tổng phí sau ưu đãi'
                : `Tổng phí dự kiến (${hours}h x ${money(feeDetails.averageRate)})`}
            </span>
            <strong className="text-slate-900 font-extrabold">{money(finalEstimatedFee)}</strong>
          </div>
          <div className="bg-blue-50 border border-blue-100 rounded-xl p-3 flex justify-between items-center">
            <div>
              <p className="font-extrabold text-xs text-blue-900">Tiền cọc thanh toán từ ví</p>
              <p className="text-[10px] text-blue-700">Khấu trừ 100% khi xuất bãi</p>
            </div>
            <strong className="text-lg text-blue-700 font-black">{money(depositAmount)}</strong>
          </div>
        </section>

        {error && (
          <div className="bg-rose-50 border border-rose-200 text-rose-700 text-xs rounded-2xl p-3">
            {error}
          </div>
        )}

        {/* Nút hành động */}
        <div className="pt-2">
          {hasEnoughBalance ? (
            <button
              onClick={handlePayWithWallet}
              disabled={loading || remaining <= 0}
              className="w-full bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 text-white rounded-2xl py-4 font-extrabold flex items-center justify-center gap-2 shadow-lg shadow-blue-500/25 active:scale-95 transition"
            >
              {loading ? (
                <>
                  <LoaderCircle className="animate-spin" size={19} />
                  <span>Đang xử lý...</span>
                </>
              ) : (
                <span>Xác nhận</span>
              )}
            </button>
          ) : (
            <div className="space-y-2">
              <button
                type="button"
                onClick={handleQuickTopup}
                className="w-full bg-emerald-600 hover:bg-emerald-700 text-white rounded-2xl py-3.5 font-extrabold flex items-center justify-center gap-2 shadow-md shadow-emerald-600/20 active:scale-95 transition"
              >
                <PlusCircle size={18} />
                <span>Nạp tiền vào ví</span>
              </button>
              <button
                type="button"
                onClick={() => router.replace(`/booking/${encodeURIComponent(booking.spotId)}`)}
                className="w-full bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-2xl py-3 font-bold text-xs"
              >
                Đổi phương thức thanh toán khác
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
