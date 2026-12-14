import { Request, Response } from "express";
import { pool, query } from "../config/db";
import { AuthRequest } from "../middlewares/auth.middleware";
import { arrivalDeadline, bookedHoursBetween } from "../config/booking-policy";
import { loadPlatformConfig } from "../config/platform-config";
import { parkingFeeForHours, parkingHourlyRate } from "../config/parking-pricing";
import { calculateVoucherDiscount, checkVoucherEligibility, findVoucherByCode } from "../config/vouchers";
import { creditDemoRefund } from "../payment/demo-refund";
import { calculateCheckoutSummary, finalizeCheckout } from "../payment/checkout";
import { getActiveCheckoutBankAttempt } from "../payment/bank";

const SLUG_TO_ID: Record<string, number> = {
  "hai-chau-a": 1,
  "cau-rong": 2,
  "san-bay-t1": 3,
};

const resolveLotId = (rawId: string | number | undefined): number => {
  const str = String(rawId || "").toLowerCase();
  if (SLUG_TO_ID[str]) return SLUG_TO_ID[str];
  const num = parseInt(str, 10);
  return isNaN(num) ? 1 : num;
};

// POST /api/reservations/hold - Giữ ô đỗ chống trùng đặt chỗ (Atomic Update)
export const holdSpot = async (req: AuthRequest, res: Response): Promise<void> => {
  const userId = req.user?.id;
  if (!userId) {
    res.status(401).json({ success: false, message: "Vui lòng đăng nhập để đặt chỗ." });
    return;
  }
  const platformConfig = await loadPlatformConfig();
  if (platformConfig.maintenance_mode) {
    res.status(503).json({
      success: false,
      code: "MAINTENANCE_MODE",
      message: "Hệ thống đang bảo trì, tạm ngưng nhận lượt đặt chỗ mới. Vui lòng quay lại sau.",
    });
    return;
  }
  const client = await pool.connect();
  try {
    const {
      parking_lot_id,
      slot_id,
      vehicle_id,
      estimated_hours = 2,
      start_time,
      expected_end_time,
    } = req.body;

    const lotId = resolveLotId(parking_lot_id);
    const selectedVehicleId = Number(vehicle_id);
    if (!Number.isSafeInteger(selectedVehicleId) || selectedVehicleId <= 0) {
      res.status(400).json({ success: false, message: "Vui lòng chọn một xe thuộc tài khoản của bạn." });
      return;
    }
    const sTime = start_time ? new Date(start_time) : new Date();
    const eTime = expected_end_time
      ? new Date(expected_end_time)
      : new Date(sTime.getTime() + Number(estimated_hours) * 3600_000);
    const durationMs = eTime.getTime() - sTime.getTime();
    if (!Number.isFinite(sTime.getTime()) || !Number.isFinite(eTime.getTime()) ||
        sTime.getTime() < Date.now() - 60_000 ||
        sTime.getTime() > Date.now() + 30 * 24 * 3600_000 ||
        durationMs <= 0) {
      res.status(400).json({ success: false, message: "Giờ vào phải trong 30 ngày tới và giờ ra phải sau giờ vào." });
      return;
    }
    if (durationMs < 3600_000) {
      res.status(400).json({ success: false, message: "Thời gian đặt tối thiểu 1 giờ." });
      return;
    }
    const billableHours = Math.ceil(durationMs / 3600_000);

    // Xác định slot ID chính xác (cho phép truyền cả id dạng số hoặc code ví dụ "A-01")
    let targetSlotId: number | null = null;
    let targetSlotCode: string = "";

    if (typeof slot_id === "number" || /^\d+$/.test(String(slot_id))) {
      targetSlotId = Number(slot_id);
    } else {
      const findSlotRes = await client.query(
        "SELECT id, code FROM slots WHERE parking_lot_id = $1 AND code = $2 LIMIT 1",
        [lotId, String(slot_id)]
      );
      if (findSlotRes.rows.length > 0) {
        targetSlotId = Number(findSlotRes.rows[0].id);
        targetSlotCode = findSlotRes.rows[0].code;
      }
    }

    if (!targetSlotId) {
      res.status(404).json({
        success: false,
        code: "SLOT_NOT_FOUND",
        message: "Không tìm thấy thông tin ô đỗ chỉ định.",
      });
      return;
    }

    // Bắt đầu Database Transaction
    await client.query("BEGIN");

    // Khóa xe trước khi kiểm tra lịch. Hai yêu cầu giữ hai ô khác nhau cho cùng
    // một xe sẽ được xử lý lần lượt, nên không thể cùng vượt qua bước kiểm tra.
    const vehicleRes = await client.query(
      "SELECT id FROM vehicles WHERE id=$1 AND user_id=$2 FOR UPDATE",
      [selectedVehicleId, userId]
    );
    if (!vehicleRes.rowCount) {
      await client.query("ROLLBACK");
      res.status(400).json({ success: false, message: "Xe không thuộc tài khoản của bạn. Vui lòng chọn lại xe." });
      return;
    }

    const vehicleOverlap = await client.query(`
      SELECT id FROM reservations
      WHERE vehicle_id=$1 AND status IN ('holding', 'paid', 'entered')
        AND (status <> 'holding' OR hold_expires_at > NOW())
        AND (status = 'entered' OR (start_time < $3::timestamptz AND expected_end_time > $2::timestamptz))
      LIMIT 1
    `, [selectedVehicleId, sTime, eTime]);
    if (vehicleOverlap.rowCount) {
      await client.query("ROLLBACK");
      res.status(409).json({
        success: false,
        code: "VEHICLE_TIME_CONFLICT",
        message: "Xe này đã có lịch đỗ trong khoảng giờ đã chọn. Vui lòng chọn giờ khác hoặc xe khác.",
      });
      return;
    }

    const lotCheck = await client.query(
      "SELECT id FROM parking_lots WHERE id = $1 AND status = 'active' LIMIT 1",
      [lotId]
    );
    if (!lotCheck.rowCount) {
      await client.query("ROLLBACK");
      res.status(400).json({
        success: false,
        code: "LOT_INACTIVE",
        message: "Bãi đỗ xe không tồn tại hoặc đang tạm ngưng hoạt động.",
      });
      return;
    }

    // Khóa dòng ô đỗ trước khi kiểm tra khoảng thời gian để hai khách không thể đặt trùng.
    const slotRes = await client.query(
      "SELECT id, code, slot_type, status FROM slots WHERE id=$1 AND parking_lot_id=$2 AND is_active=TRUE FOR UPDATE",
      [targetSlotId, lotId]
    );
    const slot = slotRes.rows[0];
    if (!slot || slot.status === "unavailable") {
      await client.query("ROLLBACK");
      res.status(409).json({
        success: false,
        code: "SPOT_ALREADY_TAKEN",
        message: `Ô ${slot?.code || slot_id} hiện không khả dụng. Vui lòng chọn ô khác!`,
        data: { slot_id: targetSlotId, code: slot?.code || slot_id, currentStatus: slot?.status || "unknown" },
      });
      return;
    }
    const overlap = await client.query(`
      SELECT id FROM reservations
      WHERE slot_id=$1 AND status IN ('holding', 'paid', 'entered')
        AND start_time < $3::timestamptz
        AND (
          CASE
            WHEN status = 'entered' THEN GREATEST(expected_end_time, NOW())
            ELSE expected_end_time
          END
        ) > $2::timestamptz
        AND (status <> 'holding' OR hold_expires_at > NOW())
      LIMIT 1
    `, [targetSlotId, sTime, eTime]);
    const activePhysicalReservation = slot.status === "occupied" ? await client.query(`
      SELECT id FROM reservations WHERE slot_id=$1 AND status IN ('holding', 'paid', 'entered')
        AND (status <> 'holding' OR hold_expires_at > NOW()) LIMIT 1
    `, [targetSlotId]) : null;
    if (overlap.rowCount || (slot.status === "occupied" && !activePhysicalReservation?.rowCount)) {
      await client.query("ROLLBACK");
      res.status(409).json({
        success: false,
        code: "SPOT_ALREADY_TAKEN",
        message: `Ô ${slot.code} không còn trống trong khoảng ngày giờ đã chọn. Vui lòng chọn ô khác!`,
        data: { slot_id: targetSlotId, code: slot.code, currentStatus: slot.status },
      });
      return;
    }
    // Giữ trạng thái vật lý chỉ khi ô hiện trống (hoặc holding hết hạn); không ghi đè xe đang đỗ.
    if (sTime.getTime() <= Date.now() && (slot.status === "available" || slot.status === "holding")) {
      await client.query("UPDATE slots SET status='holding', updated_at=NOW() WHERE id=$1 AND status IN ('available', 'holding')", [targetSlotId]);
    }
    const updatedSlot = slot;

    // Lấy giá theo giờ của bãi xe
    const priceRes = await client.query(
      "SELECT hourly_rate FROM pricing_rules WHERE parking_lot_id = $1 ORDER BY id ASC LIMIT 1",
      [lotId]
    );
    const baseRate = priceRes.rows[0]?.hourly_rate !== undefined ? Number(priceRes.rows[0].hourly_rate) : 20000;
    const hourlyRate = parkingHourlyRate(lotId, sTime, baseRate);
    const depositAmount = platformConfig.deposit_amount;

    // Luôn dùng hold_timeout_minutes từ cấu hình nền tảng (không cho client tự kéo dài thời gian khóa ô)
    const holdSeconds = Math.max(60, Math.round(platformConfig.hold_timeout_minutes * 60));
    const holdExpiresAt = new Date(Date.now() + holdSeconds * 1000);

    // Tạo bản ghi đặt chỗ trong bảng reservations
    const insertSql = `
      INSERT INTO reservations (
        user_id, parking_lot_id, slot_id, vehicle_id,
        start_time, expected_end_time, status,
        hold_expires_at, hourly_rate, deposit_amount
      ) VALUES (
        $1, $2, $3, $4,
        $5, $6, 'holding',
        $7, $8, $9
      )
      RETURNING id, start_time, expected_end_time, status, hold_expires_at, deposit_amount, created_at;
    `;

    const insertRes = await client.query(insertSql, [
      userId,
      lotId,
      targetSlotId,
      selectedVehicleId,
      sTime,
      eTime,
      holdExpiresAt,
      hourlyRate,
      depositAmount,
    ]);

    // Ghi audit log
    await client.query(`
      INSERT INTO audit_logs (user_id, parking_lot_id, action, entity_type, entity_id, note)
      VALUES ($1, $2, 'HOLD_SPOT', 'reservation', $3, $4)
    `, [userId, lotId, insertRes.rows[0].id, `Giữ chỗ thành công ô ${updatedSlot.code}`]);

    await client.query("COMMIT");

    res.status(201).json({
      success: true,
      message: "Giữ chỗ thành công! Vui lòng hoàn tất thanh toán cọc trước khi hết hạn.",
      data: {
        reservation_id: insertRes.rows[0].id,
        parking_lot_id: lotId,
        slot_id: targetSlotId,
        slot_code: updatedSlot.code,
        slot_type: updatedSlot.slot_type,
        status: "holding",
        hold_expires_at: insertRes.rows[0].hold_expires_at,
        deposit_amount: Number(insertRes.rows[0].deposit_amount),
        hourly_rate: hourlyRate,
        estimated_hours: billableHours,
        hold_timeout_minutes: platformConfig.hold_timeout_minutes,
        arrival_timeout_minutes: platformConfig.arrival_timeout_minutes,
        start_time: insertRes.rows[0].start_time,
        expected_end_time: insertRes.rows[0].expected_end_time,
      },
    });
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    console.error("Lỗi khi giữ ô đỗ:", error);
    res.status(500).json({
      success: false,
      message: "Lỗi máy chủ khi xử lý giữ chỗ",
    });
  } finally {
    client.release();
  }
};

