"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { clsx } from "clsx";
import { Ticket } from "lucide-react";

export default function BottomNav() {
  const pathname = usePathname();

  // Ẩn BottomNav trên các trang flow (có header back riêng)
  if (
    pathname.startsWith("/dang-nhap") ||
    pathname.startsWith("/admin") ||
    pathname.startsWith("/ve/") ||
    pathname.startsWith("/thanh-toan") ||
    pathname.startsWith("/chi-duong") ||
    pathname.startsWith("/bai") ||
    pathname.startsWith("/dat-cho") ||
    pathname.startsWith("/phuong-thuc-thanh-toan") ||
    pathname.startsWith("/xe-cua-toi") ||
    pathname.startsWith("/chinh-sach") ||
    pathname.startsWith("/rut-tien") ||
    pathname.startsWith("/chi-tiet-quy-tien")
  ) {
    return null;
  }

  const isExplore = pathname === "/kham-pha" || pathname === "/";
  const isTickets = pathname.startsWith("/lich-su");
  const isVeDangDo = pathname.startsWith("/ve-dang-do");
  const isProfile =
    pathname.startsWith("/ho-so") ||
    pathname.startsWith("/xe-cua-toi") ||
    pathname.startsWith("/uu-dai");

  return (
    <nav className="w-full bg-white/95 backdrop-blur-xl border-t border-slate-200/90 rounded-t-[20px] px-2 pt-2.5 pb-3 shadow-[0_-4px_18px_rgba(0,0,0,0.04)] shrink-0 z-40">
      <div className="grid grid-cols-4 items-center">
        {/* Tab 1: Khám phá */}
        <Link
          href="/kham-pha"
          className={clsx(
            "flex flex-col items-center justify-center gap-1 transition active:scale-95",
            isExplore ? "text-[#2563EB]" : "text-[#64748B] hover:text-slate-700"
          )}
        >
          <div className="w-6 h-6 flex items-center justify-center">
            <svg
              className="w-6 h-6"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.1"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <circle cx="12" cy="12" r="10" />
              <polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76" fill={isExplore ? "currentColor" : "none"} />
            </svg>
          </div>
          <span className={clsx("text-[11px] tracking-tight", isExplore ? "font-extrabold text-[#2563EB]" : "font-medium text-[#64748B]")}>
            Khám phá
          </span>
        </Link>

        {/* Tab 2: Vé và lịch sử */}
        <Link
          href="/lich-su"
          className={clsx(
            "flex flex-col items-center justify-center gap-1 transition active:scale-95",
            isTickets ? "text-[#2563EB]" : "text-[#64748B] hover:text-slate-700"
          )}
        >
          <div className="w-6 h-6 flex items-center justify-center">
            <svg
              className="w-6 h-6"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.9"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1Z" />
              <path d="M14 8H10.5a2 2 0 0 0 0 4h3a2 2 0 0 1 0 4H10" />
              <path d="M12 6v12" />
            </svg>
          </div>
          <span className={clsx("text-[11px] tracking-tight", isTickets ? "font-extrabold text-[#2563EB]" : "font-medium text-[#64748B]")}>
            Lịch sử đỗ xe
          </span>
        </Link>

        {/* Tab 3: Vé đang đỗ */}
        <Link
          href="/ve-dang-do"
          className={clsx(
            "flex flex-col items-center justify-center gap-1 transition active:scale-95",
            isVeDangDo ? "text-[#2563EB]" : "text-[#64748B] hover:text-slate-700"
          )}
        >
          <div className="w-6 h-6 flex items-center justify-center">
            <Ticket className="w-5 h-5" strokeWidth={isVeDangDo ? 2.4 : 1.9} />
          </div>
          <span className={clsx("text-[11px] tracking-tight", isVeDangDo ? "font-extrabold text-[#2563EB]" : "font-medium text-[#64748B]")}>
            Vé đang đỗ
          </span>
        </Link>

        {/* Tab 4: Hồ sơ */}
        <Link
          href="/ho-so"
          className={clsx(
            "flex flex-col items-center justify-center gap-1 transition active:scale-95",
            isProfile ? "text-[#2563EB]" : "text-[#64748B] hover:text-slate-700"
          )}
        >
          <div className="w-6 h-6 flex items-center justify-center">
            <svg
              className="w-6 h-6"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.9"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <circle cx="12" cy="7" r="4" fill={isProfile ? "currentColor" : "none"} />
              <path d="M5.5 21a6.5 6.5 0 0 1 13 0" />
            </svg>
          </div>
          <span className={clsx("text-[11px] tracking-tight", isProfile ? "font-extrabold text-[#2563EB]" : "font-medium text-[#64748B]")}>
            Hồ sơ
          </span>
        </Link>
      </div>

      {/* Native Home Indicator bar */}
      <div className="w-full flex justify-center items-center pt-2">
        <div className="w-28 h-1 rounded-full bg-slate-200" />
      </div>
    </nav>
  );
}
