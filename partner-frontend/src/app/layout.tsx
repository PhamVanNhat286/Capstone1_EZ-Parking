import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";
import SqlWorkspace from "@/components/partner/SqlWorkspace";

export const metadata: Metadata = {
  title: "Hệ thống EZ-Space",
  description: "Ứng dụng riêng dành cho đối tác EZ-Space.",
  icons: {
    icon: "/logo.png",
    apple: "/logo.png",
  },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="vi"><body><SqlWorkspace>{children}</SqlWorkspace></body></html>;
}
