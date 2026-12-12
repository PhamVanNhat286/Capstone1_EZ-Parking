'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Check, Clock3, Copy, ExternalLink, Landmark, LoaderCircle } from 'lucide-react';
import { API_BASE_URL } from '@/lib/config';
import { DEFAULT_PLATFORM_CONFIG, getLotByIdApi, getPlatformConfigApi, type PlatformConfig } from '@/lib/api';
import { lots } from '@/lib/mock/lots';
import { calculateDetailedFee } from '@/lib/pricing';
import { calculateVoucherDiscount, checkVoucherEligibility, findVoucherByCode } from '@/lib/vouchers';
import { useStore } from '@/store';
import { formatBookingRange } from '@/lib/booking-time';

const money = (n: number) => Math.max(0, Math.round(n)).toLocaleString('vi-VN') + 'đ';

type BankPayment = {
  booking_id: string;
  amount_vnd: number;
  transfer_code: string;
  transfer_content: string;
  account_number: string;
  account_name: string;
  bank_bin: string;
  bank_name: string | null;
  qr_url: string;
  expires_at: string;
  status: 'pending' | 'success' | 'late' | 'expired';
};

export default function BankPaymentPage() {
  const router = useRouter();
  const user = useStore((state) => state.user);
  const booking = useStore((state) => state.activeBooking);
  const vehicles = useStore((state) => state.vehicles);
  const history = useStore((state) => state.history);
  const appliedVoucherCode = useStore((state) => state.appliedVoucherCode);

  const [attemptId, setAttemptId] = useState('');
  const [payment, setPayment] = useState<BankPayment | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState('');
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
    hourlyRate || 15000,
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
    paymentMethod: 'bank' as const,
    isFirstBooking: !hasPastPaidBooking,
  };
  const rawVoucher = findVoucherByCode(appliedVoucherCode);
  const appliedVoucher = rawVoucher && checkVoucherEligibility(rawVoucher, voucherCtx).eligible ? rawVoucher : null;
  const discountAmount = calculateVoucherDiscount(appliedVoucher, feeDetails.totalFee, feeDetails.averageRate, voucherCtx);
  const finalEstimatedFee = Math.max(0, feeDetails.totalFee - discountAmount);
  const parkingTimeRange = formatBookingRange(booking?.startTime, booking?.endTime);

  const remaining = booking?.status === 'holding' ? Math.max(0, Math.ceil((booking.holdExpiresAt - now) / 1000)) : 0;

  const expiresAt = payment ? new Date(payment.expires_at).getTime() : 0;
  const qrRemaining = !Number.isFinite(expiresAt) ? 0 : Math.max(0, Math.ceil((expiresAt - now) / 1000));
  const expired = payment?.status === 'expired' || (payment?.status === 'pending' && qrRemaining === 0);
  const canTransfer = payment?.status === 'pending' && !expired;

  const clock = (s: number) =>
    `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!booking?.lotId) return;
    let cancelled = false;
    const base = lots.find((lot) => lot.id === booking.lotId) || lots[0];
    setHourlyRate(base.price);
    setLotName(base.name);
    void getLotByIdApi(booking.lotId).then((result) => {
      if (cancelled || !result) return;
      if (result.name) setLotName(result.name);
      const price = Number(result.pricing_rules?.[0]?.hourly_rate || result.price || 0);
      if (price > 0) setHourlyRate(price);
    });
    return () => {
      cancelled = true;
    };
  }, [booking?.lotId]);

  useEffect(() => {
    if (!booking?.id) return;
    const saved = window.sessionStorage.getItem('ez-bank-attempt-' + booking.id);
    if (saved && /^[0-9a-f]{24}$/.test(saved)) setAttemptId(saved);
  }, [booking?.id]);

  useEffect(() => {
    if (!attemptId || !booking?.id) return;
    let stopped = false;
    const poll = async () => {
      try {
        const res = await fetch(API_BASE_URL + '/payment/bank-status/' + attemptId, { cache: 'no-store' });
        if (!res.ok) throw new Error('Không đọc được trạng thái chuyển khoản.');
        const data = await res.json();
        if (data.payment?.booking_id !== booking.id) throw new Error('Mã giao dịch không khớp đặt chỗ.');
        if (stopped) return;
        setPayment(data.payment);
        setError('');
        if (data.payment.status === 'success') {
          router.replace('/payment/result?method=bank&attempt=' + attemptId);
        }
      } catch (err) {
        if (!stopped) setError(err instanceof Error ? err.message : 'Không đọc được trạng thái chuyển khoản.');
      }
    };
    void poll();
    const timer = window.setInterval(() => {
      void poll();
    }, 3000);
    return () => {
      stopped = true;
      window.clearInterval(timer);
    };
  }, [attemptId, booking?.id, router]);

  const createPayment = async () => {
    if (!booking || booking.status !== 'holding' || remaining <= 0) {
      setError('Chỗ giữ đã hết hạn. Vui lòng quay lại đặt chỗ mới.');
      return;
    }
    if (!user?.token) {
      setError('Vui lòng đăng nhập để tiếp tục thanh toán.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const res = await fetch(API_BASE_URL + '/payment/create-bank', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${user.token}`,
        },
        body: JSON.stringify({ bookingId: booking.id, holdExpiresAt: booking.holdExpiresAt }),
      });
      const data = await res.json();
      if (!res.ok || !data?.attemptId) throw new Error(data?.message || 'Không tạo được mã chuyển khoản.');
      window.sessionStorage.setItem('ez-bank-attempt-' + booking.id, data.attemptId);
      setAttemptId(data.attemptId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không kết nối được máy chủ thanh toán.');
    } finally {
      setLoading(false);
    }
  };

  const copy = async (value: string, field: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(field);
      window.setTimeout(() => setCopied(''), 2500);
    } catch {
      setError('Không sao chép được. Vui lòng chọn và sao chép thủ công.');
    }
  };

  if (!booking) {
    return (
      <div className="min-h-full bg-slate-50 p-6 flex flex-col justify-center text-center">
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
          onClick={() =>
            router.replace(
              booking.status === 'holding' && booking.holdExpiresAt > Date.now()
                ? `/booking/${encodeURIComponent(booking.spotId)}`
                : '/explore'
            )
          }
          className="w-9 h-9 bg-slate-100 rounded-full grid place-items-center active:scale-95 transition-transform"
        >
          <ArrowLeft size={19} />
        </button>
        <div className="text-center">
          <h1 className="font-extrabold text-base text-slate-900">Thanh toán</h1>
          <p className="text-[11px] text-slate-500">Chuyển khoản ngân hàng</p>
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

        {/* Card Chuyển khoản */}
        <section className="bg-gradient-to-br from-emerald-600 to-teal-700 rounded-3xl p-5 text-white shadow-lg shadow-emerald-500/20 space-y-3">
          <div className="flex justify-between items-center">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-xl bg-white/20 backdrop-blur-md grid place-items-center">
                <Landmark size={18} className="text-white" />
              </div>
              <span className="text-sm font-bold text-emerald-50">Chuyển khoản ngân hàng</span>
            </div>
          </div>
          <div>
            <p className="text-xs text-emerald-100">Số tiền cần chuyển</p>
            <p className="text-3xl font-black tracking-tight">{money(payment?.amount_vnd ?? depositAmount)}</p>
          </div>
          <div className="pt-2 border-t border-white/15 text-xs text-emerald-100">
            Hệ thống <b className="text-white font-black">tự xác nhận</b> khi tiền vào tài khoản
          </div>
        </section>

        {/* Thông tin chuyển khoản (sau khi xác nhận) */}
        {!payment && attemptId && (
          <section className="bg-white rounded-3xl border border-slate-100 shadow-sm p-5 flex items-center justify-center gap-2 text-xs text-slate-600">
            <LoaderCircle size={17} className="animate-spin text-emerald-600" />
            Đang tải thông tin chuyển khoản...
          </section>
        )}

        {payment && (
          <section className="bg-white rounded-3xl border border-slate-100 shadow-sm p-4 space-y-3">
            {canTransfer ? (
              <>
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-xs font-bold text-amber-700">
                    <span className="h-2 w-2 animate-pulse rounded-full bg-amber-500" />
                    Đang chờ chuyển khoản
                  </span>
                  <span className="text-xs font-bold tabular-nums text-slate-600">
                    QR còn {clock(qrRemaining)}
                  </span>
                </div>
                <div className="mx-auto w-fit rounded-2xl border border-slate-200 bg-white p-2.5">
                  <img src={payment.qr_url} alt="Mã VietQR thanh toán tiền cọc" className="h-[200px] w-[200px] object-contain" />
                </div>
                <a
                  href={payment.qr_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-center gap-1.5 text-xs font-bold text-emerald-700"
                >
                  Mở mã QR để lưu <ExternalLink size={13} />
                </a>
              </>
            ) : payment.status === 'success' ? (
              <div className="rounded-xl bg-emerald-50 px-3 py-2.5 text-center text-xs font-semibold text-emerald-800">
                Đã xác nhận tiền cọc. Đang mở vé của bạn...
              </div>
            ) : (
              <div className="rounded-xl bg-rose-50 px-3 py-2.5 text-center text-xs font-semibold text-rose-700">
                {payment.status === 'late'
                  ? 'Tiền đến sau hạn giữ chỗ. Vui lòng liên hệ hỗ trợ để đối soát.'
                  : 'Mã đã hết hạn. Vui lòng đặt chỗ lại trước khi chuyển tiền.'}
              </div>
            )}

            <div className="space-y-3 border-t border-dashed border-slate-200 pt-3">
              <div className="flex justify-between text-slate-600 text-xs">
                <span>Ngân hàng nhận</span>
                <strong className="text-slate-900 text-right">{payment.bank_name || 'Ngân hàng ' + payment.bank_bin}</strong>
              </div>
              <div className="flex justify-between gap-3 text-slate-600 text-xs">
                <span>Chủ tài khoản</span>
                <strong className="text-slate-900 text-right uppercase">{payment.account_name}</strong>
              </div>
              <div className="flex justify-between items-center gap-3 text-slate-600 text-xs">
                <span>Số tài khoản</span>
                <div className="flex items-center gap-2">
                  <strong className="text-slate-900 tabular-nums select-all">{payment.account_number}</strong>
                  {canTransfer && (
                    <button
                      onClick={() => void copy(payment.account_number, 'account')}
                      aria-label="Sao chép số tài khoản"
                      className="grid h-7 w-7 place-items-center rounded-lg bg-slate-100 text-emerald-700 active:scale-95 transition"
                    >
                      {copied === 'account' ? <Check size={14} /> : <Copy size={14} />}
                    </button>
                  )}
                </div>
              </div>
              <div className="flex justify-between items-center gap-3 text-slate-600 text-xs">
                <span>Nội dung CK</span>
                <div className="flex items-center gap-2 min-w-0">
                  <strong className="text-emerald-700 font-extrabold break-all select-all text-right">{payment.transfer_content}</strong>
                  {canTransfer && (
                    <button
                      onClick={() => void copy(payment.transfer_content, 'content')}
                      aria-label="Sao chép nội dung chuyển khoản"
                      className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-slate-100 text-emerald-700 active:scale-95 transition"
                    >
                      {copied === 'content' ? <Check size={14} /> : <Copy size={14} />}
                    </button>
                  )}
                </div>
              </div>
            </div>
          </section>
        )}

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
          <div className="bg-emerald-50 border border-emerald-100 rounded-xl p-3 flex justify-between items-center">
            <div>
              <p className="font-extrabold text-xs text-emerald-900">Tiền cọc chuyển khoản</p>
              <p className="text-[10px] text-emerald-700">Khấu trừ 100% khi xuất bãi</p>
            </div>
            <strong className="text-lg text-emerald-700 font-black">{money(depositAmount)}</strong>
          </div>
        </section>

        {error && (
          <div role="alert" className="bg-rose-50 border border-rose-200 text-rose-700 text-xs rounded-2xl p-3">
            {error}
          </div>
        )}

        {/* Nút hành động (trước khi tạo mã) */}
        {!payment && !attemptId && (
          <div className="pt-2">
            <button
              onClick={createPayment}
              disabled={loading || booking.status !== 'holding' || remaining <= 0}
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
          </div>
        )}
      </div>
    </div>
  );
}
