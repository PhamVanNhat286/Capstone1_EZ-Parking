import type { PoolClient } from "pg";
import { parkingCharge } from "../config/booking-policy";
import { parkingFeeForHours } from "../config/parking-pricing";
import type { PlatformConfig } from "../config/platform-config";

export interface CheckoutReservationRow {
  id: number;
  user_id: number;
  parking_lot_id: number;
  slot_id: number;
  status: string;
  deposit_amount: string | number | null;
  hourly_rate: string | number | null;
  voucher_code?: string | null;
  discount_amount?: string | number | null;
  start_time: string | Date;
  expected_end_time: string | Date;
  slot_code: string;
  lot_name: string;
  license_plate: string | null;
  vehicle_name: string | null;
  customer_name: string | null;
  session_id: number | null;
  check_in_at: string | Date;
}

export interface CheckoutSummary {
  reservation_id: number;
  user_id: number;
  parking_lot_id: number;
  slot_id: number;
  slot_code: string;
  lot_name: string;
  vehicle_plate: string | null;
  vehicle_name: string | null;
  customer_name: string | null;
  check_in_at: Date;
  check_out_at: Date;
  expected_end_time: Date;
  duration_minutes: number;
  duration_text: string;
  booked_hours: number;
  booked_fee: number;
  voucher_code: string | null;
  discount_amount: number;
  overdue_minutes: number;
  overdue_blocks: number;
  overdue_hours: number;
  penalty_block_minutes: number;
  penalty_per_block: number;
  overdue_fee: number;
  billable_hours: number;
  hourly_rate: number;
  deposit_amount: number;
  total_amount: number;
  additional_fee: number;
  refund_fee: number;
}

export function calculateCheckoutSummary(
  r: CheckoutReservationRow,
  checkOutTime: Date,
  config: Pick<PlatformConfig, "overdue_penalty_block_minutes" | "overdue_penalty_per_block">,
): CheckoutSummary {
  const checkInTime = new Date(r.check_in_at);
  const startTime = new Date(r.start_time);
  const expectedEndTime = new Date(r.expected_end_time);
  const diffMs = Math.max(0, checkOutTime.getTime() - checkInTime.getTime());
  const totalMinutes = Math.max(1, Math.ceil(diffMs / 60_000));

  const hourlyRate = r.hourly_rate !== null && r.hourly_rate !== undefined ? Number(r.hourly_rate) : 20000;
  const charge = parkingCharge(
    startTime,
    expectedEndTime,
    checkOutTime,
    hourlyRate,
    config.overdue_penalty_per_block,
    config.overdue_penalty_block_minutes,
  );
  const lotIdNum = Number(r.parking_lot_id);
  const rawBookedFee =
    lotIdNum <= 3
      ? parkingFeeForHours(lotIdNum, startTime, charge.bookedHours, hourlyRate)
      : charge.bookedHours * hourlyRate;
  const discountAmount = Math.min(rawBookedFee, Math.max(0, Math.round(Number(r.discount_amount || 0))));
  const bookedFee = Math.max(0, rawBookedFee - discountAmount);
  const overdueFee = charge.overdueFee;
  const totalParkingFee = bookedFee + overdueFee;
  const depositPaid = Number(r.deposit_amount ?? 50000);
  const diffAmount = totalParkingFee - depositPaid;
  const additionalFee = Math.max(0, diffAmount);
  const refundFee = Math.max(0, -diffAmount);

  const hoursText = Math.floor(totalMinutes / 60);
  const minsText = totalMinutes % 60;
  const durationText =
    hoursText > 0
      ? `${hoursText} giờ ${minsText > 0 ? `${minsText} phút` : ""}`.trim()
      : `${minsText} phút`;

  return {
    reservation_id: Number(r.id),
    user_id: Number(r.user_id),
    parking_lot_id: Number(r.parking_lot_id),
    slot_id: Number(r.slot_id),
    slot_code: r.slot_code,
    lot_name: r.lot_name,
    vehicle_plate: r.license_plate,
    vehicle_name: r.vehicle_name,
    customer_name: r.customer_name,
    check_in_at: checkInTime,
    check_out_at: checkOutTime,
    expected_end_time: expectedEndTime,
    duration_minutes: totalMinutes,
    duration_text: durationText,
    booked_hours: charge.bookedHours,
    booked_fee: bookedFee,
    voucher_code: r.voucher_code ? String(r.voucher_code) : null,
    discount_amount: discountAmount,
    overdue_minutes: charge.overdueMinutes,
    overdue_blocks: charge.overdueBlocks,
    overdue_hours: charge.overdueHours,
    penalty_block_minutes: charge.penaltyBlockMinutes,
    penalty_per_block: charge.penaltyPerBlock,
    overdue_fee: overdueFee,
    billable_hours: charge.billableHours,
    hourly_rate: hourlyRate,
    deposit_amount: depositPaid,
    total_amount: totalParkingFee,
    additional_fee: additionalFee,
    refund_fee: refundFee,
  };
}

