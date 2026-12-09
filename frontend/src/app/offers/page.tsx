"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import {
  ArrowLeft,
  Tag,
  Copy,
  Check,
  Sparkles,
  Zap,
  Car,
  Clock,
  ChevronRight,
  Gift,
  ShieldCheck,
  Info,
  X,
  Search,
} from "lucide-react";
import { clsx } from "clsx";
import { useStore } from "@/store";
import { VOUCHERS, type Voucher } from "@/lib/vouchers";

export default function PromotionsPage() {
  const router = useRouter();
  const addToast = useStore((s) => s.addToast);

  const [activeTab, setActiveTab] = useState<"all" | "weekend" | "ev" | "new" | "airport">("all");
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [promoInput, setPromoInput] = useState("");
  const [selectedVoucher, setSelectedVoucher] = useState<Voucher | null>(null);

  const handleCopyCode = (code: string) => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      void navigator.clipboard.writeText(code).catch(() => {});
    }
    setCopiedCode(code);
    setTimeout(() => setCopiedCode((prev) => (prev === code ? null : prev)), 2000);
  };

  const handleApplyCustomCode = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = promoInput.trim().toUpperCase();
    if (!trimmed) {
      addToast("Vui lòng nhập mã ưu đãi", "error");
      return;
    }

    const matched = VOUCHERS.find((v) => v.code === trimmed);
    if (matched) {
      handleCopyCode(matched.code);
      setSelectedVoucher(matched);
      setPromoInput("");
    } else {
      addToast(`Mã "${trimmed}" không tồn tại hoặc đã hết hạn`, "error");
    }
  };

  const filteredVouchers = VOUCHERS.filter(
    (v) => activeTab === "all" || v.category === activeTab
  );

  return (
    <div className="relative h-full min-h-full overflow-hidden bg-[#F1F5F9] flex flex-col font-sans text-slate-800 antialiased selection:bg-blue-100 selection:text-blue-700">

      {/* FIXED HEADER */}
      <header className="shrink-0 z-30 px-4 py-3 bg-white border-b border-slate-200/70 flex items-center justify-between">
        <div className="flex items-center space-x-2.5">
          <button
            onClick={() => router.back()}
            className="w-9 h-9 rounded-xl bg-white border border-slate-200/80 shadow-xs hover:bg-slate-50 active:scale-95 transition flex items-center justify-center text-slate-700 cursor-pointer"
            aria-label="Quay lại"
          >
            <ArrowLeft size={18} />
          </button>
          <div>
            <h1 className="text-base font-extrabold text-slate-900 tracking-tight flex items-center gap-1.5">
              <span>Ưu đãi & Khuyến mãi</span>
              <Sparkles size={16} className="text-amber-500 fill-amber-500" />
            </h1>
            <p className="text-[10px] text-slate-500 font-medium">Kho voucher & mã giảm giá EZ-Space</p>
          </div>
        </div>

        <div className="w-8 h-8 rounded-full bg-white border border-amber-200 text-amber-600 shadow-xs flex items-center justify-center">
          <Gift size={16} />
        </div>
      </header>

      {/* 3. SCROLLABLE CONTENT */}
      <main className="flex-1 min-h-0 overflow-y-auto no-scrollbar px-4 pt-3.5 pb-6 space-y-4">

        {/* Banner Hero Voucher */}
        <div className="relative rounded-2xl bg-gradient-to-r from-blue-600 via-indigo-600 to-blue-700 text-white p-4 overflow-hidden shadow-md shadow-blue-500/15">
          <div className="absolute -right-8 -bottom-8 w-32 h-32 bg-white/10 rounded-full blur-xl pointer-events-none" />
          <div className="relative z-10">
            <span className="px-2 py-0.5 rounded-full bg-white/20 backdrop-blur-md text-[10px] font-bold uppercase tracking-wider">
              Khuyến mãi độc quyền
            </span>
            <h2 className="text-base font-extrabold mt-1.5 leading-snug">
              Đỗ xe thông minh, <br />Nhận mã giảm giá lên đến 30%
            </h2>
            <p className="text-[11px] text-blue-100 mt-1 max-w-[250px]">
              Áp dụng giữ chỗ trực tuyến cho ô đỗ Sedan, SUV và trụ sạc nhanh EV.
            </p>
          </div>
        </div>

        {/* Input nhập mã khuyến mãi tùy chọn */}
        <form onSubmit={handleApplyCustomCode} className="flex items-center gap-2">
          <div className="flex-1 flex items-center gap-2 bg-white border border-slate-200 rounded-xl px-3 py-2 shadow-xs focus-within:border-blue-500 focus-within:ring-2 focus-within:ring-blue-100 transition">
            <Tag size={16} className="text-slate-400 shrink-0" />
            <input
              type="text"
              value={promoInput}
              onChange={(e) => setPromoInput(e.target.value)}
              placeholder="Nhập mã voucher của bạn..."
              className="flex-1 text-xs text-slate-800 placeholder:text-slate-400 outline-none uppercase font-bold"
              autoComplete="off"
            />
            {promoInput && (
              <button
                type="button"
                onClick={() => setPromoInput("")}
                className="text-slate-400 hover:text-slate-600 p-0.5"
              >
                <X size={14} />
              </button>
            )}
          </div>
          <button
            type="submit"
            className="px-4 py-2 bg-primary text-white text-xs font-bold rounded-xl shadow-xs hover:bg-primary-dark active:scale-95 transition shrink-0 cursor-pointer"
          >
            Áp dụng
          </button>
        </form>

        {/* Filter Categories Tabs */}
        <div className="flex space-x-1.5 overflow-x-auto no-scrollbar pb-1">
          {[
            { id: "all", label: "Tất cả" },
            { id: "weekend", label: "Cuối tuần" },
            { id: "ev", label: "Sạc EV" },
            { id: "new", label: "Bạn mới" },
            { id: "airport", label: "Sân bay" },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id as any)}
              className={clsx(
                "px-3 py-1.5 rounded-full text-xs font-bold whitespace-nowrap transition cursor-pointer shrink-0 border",
                activeTab === tab.id
                  ? "bg-primary text-white border-primary shadow-xs"
                  : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Danh sách thẻ Voucher (Ticket Style) */}
        <div className="space-y-3">
          {filteredVouchers.map((voucher) => {
            const isCopied = copiedCode === voucher.code;

            return (
              <div
                key={voucher.id}
                className="bg-white rounded-2xl border border-slate-200/90 shadow-sm overflow-hidden flex flex-col transition hover:border-blue-300"
              >
                {/* Phần trên của vé */}
                <div className="p-3.5 flex items-start justify-between gap-3">
                  <div className="flex-1">
                    <div className="flex items-center gap-1.5 mb-1">
                      <span className={clsx("px-2 py-0.5 rounded text-[10px] font-bold border", voucher.badgeColor)}>
                        {voucher.badge}
                      </span>
                      <span className="text-[10px] text-slate-400 font-medium">HSD: {voucher.expiry}</span>
                    </div>
                    <h3 className="text-sm font-bold text-slate-900 leading-snug">{voucher.title}</h3>
                    <p className="text-[11px] text-slate-500 mt-1 line-clamp-2 leading-relaxed">
                      {voucher.description}
                    </p>
                  </div>

                  {/* Giá trị giảm nổi bật */}
                  <div className="text-right shrink-0">
                    <span className="text-lg font-black text-blue-600 block leading-tight">
                      {voucher.discount}
                    </span>
                    <span className="text-[10px] text-slate-400 font-semibold">{voucher.minSpend}</span>
                  </div>
                </div>

                {/* Đường cắt vé Voucher với 2 rãnh tròn khuyết */}
                <div className="relative flex items-center px-3.5">
                  <div className="absolute -left-2.5 w-5 h-5 bg-[#F1F5F9] border-r border-slate-200 rounded-full" />
                  <div className="w-full border-b border-dashed border-slate-200" />
                  <div className="absolute -right-2.5 w-5 h-5 bg-[#F1F5F9] border-l border-slate-200 rounded-full" />
                </div>

                {/* Phần dưới của vé: Mã code và Nút hành động */}
                <div className="p-3 bg-slate-50/60 flex items-center justify-between gap-2">
                  <div className="flex items-center space-x-1.5">
                    <span className="text-[10px] font-bold text-slate-400 uppercase">Mã:</span>
                    <code className="px-2 py-0.5 bg-white border border-slate-300 text-slate-900 font-mono font-bold text-xs rounded-md tracking-wider">
                      {voucher.code}
                    </code>
                  </div>

                  <div className="flex items-center space-x-1.5">
                    {/* Nút xem chi tiết */}
                    <button
                      type="button"
                      onClick={() => setSelectedVoucher(voucher)}
                      className="px-2.5 py-1.5 text-[11px] font-bold text-slate-500 hover:text-slate-800 transition cursor-pointer"
                    >
                      Điều kiện
                    </button>

                    {/* Nút sao chép mã */}
                    <button
                      type="button"
                      onClick={() => handleCopyCode(voucher.code)}
                      className={clsx(
                        "px-3 py-1.5 rounded-xl font-bold text-xs flex items-center space-x-1 transition active:scale-95 cursor-pointer shadow-xs",
                        isCopied
                          ? "bg-emerald-600 text-white"
                          : "bg-primary text-white hover:bg-primary-dark"
                      )}
                    >
                      {isCopied ? (
                        <>
                          <Check size={13} />
                          <span>Đã chép</span>
                        </>
                      ) : (
                        <>
                          <Copy size={13} />
                          <span>Sao chép</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Hướng dẫn sử dụng Voucher */}
        <div className="bg-blue-50/60 border border-blue-100 rounded-2xl p-3.5 space-y-1.5 text-xs text-slate-700">
          <div className="flex items-center space-x-1.5 text-primary font-bold">
            <Info size={15} />
            <span>Cách dùng mã ưu đãi tại EZ-Space:</span>
          </div>
          <ol className="list-decimal pl-4 space-y-1 text-[11px] text-slate-600 leading-relaxed">
            <li>Bấm <strong>Sao chép</strong> mã voucher bạn muốn dùng.</li>
            <li>Vào trang chủ, chọn bãi đỗ xe phù hợp và bấm <strong>Giữ chỗ</strong>.</li>
            <li>Tại bước thanh toán cọc, nhập mã voucher để được khấu trừ tự động.</li>
          </ol>
        </div>
      </main>

      {/* MODAL: CHI TIẾT ĐIỀU KHOẢN VOUCHER */}
      {selectedVoucher && (
        <div className="fixed inset-0 z-50 bg-slate-950/40 backdrop-blur-sm flex flex-col justify-end">
          <div className="bg-white rounded-t-[32px] p-5 shadow-2xl max-h-[85%] overflow-y-auto max-w-[430px] w-full mx-auto animate-in slide-in-from-bottom duration-300">
            <div className="w-12 h-1.5 bg-slate-200 rounded-full mx-auto mb-4" />

            <div className="flex items-center justify-between pb-3 mb-3 border-b border-slate-100">
              <div className="flex items-center space-x-2">
                <div className="w-8 h-8 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
                  <Tag size={16} />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">{selectedVoucher.title}</h3>
                  <p className="text-[10px] text-slate-400">Mã voucher: {selectedVoucher.code}</p>
                </div>
              </div>
              <button
                onClick={() => setSelectedVoucher(null)}
                className="w-8 h-8 rounded-full bg-slate-100 flex items-center justify-center text-slate-500 hover:bg-slate-200 cursor-pointer"
              >
                <X size={15} />
              </button>
            </div>

            <div className="space-y-3 text-xs text-slate-700">
              <div>
                <span className="font-bold text-slate-900 block mb-0.5">Mức giảm giá:</span>
                <p className="text-blue-600 font-extrabold text-sm">{selectedVoucher.discount}</p>
              </div>

              <div>
                <span className="font-bold text-slate-900 block mb-0.5">Mô tả chi tiết:</span>
                <p className="text-slate-600 text-[11px] leading-relaxed">{selectedVoucher.description}</p>
              </div>

              <div>
                <span className="font-bold text-slate-900 block mb-0.5">Phạm vi áp dụng:</span>
                <p className="text-slate-600 text-[11px]">{selectedVoucher.applicableLots}</p>
              </div>

              <div>
                <span className="font-bold text-slate-900 block mb-0.5">Hạn sử dụng:</span>
                <p className="text-slate-600 text-[11px]">{selectedVoucher.expiry}</p>
              </div>

              <div>
                <span className="font-bold text-slate-900 block mb-0.5">Điều kiện áp dụng:</span>
                <ul className="list-disc pl-4 text-[11px] text-slate-500 space-y-0.5">
                  <li>Mỗi tài khoản được áp dụng tối đa 1 lần / ngày.</li>
                  <li>Không áp dụng đồng thời với các chương trình khuyến mãi khác.</li>
                  <li>Voucher không có giá trị quy đổi thành tiền mặt.</li>
                </ul>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 mt-5">
              <button
                onClick={() => {
                  handleCopyCode(selectedVoucher.code);
                  setSelectedVoucher(null);
                }}
                className="py-2.5 px-3 rounded-xl border border-blue-500 text-blue-600 font-bold text-xs hover:bg-blue-50 active:scale-95 transition cursor-pointer text-center"
              >
                Sao chép mã
              </button>
              <Link
                href="/explore"
                onClick={() => setSelectedVoucher(null)}
                className="py-2.5 px-3 rounded-xl bg-primary text-white font-bold text-xs hover:bg-primary-dark active:scale-95 transition cursor-pointer text-center"
              >
                Đặt ô ngay
              </Link>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
