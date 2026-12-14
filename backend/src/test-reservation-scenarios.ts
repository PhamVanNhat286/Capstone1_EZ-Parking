import { randomUUID } from "node:crypto";
import { pool } from "./config/db";
import { holdSpot, payDeposit, getReservationById, getMyReservations, cancelReservation, getCheckoutQuote, payCheckoutWallet } from "./controllers/reservation.controller";
import { confirmDeposit, withPaymentTransaction } from "./payment/reservation";
import { getLotSlots } from "./controllers/lot.controller";
import { scanIn, scanOut } from "./kiosk/kiosk.controller";
import { getRelocationOptions, switchReservationSlot, requestOccupiedSlotRefund } from "./controllers/relocation.controller";

// Integration check against the configured local DB. Every row uses a private lot and is removed.
type Result = { status: number; body: any };
async function call(handler: any, user: any, body: any = {}, params: any = {}, query: any = {}): Promise<Result> {
  const result: Result = { status: 200, body: null };
  const res = {
    status(code: number) { result.status = code; return this; },
    json(value: any) { result.body = value; return this; },
  };
  await handler({ user, body, params, query }, res);
  return result;
}
function expect(label: string, result: Result, status: number) {
  if (result.status !== status) throw new Error(`${label}: expected ${status}, got ${result.status}: ${JSON.stringify(result.body)}`);
  console.log(`PASS ${label}`);
  return result.body?.data;
}
const hours = (n: number) => new Date(Date.now() + n * 3_600_000).toISOString();

