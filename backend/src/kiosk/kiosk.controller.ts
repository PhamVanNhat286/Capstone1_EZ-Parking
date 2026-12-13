import { Request, Response } from "express";
import type { PoolClient } from "pg";
import { pool, query } from "../config/db";
import { AuthRequest } from "../middlewares/auth.middleware";
import { entryOpensAt } from "../config/booking-policy";
import { loadPlatformConfig } from "../config/platform-config";
import { calculateCheckoutSummary, finalizeCheckout } from "../payment/checkout";
import { createOrReuseCheckoutBankAttempt, type CheckoutBankAttempt } from "../payment/bank";

async function canManagerAccessLot(
  db: Pick<PoolClient, "query">,
  user: AuthRequest["user"],
  lotId: number,
): Promise<boolean> {
  if (!user || user.role !== "manager") return true;
  const check = await db.query(
    "SELECT 1 FROM parking_lot_managers WHERE parking_lot_id = $1 AND manager_id = $2 LIMIT 1",
    [lotId, Number(user.id)],
  );
  return Boolean(check.rowCount);
}

/**
 * Trích xuất ID đơn đặt chỗ từ chuỗi mã QR hoặc tham số đầu vào
 * Hỗ trợ các định dạng:
 * 1. Số nguyên: "12" -> 12
 * 2. Chuỗi vé EZ-Space: "EZPARKING-DEMO-TICKET|ID=12|LOT=1|SPOT=A-01|VEHICLE=43A-123.45" -> 12
 * 3. Chuỗi JSON: '{"reservation_id": 12}' -> 12
 */
export const extractReservationId = (rawInput?: string | number): number | null => {
  if (!rawInput) return null;
  const str = String(rawInput).trim();

  // Dạng số nguyên thuần túy
  if (/^\d+$/.test(str)) {
    return parseInt(str, 10);
  }

  // Dạng chuỗi vé có chứa ID=...
  const matchId = str.match(/ID=(\d+)/i);
  if (matchId && matchId[1]) {
    return parseInt(matchId[1], 10);
  }

  // Dạng JSON
  try {
    const parsed = JSON.parse(str);
    if (parsed.reservation_id || parsed.id) {
      return parseInt(parsed.reservation_id || parsed.id, 10);
    }
  } catch {}

  return null;
};

