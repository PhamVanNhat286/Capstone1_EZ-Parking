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
export const withdraw = async (req: AuthRequest, res: Response): Promise<void> => {
  const userId = req.user?.id;
  const amount = Number(req.body?.amount);
  const accountId = Number(req.body?.account_id);
  const requestId = String(req.body?.request_id || "");
  if (!userId) {
    res.status(401).json({ success: false, message: "Vui lòng đăng nhập để rút tiền." });
    return;
  }
  if (!Number.isSafeInteger(amount) || amount < 10000 || amount > 10000000) {
    res.status(400).json({ success: false, message: "Số tiền rút phải từ 10.000đ đến 10.000.000đ." });
    return;
  }
  if (!Number.isSafeInteger(accountId) || accountId <= 0 ||
      !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(requestId)) {
    res.status(400).json({ success: false, message: "Thông tin yêu cầu rút tiền không hợp lệ." });
    return;
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    // Khóa ví để hai lần gửi liên tiếp không thể cùng dùng một số dư.
    const wallet = await client.query("SELECT wallet_balance FROM users WHERE id=$1 FOR UPDATE", [userId]);
    if (!wallet.rowCount) {
      await client.query("ROLLBACK");
      res.status(404).json({ success: false, message: "Không tìm thấy ví của bạn." });
      return;
    }
    const account = await client.query(
      "SELECT bank_name, account_number, account_name FROM user_bank_accounts WHERE id=$1 AND user_id=$2 AND type='banking'",
      [accountId, userId]
    );
    if (!account.rowCount) {
      await client.query("ROLLBACK");
      res.status(400).json({ success: false, message: "Vui lòng chọn tài khoản ngân hàng đã liên kết." });
      return;
    }
    const destination = account.rows[0];
    const existing = await client.query(
      "SELECT id, amount, account_number, status FROM wallet_transactions WHERE user_id=$1 AND request_id=$2 LIMIT 1",
      [userId, requestId]
    );
    if (existing.rowCount) {
      await client.query("ROLLBACK");
      const tx = existing.rows[0];
      if (Number(tx.amount) !== -amount || tx.account_number !== destination.account_number) {
        res.status(409).json({ success: false, message: "Yêu cầu rút tiền không khớp với lần gửi trước." });
        return;
      }
      res.json({ success: true, message: "Rút tiền thành công.", data: {
        withdrawn_amount: amount,
        remaining_balance: Number(wallet.rows[0].wallet_balance),
        transaction: tx,
      } });
      return;
    }
    if (Number(wallet.rows[0].wallet_balance) < amount) {
      await client.query("ROLLBACK");
      res.status(400).json({ success: false, message: "Số dư ví không đủ để thực hiện yêu cầu rút tiền." });
      return;
    }

    const updated = await client.query(
      "UPDATE users SET wallet_balance=wallet_balance-$1, updated_at=NOW() WHERE id=$2 RETURNING wallet_balance",
      [amount, userId]
    );
    const transaction = await client.query(
      `INSERT INTO wallet_transactions
        (user_id, amount, type, status, description, bank_name, account_number, account_name, request_id)
       VALUES ($1, $2, 'WITHDRAW', 'success', $3, $4, $5, $6, $7)
       RETURNING id, amount, type, status, bank_name, account_number, account_name, created_at`,
      [userId, -amount, `Rút tiền về ${destination.bank_name}`, destination.bank_name,
        destination.account_number, destination.account_name, requestId]
    );
    await client.query("COMMIT");
    res.json({ success: true, message: "Rút tiền thành công.", data: {
      withdrawn_amount: amount,
      remaining_balance: Number(updated.rows[0].wallet_balance),
      transaction: transaction.rows[0],
    } });
  } catch (error) {
    await client.query("ROLLBACK");
    console.error("[Wallet] Lỗi khi ghi nhận rút tiền:", error);
    res.status(500).json({ success: false, message: "Không thể gửi yêu cầu rút tiền. Số dư chưa thay đổi." });
  } finally {
    client.release();
  }
};