// POST /api/reservations/:id/cancel - Hủy vé và cộng cọc mô phỏng vào ví ứng dụng
export const cancelReservation = async (req: AuthRequest, res: Response): Promise<void> => {
  const client = await pool.connect();
  try {
    const rawId = String(req.params.id).replace(/^[eE][zZ]-/, "");
    const reservationId = parseInt(rawId, 10);
    if (isNaN(reservationId)) {
      res.status(404).json({ success: false, message: "Mã đơn đặt chỗ không hợp lệ" });
      return;
    }
    const userId = req.user?.id;

    await client.query("BEGIN");

    const resRes = await client.query(
      `SELECT r.*, s.code AS slot_code, l.name AS lot_name 
       FROM reservations r
       JOIN slots s ON s.id = r.slot_id
       JOIN parking_lots l ON l.id = r.parking_lot_id
       WHERE r.id = $1 FOR UPDATE OF r`,
      [reservationId]
    );

    if (resRes.rows.length === 0) {
      await client.query("ROLLBACK");
      res.status(404).json({ success: false, message: "Không tìm thấy đơn đặt chỗ" });
      return;
    }

    const reservation = resRes.rows[0];

    // Chỉ chủ đơn hoặc admin mới được hủy (nếu có userId)
    if (!userId || Number(userId) !== Number(reservation.user_id)) {
      await client.query("ROLLBACK");
      res.status(403).json({ success: false, message: "Bạn không có quyền hủy đơn đặt chỗ này" });
      return;
    }

    // Nếu xe đã vào bãi (entered) hoặc đã hoàn thành (completed) -> Không thể hủy
    if (reservation.status === "entered" || reservation.status === "completed") {
      await client.query("ROLLBACK");
      res.status(400).json({ success: false, message: "Xe đã vào bãi hoặc đã hoàn thành lượt đỗ, không thể hủy đơn." });
      return;
    }

    if (reservation.status === "cancelled" || reservation.status === "forfeited" || reservation.status === "refunded") {
      await client.query("ROLLBACK");
      res.status(400).json({ success: false, message: `Đơn đặt chỗ đã ở trạng thái '${reservation.status}', không thể hủy lại.` });
      return;
    }

    const now = new Date();
    const platformConfig = await loadPlatformConfig(client);
    const fallbackDepositAmount = Number(reservation.deposit_amount || platformConfig.deposit_amount);

    // TRƯỜNG HỢP 1: Đang giữ chỗ (chưa trả cọc)
    if (reservation.status === "holding") {
      await client.query(
        "UPDATE reservations SET status = 'cancelled', cancel_reason = 'Khách hủy trước khi thanh toán cọc', cancelled_at = NOW(), updated_at = NOW() WHERE id = $1",
        [reservationId]
      );
      await client.query(
        `UPDATE slots SET status = 'available', updated_at = NOW()
         WHERE id = $1 AND status = 'holding' AND NOT EXISTS (
           SELECT 1 FROM reservations WHERE slot_id=$1 AND status IN ('holding','paid','entered')
             AND (status <> 'holding' OR hold_expires_at > NOW())
             AND start_time <= NOW() AND expected_end_time > NOW()
         )`,
        [reservation.slot_id]
      );
      await client.query("COMMIT");
      res.json({
        success: true,
        message: "Đã hủy giữ chỗ thành công.",
        data: { reservation_id: reservationId, refunded: false },
      });
      return;
    }

    // TRƯỜNG HỢP 2: Đã thanh toán cọc (status === 'paid')
    if (reservation.status === "paid") {
      if (reservation.arrival_expires_at && new Date(reservation.arrival_expires_at).getTime() <= now.getTime()) {
        await client.query("ROLLBACK");
        res.status(409).json({ success: false, message: "Vé đã quá hạn đến bãi, không thể hủy để hoàn cọc." });
        return;
      }
      const depositPayment = await client.query(
        `SELECT provider, amount FROM payments WHERE reservation_id=$1 AND payment_type='deposit' AND status='success'
         ORDER BY id DESC LIMIT 1`, [reservationId]
      );
      if (!depositPayment.rowCount) {
        await client.query("ROLLBACK");
        res.status(409).json({ success: false, message: "Không tìm thấy giao dịch cọc của vé để xử lý hoàn cọc." });
        return;
      }
      const depositAmount = Number(depositPayment.rows[0].amount || fallbackDepositAmount);

      // Trạng thái vé và số dư demo được cập nhật trong cùng giao dịch.
      await client.query(
        "UPDATE reservations SET status = 'refunded', cancel_reason = 'Khách hủy hợp lệ; hoàn cọc vào Ví EZ-Space', cancelled_at = NOW(), updated_at = NOW() WHERE id = $1",
        [reservationId]
      );
      await client.query(
        "UPDATE qr_tickets SET status = 'cancelled' WHERE reservation_id = $1 AND status = 'active'",
        [reservationId]
      );

      // 2. Giải phóng ô đỗ về 'available'
      await client.query(
        `UPDATE slots SET status = 'available', updated_at = NOW()
         WHERE id = $1 AND status = 'holding' AND NOT EXISTS (
           SELECT 1 FROM reservations WHERE slot_id=$1 AND status IN ('holding','paid','entered')
             AND (status <> 'holding' OR hold_expires_at > NOW())
             AND start_time <= NOW() AND expected_end_time > NOW()
         )`,
        [reservation.slot_id]
      );

      const newWalletBalance = await creditDemoRefund(client, {
        reservationId, userId: Number(reservation.user_id), amount: depositAmount,
        provider: depositPayment.rows[0].provider,
        description: `Hoàn cọc vé #${reservationId} (${reservation.lot_name} - ô ${reservation.slot_code})`,
      });

      // 6. Ghi audit log
      await client.query(
        `INSERT INTO audit_logs (user_id, parking_lot_id, action, entity_type, entity_id, note)
         VALUES ($1, $2, 'REFUND_DEPOSIT_TO_WALLET', 'reservation', $3, $4)`,
        [reservation.user_id, reservation.parking_lot_id, reservationId, `Cộng ${depositAmount.toLocaleString("vi-VN")}đ vào ví demo; không chuyển khoản ngân hàng`]
      );

      await client.query("COMMIT");

      res.json({
        success: true,
        message: `Đã hủy vé và hoàn ${depositAmount.toLocaleString("vi-VN")}đ vào Ví EZ-Space.`,
        data: {
          reservation_id: reservationId,
          refunded: true,
          refund_amount: depositAmount,
          wallet_balance: newWalletBalance,
          status: "refunded",
        },
      });
      return;
    }

    await client.query("ROLLBACK");
    res.status(400).json({ success: false, message: "Không thể xử lý yêu cầu hủy đơn." });
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    console.error("Lỗi khi hủy đơn đặt chỗ:", error);
    res.status(500).json({ success: false, message: "Lỗi máy chủ khi hủy đơn" });
  } finally {
    client.release();
  }
};

