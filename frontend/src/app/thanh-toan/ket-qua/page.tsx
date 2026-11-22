'use client';

import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  LoaderCircle,
  ShieldCheck,
  Ticket,
  Wallet,
  XCircle,
} from 'lucide-react';
import { API_BASE_URL } from '@/lib/config';
import { useStore } from '@/store';
import { lots } from '@/lib/mock/lots';

type Payment = {
  booking_id: string;
  amount_vnd: number;
  status: 'pending' | 'success' | 'failed' | 'expired' | 'late';
  transaction_no?: string | null;
  bank_code?: string | null;
  sepay_transaction_id?: string | null;
};

export default function PaymentResultPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#f1f5f9] flex items-center justify-center text-slate-500 font-medium">
          Đang tải kết quả thanh toán...
        </div>
      }
    >
      <PaymentResult />
    </Suspense>
  );
}

function PaymentResult() {
  const router = useRouter();
  const params = useSearchParams();
  const rawMethod = params.get('method') || 'vnpay';
  const method = rawMethod === 'wallet' ? 'wallet' : rawMethod === 'bank' ? 'bank' : 'vnpay';
  const attempt = params.get('attempt');
  const bookingIdParam = params.get('bookingId');
  const amountParam = params.get('amount');
  const txRefParam = params.get('txRef');

  const booking = useStore((state) => state.activeBooking);
  const vehicles = useStore((state) => state.vehicles);
  const payDeposit = useStore((state) => state.payDeposit);
  const addToast = useStore((state) => state.addToast);

  const [payment, setPayment] = useState<Payment | null>(null);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState('');

  const targetBookingId = bookingIdParam || booking?.id || payment?.booking_id || '';
  const vehicle = vehicles.find((v) => v.id === booking?.vehicleId);
  const lot = lots.find((l) => l.id === booking?.lotId);

  // Xử lý thanh toán qua Ví EZ-Space (xác nhận thành công ngay)
  useEffect(() => {
    if (method === 'wallet') {
      const depositAmount = Number(amountParam) || 50000;
      const txCode = txRefParam || `EZW-${Date.now().toString(36).toUpperCase()}`;
      setPayment({
        booking_id: targetBookingId || '—',
        amount_vnd: depositAmount,
        status: 'success',
        transaction_no: txCode,
        bank_code: 'Ví EZ-Space',
      });
      if (booking && booking.status === 'holding') {
        payDeposit('wallet');
      }
    }
  }, [method, targetBookingId, amountParam, txRefParam, booking, payDeposit]);

  // Xử lý VNPay & Chuyển khoản qua polling attemptId
  useEffect(() => {
    if (method === 'wallet') return;

    if (!attempt || !/^[0-9a-f]{24}$/.test(attempt)) {
      setError('Mã giao dịch không hợp lệ.');
      return;
    }

    let stopped = false;
    const poll = async () => {
      try {
        const response = await fetch(`${API_BASE_URL}/payment/${method}-status/${attempt}`, { cache: 'no-store' });
        if (!response.ok) throw new Error('Không đọc được kết quả thanh toán.');
        const data = await response.json();
        if (stopped) return;
        setPayment(data.payment);
        setError('');
      } catch (cause) {
        if (!stopped) setError(cause instanceof Error ? cause.message : 'Không đọc được kết quả thanh toán.');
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
  }, [attempt, method]);

  useEffect(() => {
    if (method !== 'wallet' && payment?.status === 'success' && booking?.id === payment.booking_id && booking.status === 'holding') {
      payDeposit(method);
    }
  }, [payment?.status, payment?.booking_id, booking?.id, booking?.status, method, payDeposit]);

  const success = payment?.status === 'success';
  const failed = payment?.status === 'failed' || payment?.status === 'expired' || payment?.status === 'late';

  const copyText = async (text: string, field: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(field);
      addToast('Đã sao chép vào bộ nhớ tạm', 'success');
      setTimeout(() => setCopied(''), 2000);
    } catch {
      addToast('Không thể sao chép', 'error');
    }
  };

  const getMethodTitle = () => {
    if (method === 'wallet') return 'Ví EZ-Space';
    if (method === 'bank') return 'Chuyển khoản ngân hàng';
    return 'VNPay';
  };

  const selectMethod = () => {
    const current = useStore.getState().activeBooking;
    router.replace(
      current && current.id === (payment?.booking_id || targetBookingId) && current.status === 'holding' && current.holdExpiresAt > Date.now()
        ? '/dat-cho/' + encodeURIComponent(current.spotId)
        : '/kham-pha'
    );
  };

  const transactionCode =
    payment?.transaction_no || payment?.sepay_transaction_id || txRefParam || (method === 'wallet' ? 'EZW-PAY' : '—');
  const depositDisplay = payment?.amount_vnd || 50000;

  return (
    <div className="min-h-full flex flex-col bg-[#f1f5f9] text-slate-900 pb-8">
      {/* Header an toàn trên mobile */}
      <header className="bg-white sticky top-0 z-20 border-b border-slate-100 px-4 py-3 grid grid-cols-[36px_1fr_36px] items-center shadow-sm">
        <button
          aria-label="Quay lại"
          onClick={() => router.replace('/kham-pha')}
          className="w-9 h-9 bg-slate-100 rounded-full grid place-items-center active:scale-95 transition-transform"
        >
          <ArrowLeft size={19} />
        </button>
        <div className="text-center">
          <h1 className="font-extrabold text-base text-slate-900">Kết quả thanh toán</h1>
          <p className="text-[11px] text-slate-500">{getMethodTitle()}</p>
        </div>
        <div className="w-9 h-9 rounded-full bg-emerald-50 text-emerald-600 grid place-items-center">
          <ShieldCheck size={18} />
        </div>
      </header>

      <main className="p-4 space-y-4 max-w-[480px] mx-auto w-full flex-1">
        {/* Banner trạng thái */}
        <section
          className={`rounded-3xl p-6 text-center shadow-sm border ${
            success
              ? 'bg-gradient-to-b from-emerald-100/70 via-emerald-50/50 to-white border-emerald-200/80'
              : failed
              ? 'bg-gradient-to-b from-rose-100/70 via-rose-50/50 to-white border-rose-200/80'
              : 'bg-gradient-to-b from-amber-100/70 via-amber-50/50 to-white border-amber-200/80'
          }`}
        >
          <div className="mx-auto w-20 h-20 rounded-full bg-white shadow-md grid place-items-center mb-3">
            {success ? (
              <CheckCircle2 className="text-emerald-500" size={50} strokeWidth={2} />
            ) : failed ? (
              <XCircle className="text-rose-500" size={50} strokeWidth={2} />
            ) : (
              <LoaderCircle className="text-amber-500 animate-spin" size={44} strokeWidth={2.2} />
            )}
          </div>

          <h2
            className={`text-xl font-black ${
              success ? 'text-emerald-700' : failed ? 'text-rose-700' : 'text-amber-700'
            }`}
          >
            {success
              ? 'Thanh toán cọc thành công!'
              : failed
              ? 'Thanh toán chưa thành công'
              : 'Đang xác nhận thanh toán...'}
          </h2>

          <p className="text-xs text-slate-600 mt-1.5 max-w-xs mx-auto leading-relaxed">
            {success
              ? method === 'wallet'
                ? 'Tiền cọc giữ chỗ đã được thanh toán từ Ví EZ-Space. Chỗ đỗ xe đã sẵn sàng cho bạn.'
                : 'Giao dịch cọc đã được hệ thống xác nhận. Chỗ đỗ xe đã sẵn sàng cho bạn.'
              : failed
              ? 'Giao dịch chưa hoàn tất hoặc đã hết hạn giữ chỗ. Bạn có thể thử lại phương thức khác.'
              : error || 'Vui lòng chờ hệ thống kiểm tra và cập nhật giao dịch.'}
          </p>

          {success && (
            <div className="mt-4 pt-3 border-t border-emerald-200/60">
              <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                Tiền cọc đã thanh toán
              </span>
              <p className="text-2xl font-black text-slate-900 mt-0.5">
                {Number(depositDisplay).toLocaleString('vi-VN')} đ
              </p>
              <span className="inline-block mt-1 px-2.5 py-0.5 rounded-full text-[11px] font-extrabold bg-emerald-100 text-emerald-800">
                Được khấu trừ 100% khi trả xe
              </span>
            </div>
          )}
        </section>

        {/* Thẻ chi tiết giao dịch */}
        <section className="bg-white rounded-3xl border border-slate-100 shadow-sm p-4 space-y-3 text-xs">
          <div className="flex items-center justify-between pb-2 border-b border-slate-100">
            <span className="font-extrabold text-sm text-slate-800">Thông tin giao dịch</span>
            <span
              className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                success
                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                  : failed
                  ? 'bg-rose-50 text-rose-700 border border-rose-200'
                  : 'bg-amber-50 text-amber-700 border border-amber-200'
              }`}
            >
              {success ? 'ĐÃ XÁC NHẬN' : failed ? 'THẤT BẠI' : 'ĐANG CHỜ'}
            </span>
          </div>

          <div className="flex items-center justify-between">
            <span className="text-slate-500">Mã đặt chỗ</span>
            <div className="flex items-center gap-1">
              <strong className="font-mono text-slate-800">{targetBookingId || '—'}</strong>
              {targetBookingId && (
                <button
                  type="button"
                  onClick={() => copyText(targetBookingId, 'bookingId')}
                  className="text-slate-400 hover:text-blue-600 p-0.5"
                  title="Sao chép mã đặt chỗ"
                >
                  {copied === 'bookingId' ? <Check size={14} className="text-emerald-600" /> : <Copy size={14} />}
                </button>
              )}
            </div>
          </div>

          {lot?.name && (
            <div className="flex items-center justify-between">
              <span className="text-slate-500">Bãi đỗ</span>
              <strong className="text-slate-800 text-right">{lot.name}</strong>
            </div>
          )}

          {booking?.spotId && (
            <div className="flex items-center justify-between">
              <span className="text-slate-500">Vị trí ô đỗ</span>
              <strong className="text-blue-700 font-extrabold">{booking.spotId}</strong>
            </div>
          )}

          {vehicle?.plate && (
            <div className="flex items-center justify-between">
              <span className="text-slate-500">Biển số xe</span>
              <strong className="text-slate-800">{vehicle.plate}</strong>
            </div>
          )}

          <div className="flex items-center justify-between">
            <span className="text-slate-500">Phương thức</span>
            <div className="flex items-center gap-1.5">
              {method === 'wallet' ? (
                <Wallet size={14} className="text-blue-600" />
              ) : (
                <CreditCard size={14} className="text-slate-600" />
              )}
              <strong className="text-slate-800">{getMethodTitle()}</strong>
            </div>
          </div>

          {transactionCode && (
            <div className="flex items-center justify-between">
              <span className="text-slate-500">Mã giao dịch</span>
              <div className="flex items-center gap-1">
                <strong className="font-mono text-slate-800 text-[11px]">{transactionCode}</strong>
                <button
                  type="button"
                  onClick={() => copyText(transactionCode, 'txCode')}
                  className="text-slate-400 hover:text-blue-600 p-0.5"
                  title="Sao chép mã giao dịch"
                >
                  {copied === 'txCode' ? <Check size={14} className="text-emerald-600" /> : <Copy size={14} />}
                </button>
              </div>
            </div>
          )}

          <div className="flex items-center justify-between">
            <span className="text-slate-500">Thời gian</span>
            <strong className="text-slate-800">
              {new Date().toLocaleString('vi-VN', {
                hour: '2-digit',
                minute: '2-digit',
                day: '2-digit',
                month: '2-digit',
                year: 'numeric',
              })}
            </strong>
          </div>
        </section>

        {/* Các nút điều hướng */}
        <div className="pt-2 space-y-2.5">
          {success ? (
            <>
              <button
                onClick={() => router.replace(`/ve/${encodeURIComponent(targetBookingId)}`)}
                className="w-full bg-emerald-600 hover:bg-emerald-700 text-white rounded-2xl py-4 font-extrabold flex items-center justify-center gap-2 shadow-lg shadow-emerald-600/25 active:scale-95 transition"
              >
                <Ticket size={20} />
                <span>Xem vé đặt chỗ & mã QR</span>
                <ArrowRight size={18} />
              </button>
              <button
                onClick={() => router.replace('/kham-pha')}
                className="w-full bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 rounded-2xl py-3.5 font-bold text-xs shadow-sm active:scale-95 transition"
              >
                Về trang chủ
              </button>
            </>
          ) : failed ? (
            <>
              <button
                onClick={selectMethod}
                className="w-full bg-blue-600 hover:bg-blue-700 text-white rounded-2xl py-4 font-extrabold shadow-md active:scale-95 transition"
              >
                Chọn lại phương thức thanh toán
              </button>
              <button
                onClick={() => router.replace('/kham-pha')}
                className="w-full bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 rounded-2xl py-3.5 font-bold text-xs"
              >
                Về trang chủ
              </button>
            </>
          ) : (
            <div className="flex justify-center p-3">
              <LoaderCircle className="animate-spin text-blue-600" size={24} />
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