async function main() {
  const tag = randomUUID().slice(0, 8);
  const userIds: number[] = [];
  let lotId: number | undefined;
  const slotIds: number[] = [];
  try {
    for (let i = 0; i < 3; i++) {
      const { rows } = await pool.query(
        "INSERT INTO users(full_name,email,password_hash,role,wallet_balance) VALUES($1,$2,'test-only','customer',500000) RETURNING id",
        [`Integration ${tag}`, `integration-${tag}-${i}@example.invalid`]
      );
      userIds.push(Number(rows[0].id));
    }
    const users = userIds.map(id => ({ id, email: "test@example.invalid", role: "customer" }));
    const payBank = async (reservationId: number, ref: string) => {
      const status = await withPaymentTransaction((client) =>
        confirmDeposit(client, reservationId, "bank", ref, 50_000)
      );
      if (status !== "success") throw new Error(`bank deposit failed for #${reservationId}: ${status}`);
      console.log(`PASS thanh toán cọc ngân hàng #${reservationId}`);
    };
    const { rows: lotRows } = await pool.query(
      "INSERT INTO parking_lots(name,address,status) VALUES($1,'Integration test','active') RETURNING id",
      [`Integration test ${tag}`]
    );
    lotId = Number(lotRows[0].id);
    for (let i = 0; i < 3; i++) {
      const { rows } = await pool.query(
        "INSERT INTO slots(parking_lot_id,code,row_index,col_index,slot_type) VALUES($1,$2,$3,0,'standard') RETURNING id",
        [lotId, `T-${i}`, i]
      );
      slotIds.push(Number(rows[0].id));
    }
    await pool.query("INSERT INTO pricing_rules(parking_lot_id,name,hourly_rate) VALUES($1,'test',20000)", [lotId]);
    const vehicleIds: number[] = [];
    for (let i = 0; i < 3; i++) {
      const { rows } = await pool.query(
        "INSERT INTO vehicles(user_id,license_plate,vehicle_type) VALUES($1,$2,'Sedan') RETURNING id",
        [userIds[i === 2 ? 0 : i], `TEST-${tag}-${i}`]
      );
      vehicleIds.push(Number(rows[0].id));
    }
    const hold = (u: number, v: number, s: number, start: string, end: string) =>
      call(holdSpot, users[u], { parking_lot_id: lotId, slot_id: slotIds[s], vehicle_id: vehicleIds[v], start_time: start, expected_end_time: end });

    expect("dưới một giờ bị từ chối", await hold(0, 0, 0, hours(3), hours(3.5)), 400);
    expect("không được đặt bằng xe của tài khoản khác", await hold(1, 0, 0, hours(3), hours(4)), 400);
    const a = expect("xe A đặt ô 0", await hold(0, 0, 0, hours(3), hours(4)), 201);
    expect("xe B không được đặt trùng ô, trùng giờ", await hold(1, 1, 0, hours(3.5), hours(4.5)), 409);
    expect("xe A không được giữ ô khác trùng giờ", await hold(0, 0, 1, hours(3.5), hours(4.5)), 409);
    const b = expect("xe B đặt cùng ô sát giờ ra của A", await hold(1, 1, 0, a.expected_end_time, hours(5)), 201);
    expect("xe thứ hai cùng tài khoản được đặt cùng lúc ở ô khác", await hold(0, 2, 1, hours(3), hours(4)), 201);
    expect("người khác không thanh toán hộ đơn A", await call(payDeposit, users[1], {}, { id: a.reservation_id }), 403);
    expect("cổng payDeposit từ chối giả mạo bank", await call(payDeposit, users[0], { provider: "bank" }, { id: a.reservation_id }), 400);
    expect("chủ đơn thanh toán cọc bằng ví", await call(payDeposit, users[0], { provider: "wallet", transaction_ref: `TEST-${tag}` }, { id: a.reservation_id }), 200);
    expect("quét vé sớm hơn 20 phút bị từ chối", await call(scanIn, users[0], { reservation_id: a.reservation_id, parking_lot_id: lotId }), 400);
    expect("vé xem được sau khi thanh toán", await call(getReservationById, users[0], {}, { id: a.reservation_id }), 200);
    expect("người lạ không được xem vé của người khác (IDOR)", await call(getReservationById, users[1], {}, { id: a.reservation_id }), 403);
    const list = expect("danh sách ô có lịch của nhiều người", await call(getLotSlots, users[0], {}, { id: lotId }), 200);
    const slot = list.find((item: any) => Number(item.id) === slotIds[0]);
    if (slot?.booked_intervals?.length !== 2 || !slot.booked_intervals.some((item: any) => item.isMine)) {
      throw new Error(`booked_intervals missing: ${JSON.stringify(slot)}`);
    }
    console.log("PASS lịch hai người và nhãn lịch của tôi");

    // Real scan flow: starts soon enough for the 20-minute early-entry rule.
    const soon = expect("đặt vé vào bãi trong 10 phút", await hold(1, 1, 2, hours(1 / 6), hours(7 / 6)), 201);
    expect("chưa thanh toán không được vào", await call(scanIn, users[1], { reservation_id: soon.reservation_id, parking_lot_id: lotId }), 400);
    expect("thanh toán vé vào bãi", await call(payDeposit, users[1], { provider: "wallet", transaction_ref: `TEST-${tag}-2` }, { id: soon.reservation_id }), 200);
    expect("quét vé vào sớm 10 phút", await call(scanIn, users[1], { reservation_id: soon.reservation_id, parking_lot_id: lotId }), 200);
    expect("quét vào lần hai bị từ chối", await call(scanIn, users[1], { reservation_id: soon.reservation_id, parking_lot_id: lotId }), 400);
    const exit = expect("quét vé ra sớm", await call(scanOut, users[1], { reservation_id: soon.reservation_id }), 200);
    if (exit.booked_hours !== 1 || exit.overdue_hours !== 0) throw new Error(`wrong early-exit fee: ${JSON.stringify(exit)}`);
    console.log("PASS ra sớm vẫn tính đủ giờ đặt");

    // Simulate an expired hold without waiting ten minutes.
    const expiring = expect("tạo lượt giữ để kiểm tra hết hạn", await hold(0, 0, 2, hours(7), hours(8)), 201);
    await pool.query("UPDATE reservations SET hold_expires_at=NOW()-INTERVAL '1 minute' WHERE id=$1", [expiring.reservation_id]);
    expect("giữ chỗ hết hạn không thanh toán được", await call(payDeposit, users[0], {}, { id: expiring.reservation_id }), 400);
    expect("người khác có thể đặt lại giờ của hold hết hạn", await hold(1, 1, 2, hours(7), hours(8)), 201);

    const race = await Promise.all([hold(0, 0, 2, hours(9), hours(10)), hold(1, 1, 2, hours(9), hours(10))]);
    if (race.map(x => x.status).sort().join(",") !== "201,409") throw new Error(`same-slot race: ${race.map(x => x.status)}`);
    console.log("PASS hai người giữ cùng ô đồng thời chỉ một thành công");

    const carRace = await Promise.all([hold(0, 0, 1, hours(11), hours(12)), hold(0, 0, 2, hours(11), hours(12))]);
    if (carRace.map(x => x.status).sort().join(",") !== "201,409") throw new Error(`same-car race: ${carRace.map(x => x.status)}`);
    console.log("PASS một xe giữ hai ô đồng thời chỉ một thành công");
    expect("đặt dài hơn 24 giờ", await hold(1, 1, 1, hours(14), hours(40)), 201);

    const oldCar = expect("khách trước đặt ô 0", await hold(0, 0, 0, hours(0.1), hours(1.1)), 201);
    const nextCar = expect("khách sau đặt sát lượt trước", await hold(1, 1, 0, oldCar.expected_end_time, hours(2.1)), 201);
    const earlierHold = await pool.query("SELECT status FROM reservations WHERE id=$1", [b.reservation_id]);
    if (earlierHold.rows[0]?.status !== "holding") throw new Error("giữ lượt mới khác giờ đã hủy nhầm lượt cũ");
    console.log("PASS nhiều lượt giữ khác giờ trên cùng ô không hủy nhau");
    await payBank(oldCar.reservation_id, `TEST-${tag}-OLD`);
    await payBank(nextCar.reservation_id, `TEST-${tag}-NEXT`);
    expect("khách trước vào bãi", await call(scanIn, users[0], { reservation_id: oldCar.reservation_id }), 200);
    const cancelledFuture = expect("đặt thêm lượt tương lai để thử hủy", await hold(1, 1, 0, hours(5), hours(6)), 201);
    await payBank(cancelledFuture.reservation_id, `TEST-${tag}-FUT`);
    expect("hủy lượt tương lai", await call(cancelReservation, users[1], {}, { id: cancelledFuture.reservation_id }), 200);
    const physical = await pool.query("SELECT status FROM slots WHERE id=$1", [slotIds[0]]);
    if (physical.rows[0]?.status !== "occupied") throw new Error("hủy vé tương lai đã xóa trạng thái xe đang đỗ");
    console.log("PASS hủy vé tương lai không làm ô có xe thành ô trống");
    await pool.query("UPDATE reservations SET start_time=NOW()-INTERVAL '2 hours', expected_end_time=NOW()-INTERVAL '1 minute' WHERE id=$1", [oldCar.reservation_id]);
    await pool.query("UPDATE reservations SET start_time=NOW()-INTERVAL '1 minute' WHERE id=$1", [nextCar.reservation_id]);
    const moveOptions = expect("khách sau thấy ô thay thế khi xe trước quá giờ", await call(getRelocationOptions, users[1], {}, { id: nextCar.reservation_id }), 200);
    if (!moveOptions.needsMove || !moveOptions.options.length) throw new Error(`relocation missing: ${JSON.stringify(moveOptions)}`);
    expect("người lạ không đổi ô của khách sau", await call(switchReservationSlot, users[0], { slot_id: moveOptions.options[0].id }, { id: nextCar.reservation_id }), 409);
    expect("khách sau đồng ý đổi ô", await call(switchReservationSlot, users[1], { slot_id: moveOptions.options[0].id }, { id: nextCar.reservation_id }), 200);
    expect("vé đã đổi ô vào bãi", await call(scanIn, users[1], { reservation_id: nextCar.reservation_id }), 200);
    expect("vé đã đổi ô ra bãi", await call(scanOut, users[1], { reservation_id: nextCar.reservation_id, confirm_cash: true }), 200);
    const lateExit = expect("xe trước ra quá giờ", await call(scanOut, users[0], { reservation_id: oldCar.reservation_id }), 200);
    if (lateExit.overdue_minutes < 1 || lateExit.overdue_blocks < 1 || lateExit.overdue_fee < 5000) {
      throw new Error(`overdue 5-min penalty missing: ${JSON.stringify(lateExit)}`);
    }
    if (lateExit.status === "payment_required") {
      expect("xác nhận thu phần chênh lệch khi ra quá giờ", await call(scanOut, users[0], { reservation_id: oldCar.reservation_id, confirm_cash: true }), 200);
    }
    console.log("PASS tính tiền phạt theo mốc 5 phút khi ra quá giờ");

    // Kịch bản quá giờ vượt cọc 50k -> yêu cầu QR thanh toán, sau đó thanh toán qua ví
    const heavyLate = expect("đặt 2 giờ để thử quá giờ vượt cọc", await hold(0, 0, 2, hours(0.1), hours(2.1)), 201);
    await payBank(heavyLate.reservation_id, `TEST-${tag}-HEAVY`);
    expect("xe vào bãi cho kịch bản phạt vượt cọc", await call(scanIn, users[0], { reservation_id: heavyLate.reservation_id }), 200);
    await pool.query("UPDATE reservations SET start_time=NOW()-INTERVAL '3 hours 20 minutes', expected_end_time=NOW()-INTERVAL '12 minutes' WHERE id=$1", [heavyLate.reservation_id]);
    const quote = expect("xem báo giá quá giờ 12 phút (3 mốc 5p = 15k)", await call(getCheckoutQuote, users[0], {}, { id: heavyLate.reservation_id }), 200);
    if (quote.overdue_blocks !== 3 || quote.overdue_fee !== 15000 || quote.additional_fee <= 0) {
      throw new Error(`checkout quote mismatch: ${JSON.stringify(quote)}`);
    }
    const scanOutNeedsQr = await call(scanOut, users[0], { reservation_id: heavyLate.reservation_id });
    if (scanOutNeedsQr.status !== 200 || !scanOutNeedsQr.body?.payment_required || scanOutNeedsQr.body?.data?.status !== "payment_required") {
      throw new Error(`expected payment_required on heavy overdue scanOut: ${JSON.stringify(scanOutNeedsQr.body)}`);
    }
    console.log("PASS quét ra vượt cọc yêu cầu thanh toán QR trước khi mở cổng");
    const paidCheckout = expect("thanh toán phần phạt vượt cọc bằng ví", await call(payCheckoutWallet, users[0], {}, { id: heavyLate.reservation_id }), 200);
    if (paidCheckout.status !== "completed" || paidCheckout.additional_fee !== quote.additional_fee) {
      throw new Error(`checkout wallet settlement mismatch: ${JSON.stringify(paidCheckout)}`);
    }
    console.log("PASS thanh toán phí phạt ra bãi và tự động giải phóng ô");

    const noSlot = expect("khách đặt ô để kiểm tra hoàn cọc", await hold(1, 1, 2, hours(0.1), hours(1.1)), 201);
    await payBank(noSlot.reservation_id, `TEST-${tag}-NOSLOT`);
    await pool.query("UPDATE reservations SET start_time=NOW()-INTERVAL '1 minute' WHERE id=$1", [noSlot.reservation_id]);
    await pool.query("UPDATE slots SET status='occupied' WHERE parking_lot_id=$1", [lotId]);
    const none = expect("không có ô thay thế", await call(getRelocationOptions, users[1], {}, { id: noSlot.reservation_id }), 200);
    if (!none.needsMove || none.options.length) throw new Error(`expected no alternative: ${JSON.stringify(none)}`);
    expect("người lạ không yêu cầu hoàn cọc", await call(requestOccupiedSlotRefund, users[0], {}, { id: noSlot.reservation_id }), 409);
    expect("khách yêu cầu hoàn cọc vào ví", await call(requestOccupiedSlotRefund, users[1], {}, { id: noSlot.reservation_id }), 200);
    const refund = await pool.query("SELECT status FROM payments WHERE reservation_id=$1 AND payment_type='refund'", [noSlot.reservation_id]);
    if (refund.rows[0]?.status !== "refunded") throw new Error(`refund was not refunded: ${JSON.stringify(refund.rows)}`);
    expect("vé đã hoàn cọc không được quét vào bãi", await call(scanIn, users[1], { reservation_id: noSlot.reservation_id, parking_lot_id: lotId }), 400);
    console.log("PASS hoàn cọc vào ví & chặn quét vé đã hoàn cọc");
    await pool.query("UPDATE slots SET status='available' WHERE id=$1", [slotIds[2]]);
    const unpaidCancelled = expect("tạo lượt giữ để thử lịch sử hủy trước cọc", await hold(0, 0, 2, hours(17), hours(18)), 201);
    expect("hủy giữ chỗ chưa trả cọc", await call(cancelReservation, users[0], {}, { id: unpaidCancelled.reservation_id }), 200);
    const cancelledHistory = expect("lọc lịch sử hủy của khách", await call(getMyReservations, users[1], {}, {}, { status: "cancelled" }), 200);
    const refundedOccupiedHistory = cancelledHistory.find((item: any) => item.id === noSlot.reservation_id);
    if (refundedOccupiedHistory?.status !== "refunded" || refundedOccupiedHistory.deposit_provider !== "bank") {
      throw new Error(`occupied-slot refund missing from history: ${JSON.stringify(refundedOccupiedHistory)}`);
    }
    if (!cancelledHistory.some((item: any) => item.id === cancelledFuture.reservation_id && item.status === "refunded")) {
      throw new Error("paid cancellation missing from history");
    }
    const ownHistory = expect("khách thấy đơn hủy chưa cọc", await call(getMyReservations, users[0], {}, {}, { status: "cancelled" }), 200);
    if (!ownHistory.some((item: any) => item.id === unpaidCancelled.reservation_id && item.status === "cancelled") ||
        ownHistory.some((item: any) => item.id === noSlot.reservation_id)) {
      throw new Error("cancelled history missing or contains another user's reservation");
    }
    expect("không đăng nhập không xem được lịch sử", await call(getMyReservations, null), 401);
    console.log("PASS lịch sử hủy, chờ hoàn và phạm vi tài khoản");
    await payBank(b.reservation_id, `TEST-${tag}-LATE`);
    await pool.query("UPDATE reservations SET start_time=NOW()-INTERVAL '1 hour', expected_end_time=NOW()+INTERVAL '1 hour', arrival_expires_at=NOW()-INTERVAL '1 minute' WHERE id=$1", [b.reservation_id]);
    const missed = await call(scanIn, users[1], { reservation_id: b.reservation_id, parking_lot_id: lotId });
    expect("đến quá hạn 20 phút không được quét vé", missed, 400);
    if (missed.body?.code !== "ARRIVAL_DEADLINE_EXPIRED") throw new Error(`wrong late-arrival reason: ${JSON.stringify(missed.body)}`);
  } finally {
    if (lotId) {
      await pool.query("DELETE FROM bank_payment_attempts WHERE booking_id IN (SELECT 'EZ-' || id::text FROM reservations WHERE parking_lot_id=$1)", [lotId]);
      await pool.query("DELETE FROM qr_tickets WHERE reservation_id IN (SELECT id FROM reservations WHERE parking_lot_id=$1)", [lotId]);
      await pool.query("DELETE FROM parking_sessions WHERE reservation_id IN (SELECT id FROM reservations WHERE parking_lot_id=$1)", [lotId]);
      await pool.query("DELETE FROM payments WHERE reservation_id IN (SELECT id FROM reservations WHERE parking_lot_id=$1)", [lotId]);
      await pool.query("DELETE FROM audit_logs WHERE parking_lot_id=$1", [lotId]);
      await pool.query("DELETE FROM reservations WHERE parking_lot_id=$1", [lotId]);
      await pool.query("DELETE FROM pricing_rules WHERE parking_lot_id=$1", [lotId]);
      await pool.query("DELETE FROM slots WHERE parking_lot_id=$1", [lotId]);
      await pool.query("DELETE FROM parking_lots WHERE id=$1", [lotId]);
    }
    for (const id of userIds) {
      await pool.query("DELETE FROM wallet_transactions WHERE user_id=$1", [id]);
      await pool.query("DELETE FROM vehicles WHERE user_id=$1", [id]);
      await pool.query("DELETE FROM users WHERE id=$1", [id]);
    }
    if (lotId) {
      const remaining = await pool.query("SELECT COUNT(*)::int AS count FROM parking_lots WHERE id=$1", [lotId]);
      if (remaining.rows[0].count !== 0) throw new Error("test lot was not removed");
      console.log("PASS dọn sạch bãi và tài khoản thử");
    }
    await pool.end();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