// POST /api/reservations/:id/release - Khách hàng hủy giữ ô hoặc rời khỏi thanh toán
export const releaseSpot = async (req: AuthRequest, res: Response): Promise<void> => {
  // Chuyển tiếp xử lý sang cancelReservation để hỗ trợ cả holding và paid hoàn cọc
  return cancelReservation(req, res);
};

// POST /api/reservations/:id/pay-deposit - Xác nhận thanh toán cọc thành công
export const payDeposit = async (req: AuthRequest, res: Response): Promise<void> => {
  const client = await pool.connect();
  try {
    const rawId = String(req.params.id).replace(/^[eE][zZ]-/, "");
    const reservationId = parseInt(rawId, 10);
    if (isNaN(reservationId)) {
      res.status(404).json({ success: false, message: "Mã đơn đặt chỗ không hợp lệ" });
      return;
    }
    const { provider = "wallet", transaction_ref = `TX-${Date.now()}` } = req.body;
    if (provider !== "wallet") {
      res.status(400).json({ success: false, message: "Phương thức này phải được xác nhận qua cổng thanh toán." });
      return;
    }

    await client.query("BEGIN");

    const resRes = await client.query(
      "SELECT id, user_id, slot_id, status, deposit_amount, start_time, hold_expires_at FROM reservations WHERE id = $1 FOR UPDATE",
      [reservationId]
    );

    if (resRes.rows.length === 0) {
      await client.query("ROLLBACK");
      res.status(404).json({ success: false, message: "Không tìm thấy đơn đặt chỗ" });
      return;
    }

    const reservation = resRes.rows[0];
    if (!req.user?.id || Number(reservation.user_id) !== Number(req.user.id)) {
      await client.query("ROLLBACK");
      res.status(403).json({ success: false, message: "Bạn không có quyền thanh toán vé này." });
      return;
    }
    if (reservation.status !== "holding" || new Date(reservation.hold_expires_at).getTime() <= Date.now()) {
      await client.query("ROLLBACK");
      res.status(400).json({
        success: false,
        message: "Lượt giữ chỗ đã hết hạn hoặc không còn chờ thanh toán.",
      });
      return;
    }

    const platformConfig = await loadPlatformConfig(client);
    const depositAmount = Number(reservation.deposit_amount || platformConfig.deposit_amount);

    // Nếu thanh toán bằng Ví EZ-Space
    if (provider === "wallet") {
      const userRes = await client.query("SELECT wallet_balance FROM users WHERE id = $1 FOR UPDATE", [reservation.user_id]);
      const currentBalance = Number(userRes.rows[0]?.wallet_balance || 0);

      if (currentBalance < depositAmount) {
        await client.query("ROLLBACK");
        res.status(400).json({
          success: false,
          message: `Số dư ví không đủ (Hiện có: ${currentBalance.toLocaleString("vi-VN")}đ, Cần: ${depositAmount.toLocaleString("vi-VN")}đ). Vui lòng nạp thêm hoặc chọn phương thức khác.`,
        });
        return;
      }

      // Trừ số dư ví
      await client.query("UPDATE users SET wallet_balance = wallet_balance - $1, updated_at = NOW() WHERE id = $2", [depositAmount, reservation.user_id]);

      // Ghi nhận biến động số dư ví
      await client.query(
        `INSERT INTO wallet_transactions (user_id, amount, type, status, description)
         VALUES ($1, $2, 'PAYMENT', 'success', $3)`,
        [reservation.user_id, -depositAmount, `Thanh toán cọc đặt chỗ đơn #${reservationId}`]
      );
    }

    const standardDeadline = arrivalDeadline(new Date(reservation.start_time), platformConfig.arrival_timeout_minutes);
    const arrivalExpiresAt = new Date(Math.max(standardDeadline.getTime(), Date.now() + platformConfig.arrival_timeout_minutes * 60_000));

    // Cập nhật reservation sang trạng thái 'paid'
    await client.query(`
      UPDATE reservations
      SET status = 'paid', arrival_expires_at = $1, updated_at = NOW()
      WHERE id = $2
    `, [arrivalExpiresAt, reservationId]);

    // Ghi nhận thanh toán cọc
    await client.query(`
      INSERT INTO payments (reservation_id, provider, transaction_ref, payment_type, amount, status, paid_at)
      VALUES ($1, $2, $3, 'deposit', $4, 'success', NOW())
    `, [reservationId, provider, transaction_ref, depositAmount]);

    await client.query("COMMIT");

    res.json({
      success: true,
      message: "Thanh toán cọc thành công! Vé QR đã được cấp.",
      data: {
        reservation_id: reservation.id,
        status: "paid",
        arrival_expires_at: arrivalExpiresAt,
      },
    });
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    console.error("Lỗi khi thanh toán cọc:", error);
    res.status(500).json({ success: false, message: "Lỗi máy chủ khi thanh toán cọc" });
  } finally {
    client.release();
  }
};