export async function finalizeCheckout(
  client: PoolClient,
  reservationId: number,
  options: {
    totalParkingFee: number;
    additionalFee: number;
    refundFee?: number;
    overdueFee?: number;
    overdueMinutes?: number;
    provider?: "bank" | "wallet" | "card";
    transactionRef?: string;
    guardId?: string | number | null;
  },
): Promise<"success" | "already_completed" | "invalid_status"> {
  const found = await client.query(
    `SELECT r.id, r.user_id, r.parking_lot_id, r.slot_id, r.status, ps.id AS session_id
     FROM reservations r
     LEFT JOIN parking_sessions ps ON ps.reservation_id = r.id
     WHERE r.id = $1
     FOR UPDATE OF r`,
    [reservationId],
  );
  const row = found.rows[0];
  if (!row) return "invalid_status";
  if (row.status === "completed") return "already_completed";
  if (row.status !== "entered") return "invalid_status";

  await client.query("SELECT id FROM slots WHERE id = $1 FOR UPDATE", [row.slot_id]);

  // 1. Giải phóng ô đỗ về 'available' (chỉ khi ô đang 'occupied' và không có lượt 'entered' khác)
  await client.query(
    `UPDATE slots
     SET status = 'available', updated_at = NOW()
     WHERE id = $1
       AND status = 'occupied'
       AND NOT EXISTS (
         SELECT 1 FROM reservations other
         WHERE other.slot_id = $1 AND other.id <> $2 AND other.status = 'entered'
       )`,
    [row.slot_id, reservationId],
  );

  // Vô hiệu hóa các mã QR ra bãi pending cũ của đơn này (tránh thanh toán lặp)
  await client.query(
    `UPDATE bank_payment_attempts
     SET expires_at = LEAST(expires_at, NOW())
     WHERE booking_id = $1 AND purpose = 'checkout' AND status = 'pending'`,
    [`EZ-${reservationId}`],
  );

  // 2. Chuyển trạng thái reservation sang 'completed'
  await client.query(
    `UPDATE reservations
     SET status = 'completed', total_amount = $1, updated_at = NOW()
     WHERE id = $2`,
    [options.totalParkingFee, reservationId],
  );

  // 3. Cập nhật parking_sessions
  if (row.session_id) {
    await client.query(
      `UPDATE parking_sessions
       SET check_out_at = NOW(),
           checked_out_by = COALESCE($1, checked_out_by),
           final_amount = $2,
           status = 'completed',
           updated_at = NOW()
       WHERE id = $3`,
      [options.guardId ?? null, options.totalParkingFee, row.session_id],
    );
  }

  // 4. Ghi nhận giao dịch thanh toán cuối nếu có thu thêm
  if (options.additionalFee > 0) {
    const provider = options.provider || "bank";
    const ref = options.transactionRef || `TX-FINAL-${reservationId}-${Date.now()}`;
    await client.query(
      `INSERT INTO payments (reservation_id, provider, transaction_ref, payment_type, amount, status, paid_at)
       VALUES ($1, $2, $3, 'final', $4, 'success', NOW())`,
      [reservationId, provider, ref, options.additionalFee],
    );
  }

  // 4b. Tự động hoàn phần tiền cọc dư về Ví EZ-Space nếu tổng phí thực tế < tiền cọc
  const refundFee = Math.max(0, Math.round(Number(options.refundFee || 0)));
  if (refundFee > 0) {
    await client.query(
      `UPDATE users SET wallet_balance = COALESCE(wallet_balance, 0) + $1, updated_at = NOW() WHERE id = $2`,
      [refundFee, row.user_id],
    );
    await client.query(
      `INSERT INTO wallet_transactions (user_id, amount, type, status, description)
       VALUES ($1, $2, 'REFUND', 'success', $3)`,
      [row.user_id, refundFee, `Hoàn tiền cọc dư sau khi ra bãi đơn #${reservationId}`],
    );
    await client.query(
      `INSERT INTO payments (reservation_id, provider, transaction_ref, payment_type, amount, status, paid_at)
       VALUES ($1, 'wallet', $2, 'refund', $3, 'refunded', NOW())`,
      [reservationId, `REFUND-EXCESS-${reservationId}-${Date.now()}`, refundFee],
    );
  }

  // 5. Ghi audit_logs
  const noteParts = [`Hoàn tất ra bãi đơn #${reservationId}, tổng phí ${options.totalParkingFee.toLocaleString("vi-VN")}đ`];
  if (options.overdueFee && options.overdueFee > 0) {
    noteParts.push(`phạt quá giờ ${options.overdueMinutes || 0}p: ${options.overdueFee.toLocaleString("vi-VN")}đ`);
  }
  if (options.additionalFee > 0) {
    noteParts.push(`thu thêm ${options.additionalFee.toLocaleString("vi-VN")}đ (${options.provider || "bank"})`);
  }
  if (refundFee > 0) {
    noteParts.push(`hoàn cọc dư ${refundFee.toLocaleString("vi-VN")}đ vào Ví`);
  }
  await client.query(
    `INSERT INTO audit_logs (user_id, parking_lot_id, action, entity_type, entity_id, note)
     VALUES ($1, $2, 'CHECKOUT_COMPLETED', 'reservation', $3, $4)`,
    [row.user_id, row.parking_lot_id, reservationId, noteParts.join(" · ").slice(0, 255)],
  );

  return "success";
}
