import { Router } from "express";
import {
  holdSpot,
  releaseSpot,
  cancelReservation,
  getActiveReservation,
  getMyReservations,
  getReservationById,
  payDeposit,
  applyVoucher,
  getCheckoutQuote,
  payCheckoutWallet,
} from "../controllers/reservation.controller";
import { authenticateToken } from "../middlewares/auth.middleware";
import { getRelocationOptions, requestOccupiedSlotRefund, switchReservationSlot } from "../controllers/relocation.controller";

const router = Router();

// Lấy danh sách lịch sử đặt chỗ của tài xế
router.get("/", authenticateToken, getMyReservations);

// Lấy lượt giữ chỗ đang hoạt động
router.get("/active", authenticateToken, getActiveReservation);

// Lấy chi tiết đơn đặt chỗ & mã vé QR (bắt buộc đăng nhập + kiểm tra quyền sở hữu)
router.get("/:id", authenticateToken, getReservationById);

// Giữ chỗ (Atomic Update chống trùng)
router.post("/hold", authenticateToken, holdSpot);

// Hủy giữ chỗ / giải phóng ô
router.post("/:id/release", authenticateToken, releaseSpot);

// Hủy đặt chỗ (hoàn tiền cọc vào Ví EZ-Space nếu đã trả cọc)
router.post("/:id/cancel", authenticateToken, cancelReservation);

// Xác nhận thanh toán cọc thành công (Ví EZ-Space, VNPay, Ngân hàng)
router.post("/:id/pay-deposit", authenticateToken, payDeposit);

// Kiểm tra và lưu mã ưu đãi vào đơn giữ chỗ
router.post("/:id/apply-voucher", authenticateToken, applyVoucher);

// Tính phí ra bãi + phạt quá giờ theo block 5 phút
router.get("/:id/checkout-quote", authenticateToken, getCheckoutQuote);

// Thanh toán phí ra bãi & phạt quá giờ bằng Ví EZ-Space
router.post("/:id/pay-checkout-wallet", authenticateToken, payCheckoutWallet);

router.get("/:id/relocation-options", authenticateToken, getRelocationOptions);
router.post("/:id/switch-slot", authenticateToken, switchReservationSlot);
router.post("/:id/refund-request", authenticateToken, requestOccupiedSlotRefund);

export default router;