// GET /api/reservations/active - Lấy thông tin giữ chỗ đang hoạt động
export const getActiveReservation = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const userId = req.user?.id;
    if (!userId) { res.status(401).json({ success: false, message: "Vui lòng đăng nhập." }); return; }
    const sql = `
      SELECT 
        r.id,
        r.parking_lot_id,
        l.name AS lot_name,
        l.address AS lot_address,
        r.slot_id,
        s.code AS slot_code,
        s.slot_type,
        r.vehicle_id,
        v.license_plate,
        v.vehicle_name,
        r.start_time,
        r.expected_end_time,
        r.status,
        r.cancel_reason,
        EXISTS (SELECT 1 FROM payments p WHERE p.reservation_id=r.id AND p.payment_type='refund' AND p.status='pending') AS refund_pending,
        r.hold_expires_at,
        r.arrival_expires_at,
        r.deposit_amount,
        r.hourly_rate,
        r.voucher_code,
        r.discount_amount
      FROM reservations r
      JOIN slots s ON s.id = r.slot_id
      JOIN parking_lots l ON l.id = r.parking_lot_id
      LEFT JOIN vehicles v ON v.id = r.vehicle_id
      WHERE r.user_id = $1
        AND r.status IN ('holding', 'paid', 'entered')
        AND (r.status <> 'holding' OR r.hold_expires_at > NOW())
      ORDER BY r.id DESC
      LIMIT 1;
    `;
    const { rows } = await query(sql, [userId]);
    res.json({
      success: true,
      data: rows[0] || null,
    });
  } catch (error) {
    console.error("Lỗi khi lấy thông tin đặt chỗ:", error);
    res.status(500).json({ success: false, message: "Lỗi máy chủ" });
  }
};