// ============================================================
// 1. POST /api/kiosk/scan-in - Quét QR xác nhận xe vào bãi
// ============================================================
export const scanIn = async (req: AuthRequest, res: Response): Promise<void> => {
  const client = await pool.connect();
  try {
    const { ticket_code, reservation_id, parking_lot_id } = req.body;
    const resId = extractReservationId(reservation_id || ticket_code);

    if (!resId) {
      res.status(400).json({
        success: false,
        code: "INVALID_TICKET_FORMAT",
        message: "Mã vé không hợp lệ hoặc không tìm thấy mã đơn đặt chỗ.",
      });
      return;
    }

    await client.query("BEGIN");

    // Lấy thông tin đơn đặt chỗ (kèm lock dòng để chống xử lý đồng thời)
    const resSql = `
      SELECT 
        r.id,
        r.user_id,
        r.parking_lot_id,
        r.slot_id,
        r.vehicle_id,
        r.status,
        r.arrival_expires_at,
        r.deposit_amount,
        r.hourly_rate,
        r.voucher_code,
        r.discount_amount,
        r.start_time,
        r.expected_end_time,
        s.code AS slot_code,
        s.slot_type,
        s.status AS slot_status,
        s.is_active AS slot_is_active,
        l.name AS lot_name,
        l.address AS lot_address,
        l.status AS lot_status,
        v.license_plate,
        v.vehicle_name,
        v.vehicle_type,
        u.full_name AS customer_name,
        u.phone AS customer_phone
      FROM reservations r
      JOIN slots s ON s.id = r.slot_id
      JOIN parking_lots l ON l.id = r.parking_lot_id
      LEFT JOIN vehicles v ON v.id = r.vehicle_id
      JOIN users u ON u.id = r.user_id
      WHERE r.id = $1
      FOR UPDATE OF r, s;
    `;
    const resResult = await client.query(resSql, [resId]);

    if (resResult.rows.length === 0) {
      await client.query("ROLLBACK");
      res.status(404).json({
        success: false,
        code: "RESERVATION_NOT_FOUND",
        message: `Không tìm thấy đơn đặt chỗ #${resId} trong hệ thống.`,
      });
      return;
    }

    const r = resResult.rows[0];

    if (!(await canManagerAccessLot(client, req.user, Number(r.parking_lot_id)))) {
      await client.query("ROLLBACK");
      res.status(403).json({
        success: false,
        code: "FORBIDDEN_LOT",
        message: "Bạn không có quyền quét vé cho bãi đỗ xe này.",
      });
      return;
    }

    if (r.lot_status && r.lot_status !== "active") {
      await client.query("ROLLBACK");
      res.status(400).json({
        success: false,
        code: "LOT_INACTIVE",
        message: "Bãi đỗ xe hiện đang tạm ngưng hoạt động.",
      });
      return;
    }

    if (r.slot_is_active === false || r.slot_status === "unavailable") {
      await client.query("ROLLBACK");
      res.status(409).json({
        success: false,
        code: "SLOT_UNAVAILABLE",
        message: `Ô đỗ ${r.slot_code} hiện đang bảo trì hoặc không khả dụng.`,
      });
      return;
    }

    // Kiểm tra đúng bãi xe trực cổng (nếu Kiosk gửi parking_lot_id lên)
    if (parking_lot_id && Number(r.parking_lot_id) !== Number(parking_lot_id)) {
      await client.query("ROLLBACK");
      res.status(400).json({
        success: false,
        code: "WRONG_PARKING_LOT",
        message: `Vé này thuộc "${r.lot_name}", không hợp lệ tại bãi hiện tại!`,
      });
      return;
    }

    // Kiểm tra trạng thái đơn đặt chỗ (allowlist: chỉ cho phép 'paid')
    if (r.status === "entered") {
      await client.query("ROLLBACK");
      res.status(400).json({
        success: false,
        code: "ALREADY_CHECKED_IN",
        message: `Xe ${r.license_plate || ""} đã check-in vào bãi trước đó. Hiện đang đỗ tại ô ${r.slot_code}.`,
        data: {
          reservation_id: r.id,
          slot_code: r.slot_code,
          vehicle_plate: r.license_plate,
        },
      });
      return;
    }

    if (r.status === "completed") {
      await client.query("ROLLBACK");
      res.status(400).json({
        success: false,
        code: "ALREADY_COMPLETED",
        message: "Đơn đặt chỗ này đã hoàn thành lượt đỗ trước đó.",
      });
      return;
    }

    if (r.status === "cancelled" || r.status === "forfeited" || r.status === "refunded") {
      await client.query("ROLLBACK");
      res.status(400).json({
        success: false,
        code: "RESERVATION_EXPIRED_OR_CANCELLED",
        message: `Đơn đặt chỗ này đã bị hủy, hoàn cọc hoặc hết hạn (Trạng thái: ${r.status}). Không thể vào bãi.`,
      });
      return;
    }

    if (r.status === "holding") {
      await client.query("ROLLBACK");
      res.status(400).json({
        success: false,
        code: "UNPAID_DEPOSIT",
        message: "Khách hàng chưa thanh toán tiền cọc giữ chỗ. Vui lòng thanh toán cọc trước khi vào bãi.",
      });
      return;
    }

    if (r.status !== "paid") {
      await client.query("ROLLBACK");
      res.status(400).json({
        success: false,
        code: "INVALID_RESERVATION_STATUS",
        message: `Vé không ở trạng thái hợp lệ để vào bãi (${r.status}).`,
      });
      return;
    }

    // Cho đến sớm tối đa 20 phút; vẫn phải kiểm tra ô thực sự đã trống.
    if (r.start_time && Date.now() < entryOpensAt(new Date(r.start_time)).getTime()) {
      await client.query("ROLLBACK");
      res.status(400).json({ success: false, code: "ARRIVAL_TOO_EARLY", message: "Vé chỉ dùng để vào bãi từ 20 phút trước giờ đặt." });
      return;
    }
    if (r.arrival_expires_at && new Date() > new Date(r.arrival_expires_at)) {
      await client.query("ROLLBACK");
      res.status(400).json({
        success: false,
        code: "ARRIVAL_DEADLINE_EXPIRED",
        message: `Vé đã quá thời hạn đến bãi cho phép (${new Date(r.arrival_expires_at).toLocaleTimeString("vi-VN")}).`,
      });
      return;
    }

    const previousReservation = await client.query(`
      SELECT 1 FROM reservations other
      WHERE other.slot_id = $1 AND other.id <> $2
        AND other.status IN ('holding', 'paid', 'entered')
        AND (other.status <> 'holding' OR other.hold_expires_at > NOW())
        AND other.start_time <= NOW() AND other.expected_end_time > NOW()
      LIMIT 1
    `, [r.slot_id, r.id]);
    if (r.slot_status === "occupied" || previousReservation.rows.length > 0) {
      await client.query("ROLLBACK");
      res.status(409).json({ success: false, code: "SPOT_STILL_OCCUPIED", message: "Ô đỗ chưa sẵn sàng: lượt trước vẫn còn xe hoặc chưa hết giờ đặt." });
      return;
    }

    // ================= XỬ LÝ HỢP LỆ =================
    const guardId = req.user?.id || 2; // Fallback Manager / Guard User ID 2

    // 1. Cập nhật trạng thái reservation sang 'entered'
    await client.query(`
      UPDATE reservations
      SET status = 'entered', updated_at = NOW()
      WHERE id = $1;
    `, [r.id]);

    // 2. Chuyển ô đỗ sang 'occupied' (Màu ĐỎ trên sơ đồ 2D)
    await client.query(`
      UPDATE slots
      SET status = 'occupied', updated_at = NOW()
      WHERE id = $1;
    `, [r.slot_id]);

    // 3. Cập nhật hoặc tạo vé QR sang 'used'
    await client.query(`
      INSERT INTO qr_tickets (reservation_id, token_hash, status, used_at, expires_at)
      VALUES ($1, $2, 'used', NOW(), NOW() + INTERVAL '1 day')
      ON CONFLICT (reservation_id)
      DO UPDATE SET status = 'used', used_at = NOW();
    `, [r.id, `TOKEN-${r.id}-${Date.now()}`]);

    // 4. Tạo phiên đỗ xe thực tế (parking_sessions)
    const sessionRes = await client.query(`
      INSERT INTO parking_sessions (reservation_id, check_in_at, checked_in_by, status)
      VALUES ($1, NOW(), $2, 'active')
      ON CONFLICT (reservation_id)
      DO UPDATE SET check_in_at = NOW(), checked_in_by = $2, status = 'active', updated_at = NOW()
      RETURNING id, check_in_at;
    `, [r.id, guardId]);

    await client.query("COMMIT");

    const checkInTime = sessionRes.rows[0]?.check_in_at || new Date();

    res.status(200).json({
      success: true,
      message: "Quét vé vào cổng thành công! Mời xe vào bãi.",
      data: {
        session_id: sessionRes.rows[0]?.id,
        reservation_id: r.id,
        slot_code: r.slot_code,
        slot_type: r.slot_type,
        lot_id: r.parking_lot_id,
        lot_name: r.lot_name,
        vehicle_plate: r.license_plate,
        vehicle_name: r.vehicle_name,
        vehicle_type: r.vehicle_type,
        customer_name: r.customer_name,
        customer_phone: r.customer_phone,
        deposit_amount: Number(r.deposit_amount),
        hourly_rate: Number(r.hourly_rate),
        check_in_at: checkInTime,
        status: "entered",
      },
    });
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    console.error("[Kiosk] Lỗi khi quét vé vào bãi:", error);
    res.status(500).json({
      success: false,
      message: "Lỗi máy chủ khi xử lý quét vé vào bãi.",
    });
  } finally {
    client.release();
  }
};

