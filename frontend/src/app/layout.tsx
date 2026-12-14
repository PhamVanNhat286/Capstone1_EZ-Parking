import type { Metadata } from "next";
import "./globals.css";
import BottomNav from "../components/layout/BottomNav";
import ToastContainer from "../components/ui/Toast";
import AuthGuard from "../components/layout/AuthGuard";
import BookingReminders from "../components/BookingReminders";
import MaintenanceBanner from "../components/MaintenanceBanner";

export const metadata: Metadata = {
  title: "EZ-Space Smart Parking",
  description: "Tìm kiếm và đặt chỗ đỗ xe dễ dàng",
  icons: {
    icon: "/logo.png",
    apple: "/logo.png",
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="vi">
      <body className="h-[100dvh] bg-slate-50 font-sans flex items-start justify-center overflow-hidden">
        <ToastContainer />
        <BookingReminders />
        <AuthGuard>
          <main className="w-full max-w-[430px] h-[100dvh] flex flex-col bg-white shadow-xl overflow-hidden relative">
            <MaintenanceBanner />
            <div className="flex-1 min-h-0 overflow-y-auto">
              {children}
            </div>
            <BottomNav />
          </main>
        </AuthGuard>
      </body>
    </html>
  );
}