// GET /api/reservations - Lấy danh sách lịch sử đặt chỗ của người dùng
export const getMyReservations = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const userId = req.user?.id;
    if (!userId) { res.status(401).json({ success: false, message: "Vui lòng đăng nhập." }); return; }
    const { status, limit = 50, offset = 0 } = req.query;
    const safeLimit = Math.min(200, Math.max(1, Number.isFinite(Number(limit)) ? Math.floor(Number(limit)) : 50));
    const safeOffset = Math.max(0, Number.isFinite(Number(offset)) ? Math.floor(Number(offset)) : 0);

    let filterStatus = "";
    const params: any[] = [userId, safeLimit, safeOffset];

    if (status === "active") {
      filterStatus = "AND (r.status IN ('paid', 'entered') OR (r.status = 'holding' AND r.hold_expires_at > NOW()))";
    } else if (status === "completed") {
      filterStatus = "AND r.status = 'completed'";
    } else if (status === "cancelled") {
      filterStatus = "AND r.status IN ('cancelled', 'forfeited', 'refunded')";
    }

    const sql = `
      SELECT 
        r.id,
        r.parking_lot_id,
        l.name AS lot_name,
        l.address AS lot_address,
        r.slot_id,
        s.code AS slot_code,
        s.slot_type,
        r.vehicle_id,
        v.license_plate,
        v.vehicle_name,
        v.vehicle_type,
        r.start_time,
        r.expected_end_time,
        r.status,
        r.cancel_reason,
        EXISTS (SELECT 1 FROM payments p WHERE p.reservation_id=r.id AND p.payment_type='refund' AND p.status='pending') AS refund_pending,
        r.hold_expires_at,
        r.arrival_expires_at,
        r.deposit_amount,
        r.hourly_rate,
        r.voucher_code,
        r.discount_amount,
        r.total_amount,
        r.created_at,
        deposit_payment.provider AS deposit_provider,
        deposit_payment.paid_at AS deposit_paid_at,
        ps.check_in_at,
        ps.check_out_at,
        CASE 
          WHEN r.status::text = 'cancelled' AND EXISTS (SELECT 1 FROM payments p WHERE p.reservation_id=r.id AND p.payment_type='refund' AND p.status='pending') THEN 'Chờ hoàn cọc'
          WHEN r.status::text = 'cancelled' THEN 'Đã hủy'
          WHEN r.status::text = 'refunded' THEN 'Đã hoàn cọc'
          WHEN r.status::text = 'forfeited' THEN 'Mất cọc (Quá hạn)'
          WHEN r.status::text = 'completed' THEN 'Hoàn thành'
          WHEN r.status::text = 'entered' THEN 'Đang đỗ'
          WHEN r.status::text = 'paid' THEN 'Đã trả cọc'
          WHEN r.status::text = 'holding' THEN 'Chờ thanh toán cọc'
          ELSE r.status::text
        END AS status_label
      FROM reservations r
      JOIN slots s ON s.id = r.slot_id
      JOIN parking_lots l ON l.id = r.parking_lot_id
      LEFT JOIN vehicles v ON v.id = r.vehicle_id
      LEFT JOIN parking_sessions ps ON ps.reservation_id = r.id
      LEFT JOIN LATERAL (
        SELECT p.provider, p.paid_at FROM payments p
        WHERE p.reservation_id = r.id AND p.payment_type = 'deposit' AND p.status = 'success'
        ORDER BY p.id DESC LIMIT 1
      ) deposit_payment ON TRUE
      WHERE r.user_id = $1 
        AND r.status != 'holding'
        ${filterStatus}
      ORDER BY r.id DESC
      LIMIT $2 OFFSET $3;
    `;

    const { rows } = await query(sql, params);

    res.json({
      success: true,
      data: rows,
    });
  } catch (error) {
    console.error("Lỗi khi lấy danh sách lịch sử đặt chỗ:", error);
    res.status(500).json({ success: false, message: "Lỗi máy chủ khi lấy lịch sử" });
  }
};

