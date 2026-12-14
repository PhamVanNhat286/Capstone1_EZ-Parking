import { Router } from "express";
import { getWallet, withdraw } from "../controllers/wallet.controller";
import { authenticateToken } from "../middlewares/auth.middleware";

const router = Router();

// Lấy số dư và lịch sử giao dịch ví
router.get("/", authenticateToken, getWallet);

// Rút tiền về tài khoản ngân hàng
router.post("/withdraw", authenticateToken, withdraw);

// Lối nạp tiền trực tiếp đã ngừng; ví chỉ được cộng sau khi VNPay xác nhận.
router.post("/topup", authenticateToken, (_req, res) => {
  res.status(410).json({ success: false, message: "Vui lòng nạp tiền qua VNPay." });
});

export default router;