// ============================================================
// 2. POST /api/kiosk/scan-out - Quét QR xác nhận xe rời bãi & tính tiền
// ============================================================
export const scanOut = async (req: AuthRequest, res: Response): Promise<void> => {
  const client = await pool.connect();
  let clientReleased = false;
  const releaseClient = () => {
    if (!clientReleased) {
      clientReleased = true;
      client.release();
    }
  };
  try {
    const { ticket_code, reservation_id, slot_code, parking_lot_id } = req.body;
    let resId = extractReservationId(reservation_id || ticket_code);

    await client.query("BEGIN");

    // Nếu không có ID đơn, cho phép tìm theo mã ô đỗ đang 'occupied' của bãi xe
    if (!resId && slot_code && parking_lot_id) {
      const findSlotRes = await client.query(`
        SELECT r.id 
        FROM reservations r
        JOIN slots s ON s.id = r.slot_id
        WHERE s.parking_lot_id = $1 AND s.code = $2 AND r.status = 'entered'
        ORDER BY r.id DESC LIMIT 1;
      `, [parking_lot_id, slot_code]);
      if (findSlotRes.rows.length > 0) {
        resId = Number(findSlotRes.rows[0].id);
      }
    }

    if (!resId) {
      await client.query("ROLLBACK");
      res.status(400).json({
        success: false,
        code: "INVALID_IDENTIFIER",
        message: "Vui lòng cung cấp mã vé hoặc thông tin ô đỗ để xuất bãi.",
      });
      return;
    }

    // Lấy thông tin đơn đặt chỗ & session
    const resSql = `
      SELECT 
        r.id,
        r.user_id,
        r.parking_lot_id,
        r.slot_id,
        r.status,
        r.deposit_amount,
        r.hourly_rate,
        r.voucher_code,
        r.discount_amount,
        r.start_time,
        r.expected_end_time,
        s.code AS slot_code,
        l.name AS lot_name,
        v.license_plate,
        v.vehicle_name,
        u.full_name AS customer_name,
        ps.id AS session_id,
        COALESCE(ps.check_in_at, r.updated_at, NOW() - INTERVAL '1 hour') AS check_in_at
      FROM reservations r
      JOIN slots s ON s.id = r.slot_id
      JOIN parking_lots l ON l.id = r.parking_lot_id
      LEFT JOIN vehicles v ON v.id = r.vehicle_id
      JOIN users u ON u.id = r.user_id
      LEFT JOIN parking_sessions ps ON ps.reservation_id = r.id
      WHERE r.id = $1
      FOR UPDATE OF r, s;
    `;
    const resResult = await client.query(resSql, [resId]);

    if (resResult.rows.length === 0) {
      await client.query("ROLLBACK");
      res.status(404).json({
        success: false,
        message: `Không tìm thấy đơn đặt chỗ #${resId}.`,
      });
      return;
    }

    const r = resResult.rows[0];

    if (parking_lot_id && Number(r.parking_lot_id) !== Number(parking_lot_id)) {
      await client.query("ROLLBACK");
      res.status(400).json({
        success: false,
        code: "WRONG_PARKING_LOT",
        message: `Vé này thuộc "${r.lot_name}", không hợp lệ tại bãi hiện tại!`,
      });
      return;
    }

    if (!(await canManagerAccessLot(client, req.user, Number(r.parking_lot_id)))) {
      await client.query("ROLLBACK");
      res.status(403).json({
        success: false,
        code: "FORBIDDEN_LOT",
        message: "Bạn không có quyền xác nhận ra bãi cho bãi đỗ xe này.",
      });
      return;
    }

    if (r.status !== "entered") {
      await client.query("ROLLBACK");
      res.status(400).json({
        success: false,
        message: `Đơn này hiện không ở trạng thái đang trong bãi (Trạng thái hiện tại: ${r.status}).`,
      });
      return;
    }

    // ================= TÍNH TOÁN THỜI GIAN & CHI PHÍ (PHẠT MỖI 5 PHÚT QUÁ GIỜ) =================
    const platformConfig = await loadPlatformConfig(client);
    const checkOutTime = new Date();
    const summary = calculateCheckoutSummary(r, checkOutTime, platformConfig);
    const confirmCash = req.body?.confirm_cash === true;

    // Nếu cần thu thêm tiền (do vượt tiền cọc / phát sinh phạt quá giờ) và bảo vệ chưa xác nhận thu tiền mặt ->
    // trả connection DB trước khi gọi SePay API để không giữ pool connection qua lời gọi HTTP ngoài.
    if (summary.additional_fee > 0 && !confirmCash) {
      await client.query("COMMIT");
      releaseClient();

      let payment: CheckoutBankAttempt | null = null;
      let qrError: string | undefined;
      try {
        payment = await createOrReuseCheckoutBankAttempt(summary);
      } catch (err) {
        console.warn("[Kiosk] Không tạo được QR SePay khi ra bãi:", err);
        qrError = "Chưa kết nối được SePay API để sinh mã QR chuyển khoản. Có thể thanh toán qua Ví EZ-Space hoặc xác nhận thu tại cổng.";
      }

      res.json({
        success: true,
        payment_required: true,
        message:
          summary.overdue_fee > 0
            ? `Xe quá giờ ${summary.overdue_minutes} phút (${summary.overdue_blocks} mốc ${summary.penalty_block_minutes}p, phạt ${summary.overdue_fee.toLocaleString("vi-VN")}đ). Cần thanh toán thêm ${summary.additional_fee.toLocaleString("vi-VN")}đ qua mã QR trước khi mở cổng.`
            : `Cần thanh toán thêm ${summary.additional_fee.toLocaleString("vi-VN")}đ qua mã QR trước khi mở cổng.`,
        data: {
          ...summary,
          status: "payment_required",
          payment,
          ...(qrError ? { qr_error: qrError } : {}),
        },
      });
      return;
    }

    const guardId = req.user?.id || 2;
    await finalizeCheckout(client, r.id, {
      totalParkingFee: summary.total_amount,
      additionalFee: summary.additional_fee,
      refundFee: summary.refund_fee,
      overdueFee: summary.overdue_fee,
      overdueMinutes: summary.overdue_minutes,
      provider: "card",
      transactionRef: `TX-FINAL-${r.id}-${Date.now()}`,
      guardId,
    });

    await client.query("COMMIT");

    res.json({
      success: true,
      payment_required: false,
      message:
        summary.refund_fee > 0
          ? `Xe đã rời bãi thành công! Đã hoàn ${summary.refund_fee.toLocaleString("vi-VN")}đ tiền cọc dư về Ví EZ-Space.`
          : "Xe đã rời bãi thành công. Ô đỗ đã được giải phóng!",
      data: {
        ...summary,
        status: "completed",
      },
    });
  } catch (error) {
    if (!clientReleased) {
      await client.query("ROLLBACK").catch(() => {});
    }
    console.error("[Kiosk] Lỗi khi xử lý xe rời bãi:", error);
    res.status(500).json({
      success: false,
      message: "Lỗi máy chủ khi xử lý xe rời bãi.",
    });
  } finally {
    releaseClient();
  }
};

