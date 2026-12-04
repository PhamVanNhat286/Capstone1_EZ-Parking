import { Response } from "express";
import { pool, query } from "../config/db";
import { AuthRequest } from "../middlewares/auth.middleware";

/**
 * Lấy thông tin số dư ví EZ-Space và lịch sử biến động số dư
 * GET /api/wallet
 */
export const getWallet = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const userId = req.user?.id;
    if (!userId) {
      res.status(401).json({ success: false, message: "Yêu cầu đăng nhập" });
      return;
    }

    // Lấy số dư ví từ bảng users
    const userRes = await query("SELECT id, full_name, email, wallet_balance FROM users WHERE id = $1", [userId]);
    if (userRes.rows.length === 0) {
      res.status(404).json({ success: false, message: "Không tìm thấy người dùng" });
      return;
    }

    const balance = Number(userRes.rows[0].wallet_balance || 0);

    // Lấy 50 giao dịch gần nhất
    const txRes = await query(
      `SELECT id, amount, type, status, description, bank_name, account_number, account_name, created_at
       FROM wallet_transactions
       WHERE user_id = $1
       ORDER BY created_at DESC
       LIMIT 50`,
      [userId]
    );

    res.json({
      success: true,
      data: {
        balance,
        transactions: txRes.rows.map((row) => ({
          id: row.id,
          amount: Number(row.amount),
          type: row.type,
          status: row.status,
          description: row.description,
          bank_name: row.bank_name,
          account_number: row.account_number,
          account_name: row.account_name,
          created_at: row.created_at,
        })),
      },
    });
  } catch (error) {
    console.error("[Wallet] Lỗi khi lấy thông tin ví:", error);
    res.status(500).json({ success: false, message: "Lỗi máy chủ khi tải thông tin ví" });
  }
};

/**
 * Rút tiền từ ví EZ-Space về tài khoản ngân hàng đã liên kết
 * POST /api/wallet/withdraw
 */
export const withdraw = async (_req: AuthRequest, res: Response): Promise<void> => {
  res.status(501).json({
    success: false,
    message: "Chức năng rút về ngân hàng chưa được kết nối. Chưa trừ tiền trong ví.",
  });
};
