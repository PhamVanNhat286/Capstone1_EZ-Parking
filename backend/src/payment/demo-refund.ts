import type { PoolClient } from "pg";

type DemoRefund = {
  reservationId: number;
  userId: number;
  amount: number;
  provider: string;
  description: string;
};

// Chỉ cộng số dư mô phỏng trong ứng dụng. Không gọi API chuyển tiền ngân hàng.
export async function creditDemoRefund(client: PoolClient, refund: DemoRefund): Promise<number> {
  const balance = await client.query(
    "UPDATE users SET wallet_balance = wallet_balance + $1, updated_at = NOW() WHERE id = $2 RETURNING wallet_balance",
    [refund.amount, refund.userId]
  );
  if (!balance.rowCount) throw new Error("Không tìm thấy tài khoản nhận hoàn cọc demo");

  await client.query(
    `INSERT INTO wallet_transactions (user_id, amount, type, status, description)
     VALUES ($1, $2, 'REFUND', 'success', $3)`,
    [refund.userId, refund.amount, refund.description]
  );
  await client.query(
    `INSERT INTO payments (reservation_id, provider, transaction_ref, payment_type, amount, status, paid_at)
     VALUES ($1, $2, $3, 'refund', $4, 'refunded', NOW())`,
    [refund.reservationId, refund.provider, `DEMO-REFUND-${refund.reservationId}`, refund.amount]
  );
  return Number(balance.rows[0].wallet_balance);
}
