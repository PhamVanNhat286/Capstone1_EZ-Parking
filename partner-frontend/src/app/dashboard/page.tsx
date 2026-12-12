import type { Metadata } from "next";
import SqlPortal from "@/components/partner/SqlPortal";

export const metadata: Metadata = { title: "Hệ thống EZ-Space" };
export default function Page() { return <SqlPortal key="dashboard" view="dashboard" />; }