// GET /api/reservations/:id - Lấy chi tiết đơn đặt chỗ & mã vé QR
export const getReservationById = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const rawId = String(req.params.id).replace(/^[eE][zZ]-/, "");
    const resId = parseInt(rawId, 10);
    if (isNaN(resId)) {
      res.status(404).json({ success: false, message: "Mã đơn đặt chỗ không hợp lệ" });
      return;
    }
    const sql = `
      SELECT 
        r.id,
        r.user_id,
        r.parking_lot_id,
        l.name AS lot_name,
        l.address AS lot_address,
        l.latitude,
        l.longitude,
        r.slot_id,
        s.code AS slot_code,
        s.slot_type,
        r.vehicle_id,
        v.license_plate,
        v.vehicle_name,
        v.vehicle_type,
        r.start_time,
        r.expected_end_time,
        r.status,
        r.cancel_reason,
        EXISTS (SELECT 1 FROM payments p WHERE p.reservation_id=r.id AND p.payment_type='refund' AND p.status='pending') AS refund_pending,
        r.hold_expires_at,
        r.arrival_expires_at,
        r.deposit_amount,
        r.hourly_rate,
        r.voucher_code,
        r.discount_amount,
        r.total_amount,
        r.created_at,
        ps.check_in_at,
        ps.check_out_at,
        u.full_name AS customer_name,
        u.phone AS customer_phone
      FROM reservations r
      JOIN slots s ON s.id = r.slot_id
      JOIN parking_lots l ON l.id = r.parking_lot_id
      LEFT JOIN vehicles v ON v.id = r.vehicle_id
      LEFT JOIN parking_sessions ps ON ps.reservation_id = r.id
      JOIN users u ON u.id = r.user_id
      WHERE r.id = $1
      LIMIT 1;
    `;
    const { rows } = await query(sql, [resId]);

    if (rows.length === 0) {
      res.status(404).json({ success: false, message: "Không tìm thấy đơn đặt chỗ" });
      return;
    }

    const item = rows[0];
    if (!req.user?.id) {
      res.status(401).json({ success: false, message: "Vui lòng đăng nhập để xem chi tiết vé." });
      return;
    }
    let canView = Number(item.user_id) === Number(req.user.id) || req.user.role === "admin";
    if (!canView && req.user.role === "manager") {
      const mgr = await query(
        "SELECT 1 FROM parking_lot_managers WHERE parking_lot_id = $1 AND manager_id = $2 LIMIT 1",
        [item.parking_lot_id, Number(req.user.id)]
      );
      canView = Boolean(mgr.rowCount);
    }
    if (!canView) {
      res.status(403).json({ success: false, message: "Bạn không có quyền xem chi tiết vé này." });
      return;
    }

    const qrPayload = `EZPARKING-DEMO-TICKET|ID=${item.id}|LOT=${item.parking_lot_id}|SPOT=${item.slot_code}|VEHICLE=${item.license_plate || "UNKNOWN"}`;

    res.json({
      success: true,
      data: {
        ...item,
        qr_payload: qrPayload,
      },
    });
  } catch (error) {
    console.error("Lỗi khi lấy chi tiết đơn đặt chỗ:", error);
    res.status(500).json({ success: false, message: "Lỗi máy chủ" });
  }
};

// GET /api/reservations/:id/checkout-quote - Xem chi tiết phí & tiền phạt quá giờ 5 phút khi đang đỗ
export const getCheckoutQuote = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const rawId = String(req.params.id).replace(/^[eE][zZ]-/, "");
    const resId = parseInt(rawId, 10);
    if (isNaN(resId)) {
      res.status(404).json({ success: false, message: "Mã đơn đặt chỗ không hợp lệ" });
      return;
    }

    const found = await query(
      `SELECT
         r.id, r.user_id, r.parking_lot_id, r.slot_id, r.status,
         r.deposit_amount, r.hourly_rate, r.voucher_code, r.discount_amount, r.start_time, r.expected_end_time,
         s.code AS slot_code, l.name AS lot_name,
         v.license_plate, v.vehicle_name, u.full_name AS customer_name,
         ps.id AS session_id,
         COALESCE(ps.check_in_at, r.updated_at, NOW() - INTERVAL '1 hour') AS check_in_at
       FROM reservations r
       JOIN slots s ON s.id = r.slot_id
       JOIN parking_lots l ON l.id = r.parking_lot_id
       LEFT JOIN vehicles v ON v.id = r.vehicle_id
       JOIN users u ON u.id = r.user_id
       LEFT JOIN parking_sessions ps ON ps.reservation_id = r.id
       WHERE r.id = $1`,
      [resId],
    );

    if (!found.rowCount) {
      res.status(404).json({ success: false, message: "Không tìm thấy đơn đặt chỗ" });
      return;
    }

    const row = found.rows[0];
    let canAccess = Boolean(req.user?.id) && (Number(row.user_id) === Number(req.user?.id) || req.user?.role === "admin");
    if (!canAccess && req.user?.id && req.user.role === "manager") {
      const mgr = await query(
        "SELECT 1 FROM parking_lot_managers WHERE parking_lot_id = $1 AND manager_id = $2 LIMIT 1",
        [row.parking_lot_id, Number(req.user.id)]
      );
      canAccess = Boolean(mgr.rowCount);
    }
    if (!canAccess) {
      res.status(403).json({ success: false, message: "Bạn không có quyền xem phí ra bãi của vé này" });
      return;
    }

    if (row.status !== "entered") {
      res.status(400).json({
        success: false,
        message: `Vé hiện không ở trạng thái đang đỗ trong bãi (${row.status}).`,
      });
      return;
    }

    const platformConfig = await loadPlatformConfig();
    const summary = calculateCheckoutSummary(row, new Date(), platformConfig);
    const activePayment = summary.additional_fee > 0 ? await getActiveCheckoutBankAttempt(resId) : null;

    res.json({
      success: true,
      data: {
        ...summary,
        payment_required: summary.additional_fee > 0,
        active_payment: activePayment,
      },
    });
  } catch (error) {
    console.error("Lỗi khi tính phí ra bãi:", error);
    res.status(500).json({ success: false, message: "Lỗi máy chủ khi tính phí ra bãi" });
  }
};