// ============================================================
// 3. GET /api/kiosk/sessions - Danh sách xe đang trong bãi / chuẩn bị đến
// ============================================================
export const getActiveSessions = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { parking_lot_id, status } = req.query;

    let filterSql = "WHERE 1=1";
    const params: any[] = [];

    if (parking_lot_id !== undefined && String(parking_lot_id).trim() !== "") {
      const parsedLotId = Number(parking_lot_id);
      if (!Number.isSafeInteger(parsedLotId) || parsedLotId <= 0) {
        res.status(400).json({ success: false, message: "parking_lot_id không hợp lệ." });
        return;
      }
      params.push(parsedLotId);
      filterSql += ` AND r.parking_lot_id = $${params.length}`;
    }

    if (req.user?.role === "manager") {
      params.push(Number(req.user.id));
      filterSql += ` AND EXISTS (SELECT 1 FROM parking_lot_managers pm WHERE pm.parking_lot_id = r.parking_lot_id AND pm.manager_id = $${params.length})`;
    }

    if (status === "entered") {
      filterSql += " AND r.status = 'entered'";
    } else if (status === "paid") {
      filterSql += " AND r.status = 'paid'";
    } else {
      filterSql += " AND r.status IN ('paid', 'entered')";
    }

    const sql = `
      SELECT 
        r.id AS reservation_id,
        r.parking_lot_id,
        l.name AS lot_name,
        r.slot_id,
        s.code AS slot_code,
        s.slot_type,
        v.license_plate,
        v.vehicle_name,
        v.vehicle_type,
        u.full_name AS customer_name,
        u.phone AS customer_phone,
        r.status,
        r.deposit_amount,
        r.hourly_rate,
        r.arrival_expires_at,
        ps.id AS session_id,
        ps.check_in_at,
        r.created_at
      FROM reservations r
      JOIN slots s ON s.id = r.slot_id
      JOIN parking_lots l ON l.id = r.parking_lot_id
      LEFT JOIN vehicles v ON v.id = r.vehicle_id
      JOIN users u ON u.id = r.user_id
      LEFT JOIN parking_sessions ps ON ps.reservation_id = r.id AND ps.status = 'active'
      ${filterSql}
      ORDER BY 
        CASE WHEN r.status = 'entered' THEN 1 ELSE 2 END,
        r.id DESC;
    `;

    const { rows } = await query(sql, params);
    res.json({
      success: true,
      data: rows,
    });
  } catch (error) {
    console.error("[Kiosk] Lỗi khi lấy danh sách phiên đỗ xe:", error);
    res.status(500).json({
      success: false,
      message: "Lỗi máy chủ khi lấy danh sách phiên đỗ xe.",
    });
  }
};

