"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowDownLeft,
  ArrowUpRight,
  Wallet,
  Plus,
  RotateCcw,
} from "lucide-react";
import { clsx } from "clsx";
import { useStore } from "@/store";
import { getWalletApi, getWalletTopupStatusApi, topupWalletApi } from "@/lib/api";

function transactionTitle(tx: { description?: string; type?: string }) {
  const description = String(tx.description || tx.type || "Giao dịch ví")
    .replace(/\s*\(\s*\+[\d.,]+\s*[đ₫]?\s*\)/gi, "")
    .trim();
  if (/^Nạp số dư demo\s*\(không phải tiền thật\)$/i.test(description)) {
    return "Nạp tiền vào Ví EZ-Space";
  }
  return description;
}

export default function WalletDetailsPage() {
  const router = useRouter();
  const user = useStore((s) => s.user);
  const walletBalance = useStore((s) => s.walletBalance);
  const setWalletBalance = useStore((s) => s.setWalletBalance);
  const addToast = useStore((s) => s.addToast);

  const [transactions, setTransactions] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isTopupLoading, setIsTopupLoading] = useState(false);
  const [topupAmount, setTopupAmount] = useState("50000");
  const handledAttempt = useRef<string | null>(null);
  const returnGuardInstalled = useRef(false);

  const loadWalletData = useCallback(async () => {
    const token =
      user?.token ||
      (typeof window !== "undefined" ? localStorage.getItem("ezspace_token") : null);
    if (!token) {
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    try {
      const res = await getWalletApi(token);
      if (res && res.success && res.data) {
        setWalletBalance(Number(res.data.balance || 0));
        setTransactions(res.data.transactions || []);
      }
    } catch {
      // ignore network error
    } finally {
      setIsLoading(false);
    }
  }, [user?.token, setWalletBalance]);

  useEffect(() => {
    loadWalletData();
  }, [loadWalletData]);

  useEffect(() => {
    if (!new URLSearchParams(window.location.search).has("topup") && !returnGuardInstalled.current) return;
    if (!returnGuardInstalled.current) {
      returnGuardInstalled.current = true;
      // Giữ một bước lịch sử trong ứng dụng để nút Back không mở lại VNPay.
      window.history.pushState({ ...window.history.state, walletReturn: true }, "", window.location.href);
    }
    const returnToProfile = () => window.location.replace("/profile");
    window.addEventListener("popstate", returnToProfile);
    return () => window.removeEventListener("popstate", returnToProfile);
  }, []);

  useEffect(() => {
    const attempt = new URLSearchParams(window.location.search).get("topup");
    if (!attempt || handledAttempt.current === attempt) return;
    const token = user?.token || localStorage.getItem("ezspace_token");
    if (!token) return;
    handledAttempt.current = attempt;
    void getWalletTopupStatusApi(token, attempt).then((result) => {
      if (!result?.success) {
        addToast("Không xác minh được giao dịch nạp ví.", "error");
      } else if (result.data?.status === "success") {
        addToast("Nạp tiền vào Ví EZ-Space thành công.", "success");
        void loadWalletData();
      } else if (result.data?.status === "failed") {
        addToast("Giao dịch nạp ví không thành công.", "error");
      } else {
        addToast("Giao dịch đang chờ xác nhận. Vui lòng làm mới để kiểm tra.", "info");
      }
      window.history.replaceState(window.history.state, "", window.location.pathname);
    }).catch(() => addToast("Không kiểm tra được giao dịch nạp ví.", "error"));
  }, [user?.token, addToast, loadWalletData]);

  const handleTopup = async () => {
    const amt = Number(topupAmount);
    if (!Number.isSafeInteger(amt) || amt < 10000 || amt > 10000000) {
      addToast("Số tiền nạp phải từ 10.000đ đến 10.000.000đ.", "error");
      return;
    }
    const token =
      user?.token ||
      (typeof window !== "undefined" ? localStorage.getItem("ezspace_token") : null);
    if (!token) {
      addToast("Vui lòng đăng nhập để nạp tiền vào ví.", "error");
      return;
    }
    setIsTopupLoading(true);
    try {
      const res = await topupWalletApi(token, amt);
      if (res?.success && typeof res.paymentUrl === "string") {
        window.location.assign(res.paymentUrl);
      } else {
        addToast(res?.message || "Không nạp được tiền vào ví. Vui lòng thử lại.", "error");
      }
    } catch {
      addToast("Không kết nối được máy chủ. Vui lòng thử lại.", "error");
    } finally {
      setIsTopupLoading(false);
    }
  };

  return (
    <div className="relative h-full min-h-full overflow-hidden bg-[#F1F5F9] flex flex-col font-sans text-slate-800 antialiased">
      {/* HEADER */}
      <header className="shrink-0 z-30 px-4 py-3 bg-white border-b border-slate-100 shadow-xs flex items-center justify-between">
        <div className="flex items-center space-x-2.5">
          <button
            type="button"
            onClick={() => router.replace("/profile")}
            className="w-9 h-9 rounded-xl bg-slate-100 hover:bg-slate-200 active:scale-95 transition flex items-center justify-center text-slate-700 cursor-pointer"
            aria-label="Quay lại"
          >
            <ArrowLeft size={18} />
          </button>
          <div>
            <h1 className="text-base font-extrabold text-slate-900 tracking-tight">
              Chi tiết quỹ tiền
            </h1>
            <p className="text-[10px] text-slate-500 font-medium">
              Lịch sử hoàn cọc & biến động số dư
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            loadWalletData();
            addToast("Đã làm mới lịch sử quỹ tiền", "success");
          }}
          className="w-9 h-9 rounded-full bg-slate-100 hover:bg-slate-200 active:scale-95 transition flex items-center justify-center text-slate-600 cursor-pointer"
          aria-label="Làm mới"
        >
          <RotateCcw size={15} className={isLoading ? "animate-spin text-blue-600" : ""} />
        </button>
      </header>

      {/* SCROLLABLE CONTENT */}
      <main className="flex-1 min-h-0 overflow-y-auto no-scrollbar px-4 pt-4 pb-6 space-y-4">
        {/* Thẻ tóm tắt số dư hiện tại */}
        <section className="p-4 bg-white rounded-2xl border border-slate-200/80 shadow-xs flex items-center justify-between gap-3">
          <div>
            <span className="text-[11px] font-semibold text-slate-500 block">
              Số dư Ví EZ-Space
            </span>
            <span className="text-xl font-black text-slate-900 tracking-tight">
              {walletBalance.toLocaleString("vi-VN")}đ
            </span>
          </div>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <h2 className="text-sm font-bold text-slate-900">Nạp tiền vào ví</h2>
          <p className="mt-1 text-xs text-slate-500">Chọn số tiền rồi tiếp tục thanh toán qua VNPay.</p>
          <div className="mt-3 flex gap-2">
            <label className="min-w-0 flex-1">
              <span className="sr-only">Số tiền nạp, đơn vị đồng</span>
              <input type="number" inputMode="numeric" min="10000" max="10000000" step="1000"
                value={topupAmount} onChange={(event) => setTopupAmount(event.target.value)}
                className="h-10 w-full rounded-xl border border-slate-200 px-3 text-sm font-semibold text-slate-900 outline-none focus:border-blue-500"
              />
            </label>
            <button type="button" onClick={handleTopup} disabled={isTopupLoading}
              className="flex h-10 shrink-0 items-center gap-1 rounded-xl bg-blue-600 px-4 text-xs font-bold text-white disabled:opacity-60">
              <Plus size={15} />{isTopupLoading ? "Đang mở..." : "Nạp tiền"}
            </button>
          </div>
          <p className="mt-2 text-[11px] text-slate-400">Tối thiểu 10.000đ, tối đa 10.000.000đ mỗi lần.</p>
        </section>

        {/* Danh sách biến động số dư */}
        {isLoading && transactions.length === 0 ? (
          <div className="bg-white rounded-2xl border border-slate-200/80 p-8 text-center text-slate-400 text-xs font-medium">
            Đang tải lịch sử quỹ tiền...
          </div>
        ) : transactions.length === 0 ? (
          <div className="bg-white rounded-2xl border border-slate-200/80 py-10 px-5 text-center text-slate-400">
            <Wallet className="w-10 h-10 mx-auto text-slate-300 mb-2" />
            <p className="text-xs font-semibold text-slate-600">
              Chưa có giao dịch biến động ví nào
            </p>
            <p className="text-[11px] text-slate-400 mt-1">
              Khi bạn hủy vé hợp lệ, tiền cọc được hoàn vào Ví EZ-Space.
            </p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {transactions.map((tx: any) => {
              const isPlus = Number(tx.amount) > 0;
              return (
                <div
                  key={tx.id}
                  className="p-3.5 bg-white rounded-2xl border border-slate-200/80 shadow-xs flex items-center justify-between gap-3"
                >
                  <div className="flex items-center space-x-3 min-w-0 flex-1">
                    <div
                      className={clsx(
                        "w-9 h-9 rounded-xl flex items-center justify-center shrink-0",
                        isPlus
                          ? "bg-emerald-100 text-emerald-700"
                          : "bg-amber-100 text-amber-700"
                      )}
                    >
                      {isPlus ? (
                        <ArrowDownLeft className="w-4 h-4" />
                      ) : (
                        <ArrowUpRight className="w-4 h-4" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-bold text-slate-900 leading-snug">
                        {transactionTitle(tx)}
                      </p>
                      <p className="text-[10px] text-slate-400 mt-0.5">
                        {new Date(tx.created_at).toLocaleString("vi-VN", {
                          hour: "2-digit",
                          minute: "2-digit",
                          day: "2-digit",
                          month: "2-digit",
                          year: "numeric",
                        })}
                      </p>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <span
                      className={clsx(
                        "text-xs font-extrabold block whitespace-nowrap",
                        isPlus ? "text-emerald-600" : "text-slate-900"
                      )}
                    >
                      {isPlus
                        ? `+${Number(tx.amount).toLocaleString("vi-VN")}đ`
                        : `${Number(tx.amount).toLocaleString("vi-VN")}đ`}
                    </span>
                    <span className="inline-block whitespace-nowrap text-[9px] font-semibold px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 mt-1">
                      Thành công
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
}
