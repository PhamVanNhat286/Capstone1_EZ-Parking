"use client";

import { useState, useEffect, useCallback } from "react";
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
import { getWalletApi, topupWalletApi } from "@/lib/api";

export default function WalletDetailsPage() {
  const router = useRouter();
  const user = useStore((s) => s.user);
  const walletBalance = useStore((s) => s.walletBalance);
  const setWalletBalance = useStore((s) => s.setWalletBalance);
  const updateWalletBalance = useStore((s) => s.updateWalletBalance);
  const addToast = useStore((s) => s.addToast);

  const [transactions, setTransactions] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isTopupLoading, setIsTopupLoading] = useState(false);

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

  const handleDemoTopup = async (amt = 50000) => {
    const token =
      user?.token ||
      (typeof window !== "undefined" ? localStorage.getItem("ezspace_token") : null);
    if (!token) {
      updateWalletBalance(amt);
      addToast(`Đã nạp demo +${amt.toLocaleString("vi-VN")}đ vào ví!`, "success");
      return;
    }
    setIsTopupLoading(true);
    try {
      const res = await topupWalletApi(token, amt);
      if (res && res.success) {
        setWalletBalance(res.data?.balance ?? walletBalance + amt);
        addToast(
          res.message || `Đã nạp thành công +${amt.toLocaleString("vi-VN")}đ vào ví!`,
          "success"
        );
        await loadWalletData();
      } else {
        updateWalletBalance(amt);
        addToast(`Đã nạp demo +${amt.toLocaleString("vi-VN")}đ vào ví!`, "success");
      }
    } catch {
      updateWalletBalance(amt);
      addToast(`Đã nạp demo +${amt.toLocaleString("vi-VN")}đ vào ví!`, "success");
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
            onClick={() => router.back()}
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
              Số dư tài khoản
            </span>
            <span className="text-xl font-black text-slate-900 tracking-tight">
              {walletBalance.toLocaleString("vi-VN")}đ
            </span>
          </div>
          <button
            type="button"
            onClick={() => handleDemoTopup(50000)}
            disabled={isTopupLoading}
            className="px-3.5 py-2 bg-slate-50 hover:bg-slate-100 text-slate-700 rounded-xl text-xs font-bold border border-slate-200 active:scale-95 transition-all cursor-pointer disabled:opacity-60 flex items-center space-x-1 shrink-0"
            title="Nạp tiền thử nghiệm 50k"
          >
            <Plus className="w-3.5 h-3.5 text-emerald-600" />
            <span>+50k Demo</span>
          </button>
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
              Khi bạn hủy vé hợp lệ, tiền cọc sẽ được hoàn tự động vào đây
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
                        {String(tx.description || tx.type).replace(/\s*\(\s*\+[\d.,]+\s*[đ₫]?\s*\)/gi, "").trim()}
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
