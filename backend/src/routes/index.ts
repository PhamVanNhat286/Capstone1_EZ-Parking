import { Router } from "express";
import { query } from "../config/db";
import { loadPlatformConfig } from "../config/platform-config";
import { getWorkerStatus } from "../services/expiration.worker";
import lotRoutes from "./lot.routes";
import authRoutes from "./auth.routes";
import vehicleRoutes from "./vehicle.routes";
import reservationRoutes from "./reservation.routes";
import kioskRoutes from "../kiosk/kiosk.routes";
import cronRoutes from "./cron.routes";
import chatRoutes from "./chat.routes";
import refundRoutes from "./refund.routes";
import walletRoutes from "./wallet.routes";
import bankAccountRoutes from "./bank-account.routes";
import partnerRoutes from "../partner/partner.routes";

const router = Router();

router.get("/health", async (_req, res) => {
  const startedAt = Date.now();
  let dbConnected = false;
  let dbLatencyMs: number | null = null;
  let dbError: string | undefined;

  try {
    await query("SELECT 1;");
    dbConnected = true;
    dbLatencyMs = Date.now() - startedAt;
  } catch (err: any) {
    dbError = err?.message || "Database connection failed";
  }

  const worker = getWorkerStatus();
  const isHealthy = dbConnected;

  res.status(isHealthy ? 200 : 503).json({
    status: isHealthy ? "ok" : "degraded",
    timestamp: new Date().toISOString(),
    database: {
      status: dbConnected ? "connected" : "disconnected",
      latency_ms: dbLatencyMs,
      ...(dbError ? { error: dbError } : {}),
    },
    worker,
  });
});

router.get("/platform-config", async (_req, res) => {
  const data = await loadPlatformConfig();
  res.json({ success: true, data });
});

router.use("/auth", authRoutes);
router.use("/lots", lotRoutes);
router.use("/vehicles", vehicleRoutes);
router.use("/reservations", reservationRoutes);
router.use("/kiosk", kioskRoutes);
router.use("/cron", cronRoutes);
router.use("/chat", chatRoutes);
router.use("/refunds", refundRoutes);
router.use("/wallet", walletRoutes);
router.use("/bank-accounts", bankAccountRoutes);
router.use("/partner", partnerRoutes);

export default router;