// ============================================================
// 4. GET /api/kiosk/stats - Thống kê nhanh tại trạm Kiosk
// ============================================================
export const getKioskStats = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const lotId = req.query.parking_lot_id !== undefined ? Number(req.query.parking_lot_id) : 1;
    if (!Number.isSafeInteger(lotId) || lotId <= 0) {
      res.status(400).json({ success: false, message: "parking_lot_id không hợp lệ." });
      return;
    }
    if (req.user?.role === "manager") {
      const check = await query(
        "SELECT 1 FROM parking_lot_managers WHERE parking_lot_id = $1 AND manager_id = $2 LIMIT 1",
        [lotId, Number(req.user.id)],
      );
      if (!check.rowCount) {
        res.status(403).json({ success: false, message: "Bạn không có quyền xem thống kê bãi đỗ xe này." });
        return;
      }
    }

    const sql = `
      SELECT 
        COUNT(CASE WHEN status = 'available' THEN 1 END) AS available,
        COUNT(CASE WHEN status = 'holding' THEN 1 END) AS holding,
        COUNT(CASE WHEN status = 'occupied' THEN 1 END) AS occupied,
        COUNT(id) AS total_slots
      FROM slots
      WHERE parking_lot_id = $1 AND is_active = TRUE;
    `;
    const slotStats = await query(sql, [lotId]);

    const sessionSql = `
      SELECT 
        COUNT(CASE WHEN r.status = 'paid' THEN 1 END) AS awaiting_arrival,
        COUNT(CASE WHEN r.status = 'entered' THEN 1 END) AS currently_parked,
        COUNT(CASE WHEN r.status = 'completed' AND r.updated_at >= CURRENT_DATE THEN 1 END) AS completed_today
      FROM reservations r
      WHERE r.parking_lot_id = $1;
    `;
    const sessionStats = await query(sessionSql, [lotId]);

    res.json({
      success: true,
      data: {
        lot_id: Number(lotId),
        slots: {
          total: Number(slotStats.rows[0]?.total_slots || 0),
          available: Number(slotStats.rows[0]?.available || 0),
          holding: Number(slotStats.rows[0]?.holding || 0),
          occupied: Number(slotStats.rows[0]?.occupied || 0),
        },
        traffic: {
          awaiting_arrival: Number(sessionStats.rows[0]?.awaiting_arrival || 0),
          currently_parked: Number(sessionStats.rows[0]?.currently_parked || 0),
          completed_today: Number(sessionStats.rows[0]?.completed_today || 0),
        },
      },
    });
  } catch (error) {
    console.error("[Kiosk] Lỗi thống kê Kiosk:", error);
    res.status(500).json({ success: false, message: "Lỗi máy chủ" });
  }
};
