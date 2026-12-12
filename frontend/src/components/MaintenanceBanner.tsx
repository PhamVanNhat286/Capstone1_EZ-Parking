"use client";

import { useEffect, useState } from "react";
import { AlertTriangle } from "lucide-react";
import { getPlatformConfigApi } from "../lib/api";

export default function MaintenanceBanner() {
  const [maintenanceMode, setMaintenanceMode] = useState(false);

  useEffect(() => {
    let cancelled = false;

    const syncConfig = async () => {
      const cfg = await getPlatformConfigApi();
      if (!cancelled) {
        setMaintenanceMode(Boolean(cfg.maintenance_mode));
      }
    };

    syncConfig();
    const timer = window.setInterval(syncConfig, 15_000);

    const handleFocus = () => {
      syncConfig();
    };
    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        syncConfig();
      }
    };

    window.addEventListener("focus", handleFocus);
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
      window.removeEventListener("focus", handleFocus);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, []);

  if (!maintenanceMode) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="shrink-0 z-40 bg-amber-500 text-white px-3.5 py-2 flex items-start gap-2 shadow-sm border-b border-amber-600/30"
    >
      <AlertTriangle size={16} className="shrink-0 mt-0.5" />
      <div className="text-[11px] leading-snug font-semibold">
        <span className="font-extrabold">Hệ thống đang bảo trì</span> — Tạm ngưng nhận lượt đặt chỗ mới. Vé đã đặt vẫn check-in/ra bãi bình thường.
      </div>
    </div>
  );
}