// POST /api/reservations/:id/pay-checkout-wallet - Thanh toán phí ra bãi & phạt quá giờ bằng Ví EZ-Space
export const payCheckoutWallet = async (req: AuthRequest, res: Response): Promise<void> => {
  const client = await pool.connect();
  try {
    const rawId = String(req.params.id).replace(/^[eE][zZ]-/, "");
    const resId = parseInt(rawId, 10);
    if (isNaN(resId)) {
      res.status(404).json({ success: false, message: "Mã đơn đặt chỗ không hợp lệ" });
      return;
    }

    const userId = req.user?.id;
    if (!userId) {
      res.status(401).json({ success: false, message: "Vui lòng đăng nhập." });
      return;
    }

    await client.query("BEGIN");

    const found = await client.query(
      `SELECT
         r.id, r.user_id, r.parking_lot_id, r.slot_id, r.status,
         r.deposit_amount, r.hourly_rate, r.voucher_code, r.discount_amount, r.start_time, r.expected_end_time,
         s.code AS slot_code, l.name AS lot_name,
         v.license_plate, v.vehicle_name, u.full_name AS customer_name,
         ps.id AS session_id,
         COALESCE(ps.check_in_at, r.updated_at, NOW() - INTERVAL '1 hour') AS check_in_at
       FROM reservations r
       JOIN slots s ON s.id = r.slot_id
       JOIN parking_lots l ON l.id = r.parking_lot_id
       LEFT JOIN vehicles v ON v.id = r.vehicle_id
       JOIN users u ON u.id = r.user_id
       LEFT JOIN parking_sessions ps ON ps.reservation_id = r.id
       WHERE r.id = $1
       FOR UPDATE OF r, s`,
      [resId],
    );

    if (!found.rowCount) {
      await client.query("ROLLBACK");
      res.status(404).json({ success: false, message: "Không tìm thấy đơn đặt chỗ" });
      return;
    }

    const row = found.rows[0];
    if (Number(row.user_id) !== Number(userId)) {
      await client.query("ROLLBACK");
      res.status(403).json({ success: false, message: "Chỉ chủ vé mới được thanh toán bằng Ví EZ-Space." });
      return;
    }
    if (row.status !== "entered") {
      await client.query("ROLLBACK");
      res.status(400).json({ success: false, message: `Vé không ở trạng thái đang đỗ (${row.status}).` });
      return;
    }

    const platformConfig = await loadPlatformConfig(client);
    const summary = calculateCheckoutSummary(row, new Date(), platformConfig);

    let walletBalance: number | undefined;
    if (summary.additional_fee > 0) {
      const userRes = await client.query("SELECT wallet_balance FROM users WHERE id = $1 FOR UPDATE", [userId]);
      const currentBalance = Number(userRes.rows[0]?.wallet_balance || 0);
      if (currentBalance < summary.additional_fee) {
        await client.query("ROLLBACK");
        res.status(400).json({
          success: false,
          message: `Số dư ví không đủ (Hiện có: ${currentBalance.toLocaleString("vi-VN")}đ, Cần: ${summary.additional_fee.toLocaleString("vi-VN")}đ). Vui lòng quét mã QR ngân hàng để thanh toán.`,
        });
        return;
      }

      const updatedUser = await client.query(
        "UPDATE users SET wallet_balance = wallet_balance - $1, updated_at = NOW() WHERE id = $2 RETURNING wallet_balance",
        [summary.additional_fee, userId],
      );
      walletBalance = Number(updatedUser.rows[0]?.wallet_balance || 0);

      await client.query(
        `INSERT INTO wallet_transactions (user_id, amount, type, status, description)
         VALUES ($1, $2, 'PAYMENT', 'success', $3)`,
        [
          userId,
          -summary.additional_fee,
          summary.overdue_fee > 0
            ? `Thanh toán phí ra bãi & phạt quá giờ (${summary.overdue_minutes}p) đơn #${resId}`
            : `Thanh toán phí ra bãi đơn #${resId}`,
        ],
      );
    }

    await finalizeCheckout(client, resId, {
      totalParkingFee: summary.total_amount,
      additionalFee: summary.additional_fee,
      refundFee: summary.refund_fee,
      overdueFee: summary.overdue_fee,
      overdueMinutes: summary.overdue_minutes,
      provider: "wallet",
      transactionRef: `WALLET-OUT-${resId}-${Date.now()}`,
      guardId: null,
    });

    if (summary.refund_fee > 0) {
      const balRes = await client.query("SELECT wallet_balance FROM users WHERE id = $1", [userId]);
      walletBalance = Number(balRes.rows[0]?.wallet_balance || 0);
    }

    await client.query("COMMIT");

    res.json({
      success: true,
      message:
        summary.refund_fee > 0
          ? `Thanh toán ra bãi thành công! Đã hoàn ${summary.refund_fee.toLocaleString("vi-VN")}đ tiền cọc dư về Ví EZ-Space.`
          : "Thanh toán ra bãi thành công! Cổng đã mở và ô đỗ đã được giải phóng.",
      data: {
        ...summary,
        status: "completed",
        ...(walletBalance !== undefined ? { wallet_balance: walletBalance } : {}),
      },
    });
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    console.error("Lỗi khi thanh toán ra bãi bằng ví:", error);
    res.status(500).json({ success: false, message: "Lỗi máy chủ khi thanh toán ra bãi" });
  } finally {
    client.release();
  }
};

