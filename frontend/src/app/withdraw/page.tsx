"use client";

import { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  CreditCard,
  Copy,
  Wallet,
  CheckCircle2,
  Plus,
  ChevronUp,
  ChevronDown,
  ShieldCheck,
  AlertCircle,
  Clock,
  ChevronRight,
  Check,
  Sparkles,
} from "lucide-react";
import { clsx } from "clsx";
import { useStore, type SavedPaymentAccount } from "@/store";
import { withdrawWalletApi, getWalletApi, getBankAccountsApi } from "@/lib/api";

const QUICK_AMOUNTS = [20000, 50000, 100000, 200000];

export default function WithdrawPage() {
  const router = useRouter();
  const {
    user,
    walletBalance,
    setWalletBalance,
    savedPaymentAccounts,
    setSavedPaymentAccounts,
    addToast,
  } = useStore();

  // Chỉ lấy các tài khoản ngân hàng (banking)
  const bankAccounts = savedPaymentAccounts.filter(
    (acc) => acc.type === "banking" && Boolean(acc.bankName && acc.accountNumber)
  );

  // Tài khoản được chọn: Mặc định chọn tài khoản default hoặc tài khoản đầu tiên
  const defaultAcc = bankAccounts.find((a) => a.isDefault) || bankAccounts[0];
  const [selectedAccountId, setSelectedAccountId] = useState<string>(
    defaultAcc ? defaultAcc.id : ""
  );

  useEffect(() => {
    if (bankAccounts.length === 0) {
      if (selectedAccountId) setSelectedAccountId("");
      return;
    }
    if (!selectedAccountId || !bankAccounts.some((a) => a.id === selectedAccountId)) {
      const def = bankAccounts.find((a) => a.isDefault) || bankAccounts[0];
      if (def) setSelectedAccountId(def.id);
    }
  }, [bankAccounts, selectedAccountId]);

  // Cập nhật số dư ví thực tế và tài khoản ngân hàng từ backend khi vào trang
  useEffect(() => {
    if (user?.token) {
      getWalletApi(user.token).then((res) => {
        if (res.success && res.data?.balance !== undefined) {
          setWalletBalance(Number(res.data.balance));
        }
      });
      getBankAccountsApi(user.token).then((res) => {
        if (res.success && Array.isArray(res.data)) {
          const mapped: SavedPaymentAccount[] = res.data.map((item: any) => ({
            id: String(item.id),
            type: item.type || "banking",
            accountName: item.account_name,
            accountNumber: item.account_number,
            bankName: item.bank_name,
            isDefault: Boolean(item.is_default),
            createdAt: new Date(item.created_at).getTime(),
          }));
          setSavedPaymentAccounts(mapped);
        }
      });
    }
  }, [user?.token, setWalletBalance, setSavedPaymentAccounts]);

  // Số tiền muốn rút
  const [amountStr, setAmountStr] = useState<string>(
    walletBalance > 0 ? String(walletBalance) : "50000"
  );
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState("");
  const inFlight = useRef(false);
  const request = useRef<{ key: string; id: string } | null>(null);
  const [successData, setSuccessData] = useState<{
    amount: number;
    bankName: string;
    accountNumber: string;
    accountName: string;
    txId?: number | string;
    completedAt: string;
  } | null>(null);
  const [copied, setCopied] = useState("");

  const copyText = async (text: string, field: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(field);
      addToast("Đã sao chép vào bộ nhớ tạm", "success");
      setTimeout(() => setCopied(""), 2000);
    } catch {
      addToast("Không thể sao chép", "error");
    }
  };

  const withdrawAmount = Number(amountStr) || 0;
  const selectedAccount = bankAccounts.find((a) => a.id === selectedAccountId);
  const adjustAmount = (step: number) => {
    const next = Math.min(10000000, Math.max(10000, withdrawAmount + step));
    setAmountStr(String(next));
  };

  // Xử lý xác nhận rút tiền
  const handleConfirmWithdraw = async (e: React.FormEvent) => {
    e.preventDefault();
    if (inFlight.current) return;
    setError("");

    if (!selectedAccount) {
      setError("Vui lòng chọn tài khoản ngân hàng nhận tiền.");
      return;
    }

    if (!Number.isSafeInteger(withdrawAmount) || withdrawAmount < 10000 || withdrawAmount > 10000000) {
      setError("Số tiền rút phải từ 10.000đ đến 10.000.000đ.");
      return;
    }

    if (withdrawAmount > walletBalance) {
      setError(`Số dư không đủ (khả dụng: ${walletBalance.toLocaleString("vi-VN")}đ).`);
      return;
    }

    if (!user?.token) {
      setError("Vui lòng đăng nhập lại để gửi yêu cầu rút tiền.");
      return;
    }
    const key = `${withdrawAmount}:${selectedAccount.id}`;
    if (request.current?.key !== key) request.current = { key, id: crypto.randomUUID() };
    inFlight.current = true;
    setIsSubmitting(true);
    try {
      const res = await withdrawWalletApi(user.token, {
        amount: withdrawAmount,
        account_id: Number(selectedAccount.id),
        request_id: request.current.id,
      });
      if (res.success && res.data?.transaction) {
        setWalletBalance(Number(res.data.remaining_balance));
        setSuccessData({
          amount: withdrawAmount,
          bankName: selectedAccount.bankName || "Ngân hàng liên kết",
          accountNumber: selectedAccount.accountNumber,
          accountName: selectedAccount.accountName,
          txId: res.data.transaction.id,
          completedAt: new Date().toLocaleString("vi-VN", {
            hour: "2-digit",
            minute: "2-digit",
            day: "2-digit",
            month: "2-digit",
            year: "numeric",
          }),
        });
        request.current = null;
      } else {
        setError(res.message || "Không thể gửi yêu cầu rút tiền. Vui lòng thử lại.");
      }
    } catch {
      setError("Không kết nối được máy chủ. Vui lòng thử lại.");
    } finally {
      inFlight.current = false;
      setIsSubmitting(false);
    }
  };

  // Màn hình kết quả rút tiền (đồng bộ với màn hình kết quả thanh toán)
  if (successData) {
    const txCode = successData.txId ? `#${successData.txId}` : "—";
    return (
      <div className="min-h-full flex flex-col bg-[#f1f5f9] text-slate-900 pb-6">
        <main className="p-4 space-y-4 max-w-[480px] mx-auto w-full flex-1 animate-in fade-in zoom-in-95 duration-300">
          {/* Banner trạng thái */}
          <section className="rounded-3xl p-6 text-center shadow-sm border bg-gradient-to-b from-emerald-100/70 via-emerald-50/50 to-white border-emerald-200/80">
            <div className="mx-auto w-20 h-20 rounded-full bg-white shadow-md grid place-items-center mb-3">
              <CheckCircle2 className="text-emerald-500" size={50} strokeWidth={2} />
            </div>

            <h2 className="text-xl font-black text-emerald-700">
              Rút tiền thành công!
            </h2>

            <p className="text-xs text-slate-600 mt-1.5 max-w-xs mx-auto leading-relaxed">
              Số dư Ví EZ-Space đã được cập nhật. Giao dịch đã được lưu trong lịch sử ví của bạn.
            </p>

            <div className="mt-4 pt-3 border-t border-emerald-200/60">
              <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                Số tiền đã rút
              </span>
              <p className="text-2xl font-black text-slate-900 mt-0.5">
                {successData.amount.toLocaleString("vi-VN")} đ
              </p>
            </div>
          </section>

          {/* Thẻ chi tiết giao dịch */}
          <section className="bg-white rounded-3xl border border-slate-100 shadow-sm p-4 space-y-3 text-xs">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <span className="font-extrabold text-sm text-slate-800">Thông tin giao dịch</span>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-50 text-emerald-700 border border-emerald-200">
                ĐÃ XÁC NHẬN
              </span>
            </div>

            <div className="flex items-center justify-between">
              <span className="text-slate-500">Mã giao dịch</span>
              <div className="flex items-center gap-1">
                <strong className="font-mono text-slate-800">{txCode}</strong>
                {successData.txId && (
                  <button
                    type="button"
                    onClick={() => copyText(txCode, "txId")}
                    className="text-slate-400 hover:text-blue-600 p-0.5 cursor-pointer"
                    title="Sao chép mã giao dịch"
                  >
                    {copied === "txId" ? <Check size={14} className="text-emerald-600" /> : <Copy size={14} />}
                  </button>
                )}
              </div>
            </div>

            <div className="flex items-center justify-between">
              <span className="text-slate-500">Phương thức</span>
              <div className="flex items-center gap-1.5">
                <Wallet size={14} className="text-blue-600" />
                <strong className="text-slate-800">Ví EZ-Space → Ngân hàng</strong>
              </div>
            </div>

            <div className="flex items-center justify-between">
              <span className="text-slate-500">Ngân hàng nhận</span>
              <strong className="text-slate-800 text-right">{successData.bankName}</strong>
            </div>

            <div className="flex items-center justify-between">
              <span className="text-slate-500">Số tài khoản</span>
              <div className="flex items-center gap-1">
                <strong className="font-mono text-slate-800 tracking-wider">{successData.accountNumber}</strong>
                <button
                  type="button"
                  onClick={() => copyText(successData.accountNumber, "accountNumber")}
                  className="text-slate-400 hover:text-blue-600 p-0.5 cursor-pointer"
                  title="Sao chép số tài khoản"
                >
                  {copied === "accountNumber" ? <Check size={14} className="text-emerald-600" /> : <Copy size={14} />}
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between">
              <span className="text-slate-500">Chủ tài khoản</span>
              <strong className="text-slate-800 uppercase">{successData.accountName}</strong>
            </div>

            <div className="flex items-center justify-between">
              <span className="text-slate-500">Thời gian</span>
              <strong className="text-slate-800">{successData.completedAt}</strong>
            </div>

            <div className="pt-2 border-t border-dashed border-slate-200 flex items-center justify-between">
              <span className="text-slate-500">Phí giao dịch</span>
              <strong className="text-emerald-600 font-extrabold">Miễn phí (0 đ)</strong>
            </div>
          </section>

          {/* Các nút điều hướng */}
          <div className="pt-2 space-y-2.5">
            <button
              type="button"
              onClick={() => router.replace("/wallet")}
              className="w-full bg-emerald-600 hover:bg-emerald-700 text-white rounded-2xl py-4 font-extrabold flex items-center justify-center gap-2 shadow-lg shadow-emerald-600/25 active:scale-95 transition cursor-pointer"
            >
              <Wallet size={20} />
              <span>Xem lịch sử ví</span>
              <ArrowRight size={18} />
            </button>
            <button
              type="button"
              onClick={() => router.replace("/profile")}
              className="w-full bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 rounded-2xl py-3.5 font-bold text-xs shadow-sm active:scale-95 transition cursor-pointer"
            >
              Về trang cá nhân
            </button>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-800 flex flex-col justify-between max-w-[480px] mx-auto pb-8">
      {/* Top Header */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-100 px-4 py-3 flex items-center justify-between shadow-xs">
        <button
          onClick={() => router.back()}
          className="w-9 h-9 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center transition cursor-pointer"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>
        <div className="text-center">
          <h1 className="text-sm font-bold text-slate-900">Rút tiền</h1>
        </div>
        <div className="w-9" />
      </header>

      <form onSubmit={handleConfirmWithdraw} className="p-4 space-y-4 flex-1">
        {/* SỐ DƯ VÍ HIỆN TẠI */}
        <section className="bg-white rounded-3xl p-4 shadow-soft border border-slate-100 flex items-center justify-between">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-2xl bg-blue-50 text-primary border border-blue-100 flex items-center justify-center shrink-0">
              <Wallet className="w-5 h-5 text-primary" />
            </div>
            <div>
              <span className="text-[11px] font-semibold text-slate-400 block">Số dư khả dụng</span>
              <span className="text-xl font-black text-slate-900 tracking-tight">
                {walletBalance.toLocaleString("vi-VN")}đ
              </span>
            </div>
          </div>
        </section>

        {/* MỤC: CHỌN TÀI KHOẢN NGÂN HÀNG (CHỈ LỰA CHỌN, BẤM THÊM ĐIỀU HƯỚNG SANG PHƯƠNG THỨC THANH TOÁN) */}
        <section className="bg-white rounded-3xl p-4 shadow-soft border border-slate-100 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
              <Building2 className="w-4 h-4 text-primary" />
              <span>Tài khoản nhận tiền</span>
            </h2>
          </div>

          {bankAccounts.length === 0 ? (
            /* Khi chưa có tài khoản ngân hàng nào */
            <div className="p-6 text-center border-2 border-dashed border-slate-200 rounded-2xl space-y-2">
              <div className="w-12 h-12 rounded-full bg-blue-50 text-primary flex items-center justify-center mx-auto mb-2">
                <CreditCard className="w-6 h-6" />
              </div>
              <p className="text-xs font-bold text-slate-800">Chưa có tài khoản ngân hàng liên kết</p>
              <p className="text-[11px] text-slate-400 max-w-[240px] mx-auto">
                Bạn cần thêm tài khoản ngân hàng để nhận tiền chuyển khoản về.
              </p>
              <div className="pt-2">
                <Link
                  href="/payment-methods"
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-primary text-white text-xs font-bold rounded-xl shadow-sm hover:bg-primary-dark transition cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Thêm tài khoản ngân hàng</span>
                </Link>
              </div>
            </div>
          ) : (
            /* Danh sách ngân hàng: Người dùng CHỈ VIỆC LỰA CHỌN */
            <div className="space-y-2">
              {bankAccounts.map((acc) => {
                const isSelected = selectedAccountId === acc.id;
                return (
                  <div
                    key={acc.id}
                    onClick={() => setSelectedAccountId(acc.id)}
                    className={clsx(
                      "p-3 rounded-2xl border-2 transition-all flex items-center justify-between cursor-pointer active:scale-[0.99]",
                      isSelected
                        ? "border-primary bg-blue-50/40 shadow-xs"
                        : "border-slate-100 bg-white hover:border-slate-200 hover:bg-slate-50/50"
                    )}
                  >
                    <div className="flex items-center space-x-3 min-w-0">
                      <div
                        className={clsx(
                          "w-10 h-10 rounded-xl flex items-center justify-center shrink-0 font-black text-xs shadow-xs",
                          isSelected
                            ? "bg-primary text-white"
                            : "bg-slate-100 text-slate-700 border border-slate-200/60"
                        )}
                      >
                        {acc.bankName ? acc.bankName.slice(0, 3).toUpperCase() : "NH"}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="font-extrabold text-xs text-slate-900 truncate">
                            {acc.bankName || "Tài khoản ngân hàng"}
                          </span>
                          {acc.isDefault && (
                            <span className="px-1.5 py-0.2 rounded text-[9px] font-bold bg-blue-100 text-blue-700">
                              Mặc định
                            </span>
                          )}
                        </div>
                        <p className="text-xs font-bold text-slate-700 mt-0.5">
                          {acc.accountNumber}
                        </p>
                        <p className="text-[10px] text-slate-400 uppercase tracking-wide truncate">
                          {acc.accountName}
                        </p>
                      </div>
                    </div>

                    {/* Radio Checkmark */}
                    <div
                      className={clsx(
                        "w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 transition-colors",
                        isSelected
                          ? "border-primary bg-primary text-white"
                          : "border-slate-300 bg-white"
                      )}
                    >
                      {isSelected && <Check className="w-3 h-3 stroke-[3]" />}
                    </div>
                  </div>
                );
              })}

              {/* Nút thêm ngân hàng chuyển sang trang phương thức thanh toán */}
              <Link
                href="/payment-methods"
                className="w-full py-2.5 px-3 border border-dashed border-slate-300 hover:border-primary rounded-2xl flex items-center justify-center gap-1.5 text-xs font-bold text-slate-600 hover:text-primary hover:bg-blue-50/20 transition cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Thêm tài khoản ngân hàng khác &rarr;</span>
              </Link>
            </div>
          )}
        </section>

        {/* MỤC: NHẬP SỐ TIỀN RÚT */}
        <section className="bg-white rounded-3xl p-4 shadow-soft border border-slate-100 space-y-3">
          <div>
            <label className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Số tiền rút
            </label>
          </div>

          <div className="flex items-center rounded-2xl border border-slate-200 focus-within:border-primary transition overflow-hidden bg-white">
            <input
              type="text"
              inputMode="numeric"
              maxLength={10}
              aria-label="Số tiền rút, đơn vị đồng"
              value={amountStr}
              onChange={(e) => setAmountStr(e.target.value.replace(/\D/g, ""))}
              placeholder="Nhập số tiền (tối thiểu 10.000đ)"
              className="min-w-0 flex-1 text-lg font-black text-slate-900 py-3 pl-3.5 pr-2 outline-none"
              required
            />
            <span className="shrink-0 px-2 text-sm font-bold text-slate-400">
              VNĐ
            </span>
            <div className="shrink-0 flex flex-col border-l border-slate-200" aria-label="Điều chỉnh số tiền rút">
              <button type="button" aria-label="Tăng 10.000 đồng" onClick={() => adjustAmount(10000)} disabled={withdrawAmount >= 10000000} className="h-6 w-8 flex items-center justify-center text-slate-500 hover:bg-slate-100 hover:text-primary disabled:opacity-40 disabled:cursor-not-allowed">
                <ChevronUp className="w-3.5 h-3.5" />
              </button>
              <button type="button" aria-label="Giảm 10.000 đồng" onClick={() => adjustAmount(-10000)} disabled={withdrawAmount <= 10000} className="h-6 w-8 flex items-center justify-center border-t border-slate-200 text-slate-500 hover:bg-slate-100 hover:text-primary disabled:opacity-40 disabled:cursor-not-allowed">
                <ChevronDown className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Quick chips */}
          <div className="flex gap-2 pt-1">
            {QUICK_AMOUNTS.map((val) => (
              <button
                key={val}
                type="button"
                onClick={() => setAmountStr(String(val))}
                className={clsx(
                  "flex-1 text-[11px] font-bold py-2 rounded-xl border transition-all cursor-pointer",
                  amountStr === String(val)
                    ? "bg-primary text-white border-primary shadow-xs"
                    : "bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100"
                )}
              >
                {val >= 1000 ? `${val / 1000}k` : val}
              </button>
            ))}
          </div>

          <div className="p-3 bg-slate-50 rounded-2xl text-[11px] text-slate-500 space-y-1 border border-slate-100">
            <div className="flex items-center gap-1.5 text-slate-700 font-semibold">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              <span>Thông tin rút tiền</span>
            </div>
            <p className="text-[10px] text-slate-400">
              Giao dịch rút tiền sẽ được lưu trong lịch sử ví.
            </p>
          </div>
        </section>

        {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">{error}</p>}

        {/* NÚT XÁC NHẬN RÚT TIỀN */}
        <div className="pt-2">
          <button
            type="submit"
            disabled={
              isSubmitting ||
              bankAccounts.length === 0 ||
              withdrawAmount < 10000 ||
              withdrawAmount > 10000000 ||
              withdrawAmount > walletBalance
            }
            className="w-full py-4 bg-primary text-white rounded-2xl font-bold text-sm shadow-md hover:bg-primary-dark active:scale-[0.98] transition-all disabled:opacity-50 disabled:pointer-events-none cursor-pointer flex items-center justify-center space-x-2"
          >
            <CreditCard className="w-4 h-4" />
            <span>
              {isSubmitting
                ? "Đang gửi yêu cầu..."
                : bankAccounts.length === 0
                  ? "Vui lòng thêm tài khoản ngân hàng"
                  : withdrawAmount > walletBalance
                    ? "Số dư ví không đủ"
                    : "Xác nhận rút"}
            </span>
          </button>
        </div>
      </form>
    </div>
  );
}
