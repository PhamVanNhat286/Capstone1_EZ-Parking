"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AlertTriangle, CheckCircle2, Clock3, Copy, QrCode, RefreshCw } from "lucide-react";
import {
  getBankPaymentStatusApi,
  kioskScanInApi,
  kioskScanOutApi,
  type CheckoutPaymentInfo,
  type CheckoutSummaryData,
} from "@/lib/api";
import { useStore } from "@/store";

type ScanResult = {
  success: boolean;
  payment_required?: boolean;
  message?: string;
  data?: Partial<CheckoutSummaryData>;
};

const money = (value?: number) => `${Math.max(0, Math.round(Number(value || 0))).toLocaleString("vi-VN")}đ`;
const formatClock = (seconds: number) =>
  `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;

export default function ParkingGatePage() {
  const user = useStore((state) => state.user);
  const [ticket, setTicket] = useState("");
  const [working, setWorking] = useState(false);
  const [result, setResult] = useState<ScanResult | null>(null);
  const [payment, setPayment] = useState<CheckoutPaymentInfo | null>(null);
  const [copied, setCopied] = useState("");
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const activeAttemptId = payment?.status === "pending" ? payment.attempt_id : "";

  useEffect(() => {
    if (!activeAttemptId) return;
    let stopped = false;

    const poll = async () => {
      const statusRes = await getBankPaymentStatusApi(activeAttemptId);
      if (stopped || !statusRes.success || !statusRes.payment) return;
      const mergedPayment = {
        ...statusRes.payment,
        attempt_id: statusRes.payment.attempt_id || activeAttemptId,
      };
      setPayment(mergedPayment);
      if (mergedPayment.status === "success") {
        setResult((prev) =>
          prev
            ? {
                ...prev,
                success: true,
                payment_required: false,
                message: "Đã nhận thanh toán QR thành công! Mở barie cho xe rời bãi.",
                data: { ...prev.data, status: "completed" },
              }
            : prev
        );
      }
    };

    void poll();
    const interval = window.setInterval(() => void poll(), 3000);
    return () => {
      stopped = true;
      window.clearInterval(interval);
    };
  }, [activeAttemptId]);

  if (user?.role !== "admin" && user?.role !== "manager") {
    return <p className="p-6 text-sm">Chỉ nhân viên bãi và quản trị viên được quét vé.</p>;
  }

  const scan = async (direction: "in" | "out", confirmCash = false) => {
    const code = ticket.trim().replace(/^EZ-([1-9]\d*)$/i, "$1");
    if (!code || working) return;
    setWorking(true);
    if (!confirmCash) {
      setResult(null);
      setPayment(null);
    }
    try {
      const response: ScanResult =
        direction === "in"
          ? await kioskScanInApi({ ticket_code: code }, user.token)
          : await kioskScanOutApi({ ticket_code: code, confirm_cash: confirmCash }, user.token);
      setResult(response);
      if (response.payment_required && response.data?.payment) {
        setPayment(response.data.payment);
      } else if (!response.payment_required) {
        setPayment(null);
      }
    } catch {
      setResult({ success: false, message: "Không kết nối được backend. Hãy kiểm tra máy chủ." });
    } finally {
      setWorking(false);
    }
  };

  const copyText = async (value: string, field: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(field);
      window.setTimeout(() => setCopied(""), 2000);
    } catch {
      /* ignore */
    }
  };

  const expiresAtMs = payment?.expires_at ? new Date(payment.expires_at).getTime() : 0;
  const qrRemainingSec = Number.isFinite(expiresAtMs) ? Math.max(0, Math.ceil((expiresAtMs - now) / 1000)) : 0;
  const qrExpired = Boolean(payment && (payment.status === "expired" || (payment.status === "pending" && qrRemainingSec === 0)));
  const needsPayment = Boolean(result?.success && result.payment_required);
  const data = result?.data;

  return (
    <div className="min-h-full bg-slate-50 p-4 space-y-4 pb-10">
      <header className="rounded-2xl bg-blue-700 p-5 text-white">
        <h1 className="text-xl font-extrabold">Cổng bãi xe</h1>
        <p className="mt-1 text-xs text-blue-100">
          Nhập mã EZ-123 hoặc nội dung QR trên vé để xác nhận xe vào và ra. Quá giờ phạt 5.000đ / mỗi 5 phút.
        </p>
      </header>

      {user?.role === "admin" && (
        <Link href="/admin" className="inline-block text-sm font-bold text-blue-700">
          Đối soát hoàn cọc →
        </Link>
      )}

      <section className="rounded-2xl border bg-white p-4 space-y-3">
        <label htmlFor="ticket-code" className="block text-sm font-bold">
          Mã vé hoặc nội dung QR
        </label>
        <input
          id="ticket-code"
          value={ticket}
          onChange={(event) => setTicket(event.target.value)}
          placeholder="EZ-123"
          className="w-full rounded-xl border px-3 py-3 text-sm"
        />
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={!ticket.trim() || working}
            onClick={() => void scan("in")}
            className="rounded-xl bg-blue-600 p-3 text-sm font-bold text-white disabled:opacity-50"
          >
            Xác nhận vào
          </button>
          <button
            type="button"
            disabled={!ticket.trim() || working}
            onClick={() => void scan("out")}
            className="rounded-xl bg-slate-800 p-3 text-sm font-bold text-white disabled:opacity-50"
          >
            Xác nhận ra
          </button>
        </div>
      </section>

      {result && (
        <section
          role="status"
          className={`rounded-2xl border p-4 text-sm space-y-3 ${
            needsPayment
              ? "border-amber-300 bg-amber-50 text-amber-950"
              : result.success
              ? "border-emerald-300 bg-emerald-50 text-emerald-900"
              : "border-rose-300 bg-rose-50 text-rose-800"
          }`}
        >
          <div className="flex items-start gap-2">
            {needsPayment ? (
              <AlertTriangle size={18} className="mt-0.5 shrink-0 text-amber-600" />
            ) : result.success ? (
              <CheckCircle2 size={18} className="mt-0.5 shrink-0 text-emerald-600" />
            ) : null}
            <p className="font-bold">{result.message || (result.success ? "Đã xác nhận" : "Không thể xác nhận vé")}</p>
          </div>

          {data && (
            <div className="rounded-xl bg-white/80 p-3 space-y-1.5 text-xs text-slate-700 border border-black/5">
              {data.slot_code && (
                <div className="flex justify-between">
                  <span>Ô đỗ / Biển số</span>
                  <strong className="text-slate-900">
                    {data.slot_code} {data.vehicle_plate ? `• ${data.vehicle_plate}` : ""}
                  </strong>
                </div>
              )}
              {data.duration_text && (
                <div className="flex justify-between">
                  <span>Thời gian thực tế</span>
                  <strong className="text-slate-900">{data.duration_text}</strong>
                </div>
              )}
              {data.booked_fee !== undefined && (
                <div className="flex justify-between">
                  <span>Phí đỗ đã đặt ({data.booked_hours} giờ)</span>
                  <strong className="text-slate-900">{money(data.booked_fee)}</strong>
                </div>
              )}
              {Number(data.overdue_fee) > 0 && (
                <div className="flex justify-between text-rose-700 font-bold">
                  <span>
                    Phạt quá giờ ({data.overdue_minutes}p · {data.overdue_blocks} mốc {data.penalty_block_minutes || 5}p ×{" "}
                    {money(data.penalty_per_block || 5000)})
                  </span>
                  <strong>+{money(data.overdue_fee)}</strong>
                </div>
              )}
              {data.total_amount !== undefined && (
                <div className="flex justify-between border-t border-slate-200 pt-1.5 font-bold text-slate-900">
                  <span>Tổng hóa đơn</span>
                  <span>{money(data.total_amount)}</span>
                </div>
              )}
              {data.deposit_amount !== undefined && (
                <div className="flex justify-between text-emerald-700">
                  <span>Tiền cọc đã trừ</span>
                  <strong>-{money(data.deposit_amount)}</strong>
                </div>
              )}
              {Number(data.additional_fee) > 0 && (
                <div className="flex justify-between text-base font-extrabold text-amber-900 border-t border-slate-200 pt-1.5">
                  <span>Cần thanh toán thêm</span>
                  <span>{money(data.additional_fee)}</span>
                </div>
              )}
              {Number(data.refund_fee) > 0 && (
                <div className="flex justify-between text-emerald-700 font-bold">
                  <span>Tiền cọc dư hoàn lại</span>
                  <span>{money(data.refund_fee)}</span>
                </div>
              )}
            </div>
          )}

          {needsPayment && (
            <div className="rounded-2xl border border-amber-200 bg-white p-4 space-y-3 text-slate-800">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 font-extrabold text-sm text-blue-700">
                  <QrCode size={18} />
                  <span>Mã QR thanh toán ra bãi</span>
                </div>
                {payment && !qrExpired && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-bold text-amber-800 tabular-nums">
                    <Clock3 size={13} /> {formatClock(qrRemainingSec)}
                  </span>
                )}
              </div>

              {payment ? (
                <>
                  <div className="flex flex-col items-center">
                    <img
                      src={payment.qr_url}
                      alt="Mã QR VietQR thanh toán phí ra bãi"
                      className={`w-60 max-w-full rounded-xl border border-slate-200 bg-white p-2 ${qrExpired ? "opacity-40 grayscale" : ""}`}
                    />
                    <p className="mt-2 text-xs text-slate-500 text-center">
                      {qrExpired
                        ? "Mã QR đã hết hiệu lực 5 phút. Bấm tạo lại để cập nhật số tiền phạt mới nhất."
                        : "Khách quét mã bằng app ngân hàng — hệ thống tự động đối soát SePay và mở cổng ngay khi nhận tiền."}
                    </p>
                  </div>

                  <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-1.5 text-xs">
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-500">Ngân hàng</span>
                      <strong className="text-right">{payment.bank_name}</strong>
                    </div>
                    <div className="flex justify-between items-center gap-2">
                      <span className="text-slate-500">Số tài khoản</span>
                      <button
                        type="button"
                        onClick={() => void copyText(payment.account_number, "acc")}
                        className="inline-flex items-center gap-1 font-mono font-bold text-slate-900"
                      >
                        {payment.account_number} <Copy size={13} className="text-blue-600" />
                        {copied === "acc" && <span className="text-[10px] text-emerald-600">Đã chép</span>}
                      </button>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-500">Chủ tài khoản</span>
                      <strong className="text-right">{payment.account_name}</strong>
                    </div>
                    <div className="flex justify-between items-center gap-2">
                      <span className="text-slate-500">Nội dung CK</span>
                      <button
                        type="button"
                        onClick={() => void copyText(payment.transfer_content, "content")}
                        className="inline-flex items-center gap-1 font-mono font-extrabold text-blue-700"
                      >
                        {payment.transfer_content} <Copy size={13} />
                        {copied === "content" && <span className="text-[10px] text-emerald-600">Đã chép</span>}
                      </button>
                    </div>
                  </div>
                </>
              ) : (
                <p className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs text-rose-700">
                  {data?.qr_error || "Không tạo được mã QR chuyển khoản."}
                </p>
              )}

              <div className="flex flex-col sm:flex-row gap-2 pt-1">
                <button
                  type="button"
                  disabled={working}
                  onClick={() => void scan("out", false)}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs font-bold text-slate-700 disabled:opacity-50"
                >
                  <RefreshCw size={14} /> Cập nhật / Tạo lại QR
                </button>
                <button
                  type="button"
                  disabled={working}
                  onClick={() => void scan("out", true)}
                  className="flex-1 rounded-xl bg-emerald-600 px-3 py-2.5 text-xs font-extrabold text-white disabled:opacity-50"
                >
                  Xác nhận đã thu {money(data?.additional_fee)} & Mở cổng
                </button>
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