// POST /api/reservations/:id/apply-voucher - Kiểm tra và lưu mã ưu đãi vào đơn giữ chỗ trên Backend
export const applyVoucher = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const rawId = String(req.params.id).replace(/^[eE][zZ]-/, "");
    const resId = parseInt(rawId, 10);
    if (isNaN(resId)) {
      res.status(404).json({ success: false, message: "Mã đơn đặt chỗ không hợp lệ" });
      return;
    }
    const userId = req.user?.id;
    if (!userId) {
      res.status(401).json({ success: false, message: "Vui lòng đăng nhập." });
      return;
    }

    const found = await query(
      `SELECT
         r.id, r.user_id, r.parking_lot_id, r.status, r.hold_expires_at,
         r.start_time, r.expected_end_time, r.hourly_rate,
         l.name AS lot_name,
         v.vehicle_type
       FROM reservations r
       JOIN parking_lots l ON l.id = r.parking_lot_id
       LEFT JOIN vehicles v ON v.id = r.vehicle_id
       WHERE r.id = $1`,
      [resId],
    );

    if (!found.rowCount) {
      res.status(404).json({ success: false, message: "Không tìm thấy đơn đặt chỗ" });
      return;
    }

    const row = found.rows[0];
    if (Number(row.user_id) !== Number(userId)) {
      res.status(403).json({ success: false, message: "Bạn không có quyền áp dụng mã ưu đãi cho đơn này." });
      return;
    }
    if (row.status !== "holding" || (row.hold_expires_at && new Date(row.hold_expires_at).getTime() <= Date.now())) {
      res.status(400).json({ success: false, message: "Chỉ có thể thay đổi mã ưu đãi khi đơn đang trong thời gian giữ chỗ." });
      return;
    }

    const rawCode = typeof req.body?.voucher_code === "string" ? req.body.voucher_code.trim().toUpperCase() : "";
    const paymentMethodRaw = typeof req.body?.payment_method === "string" ? req.body.payment_method.trim().toLowerCase() : null;
    const paymentMethod =
      paymentMethodRaw === "wallet" || paymentMethodRaw === "vnpay" || paymentMethodRaw === "bank"
        ? paymentMethodRaw
        : null;

    const startTime = new Date(row.start_time);
    const expectedEndTime = new Date(row.expected_end_time);
    const bookedHours = bookedHoursBetween(startTime, expectedEndTime);
    const hourlyRate = Number(row.hourly_rate || 20000);
    const lotId = Number(row.parking_lot_id);
    const rawBookedFee =
      lotId <= 3
        ? parkingFeeForHours(lotId, startTime, bookedHours, hourlyRate)
        : bookedHours * hourlyRate;

    if (!rawCode) {
      await query(
        "UPDATE reservations SET voucher_code = NULL, discount_amount = 0, updated_at = NOW() WHERE id = $1",
        [resId],
      );
      res.json({
        success: true,
        message: "Đã bỏ mã ưu đãi.",
        data: {
          reservation_id: resId,
          voucher_code: null,
          discount_amount: 0,
          raw_booked_fee: rawBookedFee,
          final_booked_fee: rawBookedFee,
        },
      });
      return;
    }

    const voucher = findVoucherByCode(rawCode);
    if (!voucher) {
      res.status(400).json({ success: false, message: `Mã ưu đãi "${rawCode}" không hợp lệ hoặc đã hết hạn.` });
      return;
    }

    const pastRes = await query(
      `SELECT 1 FROM reservations
       WHERE user_id = $1 AND id <> $2 AND status IN ('paid', 'entered', 'completed')
       LIMIT 1`,
      [userId, resId],
    );
    const isFirstBooking = !pastRes.rowCount;

    const eligibility = checkVoucherEligibility(voucher, {
      lotId,
      lotName: row.lot_name,
      vehicleType: row.vehicle_type,
      hours: bookedHours,
      startTime,
      paymentMethod,
      isFirstBooking,
    });
    if (!eligibility.eligible) {
      res.status(400).json({
        success: false,
        message: eligibility.reason || "Đơn đặt chỗ chưa đủ điều kiện áp dụng mã ưu đãi này.",
      });
      return;
    }

    const averageRate = bookedHours > 0 ? Math.round(rawBookedFee / bookedHours) : hourlyRate;
    const discountAmount = calculateVoucherDiscount(voucher, rawBookedFee, averageRate);

    await query(
      "UPDATE reservations SET voucher_code = $1, discount_amount = $2, updated_at = NOW() WHERE id = $3",
      [voucher.code, discountAmount, resId],
    );

    res.json({
      success: true,
      message: `Đã áp dụng mã ưu đãi ${voucher.code}.`,
      data: {
        reservation_id: resId,
        voucher_code: voucher.code,
        discount_amount: discountAmount,
        raw_booked_fee: rawBookedFee,
        final_booked_fee: Math.max(0, rawBookedFee - discountAmount),
      },
    });
  } catch (error) {
    console.error("Lỗi khi áp dụng mã ưu đãi:", error);
    res.status(500).json({ success: false, message: "Lỗi máy chủ khi áp dụng mã ưu đãi" });
  }
};
