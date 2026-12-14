import type { PoolClient } from 'pg';
import { entryOpensAt } from '../config/booking-policy';
import { loadPlatformConfig } from '../config/platform-config';
import { calculateCheckoutSummary } from '../payment/checkout';

export class PartnerError extends Error {
  constructor(public status: number, message: string) { super(message); }
}
export const id = (value: unknown) => {
  if (typeof value === 'number' && !Number.isSafeInteger(value)) throw new PartnerError(400, 'Mã số lớn phải được truyền dưới dạng chuỗi.');
  const result = String(value ?? '');
  if (!/^[1-9]\d*$/.test(result) || BigInt(result) > 9223372036854775807n) throw new PartnerError(400, 'Mã bản ghi không hợp lệ.');
  return result;
};
const text = (value: unknown, max: number, label: string) => {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max) throw new PartnerError(400, `${label} cần từ 1 đến ${max} ký tự.`);
  return value.trim();
};
const optional = (value: unknown, max: number, label: string) => value === null || value === undefined || value === '' ? null : text(value, max, label);
const number = (value: unknown, min: number, max: number, label: string, integer = false) => {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max || (integer && !Number.isInteger(value))) throw new PartnerError(400, `${label} không hợp lệ.`);
  return value;
};
const time = (value: unknown) => {
  if (value === null || value === '') return null;
  if (typeof value !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(value)) throw new PartnerError(400, 'Giờ không hợp lệ.');
  return value;
};
const date = (value: unknown) => {
  if (value === null || value === '') return null;
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(Date.parse(`${value}T00:00:00Z`)) || new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) !== value) throw new PartnerError(400, 'Ngày không hợp lệ.');
  return value;
};
export function assertVersion(row: Record<string, any>, expected: unknown) {
  if (typeof expected !== 'string' || !Number.isFinite(Date.parse(expected))) throw new PartnerError(400, 'Thiếu phiên bản bản ghi. Hãy tải lại dữ liệu.');
  if (new Date(row.updated_at).getTime() !== Date.parse(expected)) throw new PartnerError(409, 'Dữ liệu đã được thay đổi. Hãy làm mới trước khi lưu lại.');
}

export async function requireManager(client: PoolClient, managerId: string, lock = false) {
  const result = await client.query(`SELECT id,full_name,email,phone,role,status,avatar_url,created_at,updated_at FROM users WHERE id=$1 AND role='manager' AND status='active'${lock ? ' FOR SHARE' : ''}`, [managerId]);
  if (!result.rowCount) throw new PartnerError(403, 'Chỉ tài khoản quản lý đang hoạt động được truy cập Partner.');
  return result.rows[0];
}
async function ownLot(client: PoolClient, managerId: string, lotId: string) {
  const assignment = await client.query('SELECT id FROM parking_lot_managers WHERE parking_lot_id=$1 AND manager_id=$2 FOR SHARE', [lotId, managerId]);
  if (!assignment.rowCount) throw new PartnerError(403, 'Bạn không được phân công quản lý bãi này.');
  const result = await client.query('SELECT * FROM parking_lots WHERE id=$1 FOR UPDATE', [lotId]);
  if (!result.rowCount) throw new PartnerError(404, 'Không tìm thấy bãi đỗ.');
  return result.rows[0];
}

// Do not send credentials, QR hashes, OTPs or payment provider payloads to the browser.
export function publicJson(value: any): any {
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map(publicJson);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.entries(value).filter(([key]) => !/password|secret|token|authorization|raw_ipn_payload|otp_code/i.test(key)).map(([key, item]) => [key, publicJson(item)]));
}
const numericFields = new Set(['capacity', 'row_index', 'col_index', 'latitude', 'longitude', 'hourly_rate', 'surcharge', 'deposit_amount', 'total_amount', 'amount', 'final_amount']);
const priceColumns = 'id,parking_lot_id,name,start_time,end_time,hourly_rate,surcharge,effective_from::text,effective_to::text,created_at,updated_at';
export function publicRows(rows: Record<string, any>[]) {
  return rows.map(row => publicJson(Object.fromEntries(Object.entries(row).map(([key, value]) => [key, value !== null && numericFields.has(key) ? Number(value) : value]))));
}

export async function loadSnapshot(client: PoolClient, managerId: string) {
  const manager = await requireManager(client, managerId);
  const lots = (await client.query('SELECT l.* FROM parking_lots l JOIN parking_lot_managers m ON m.parking_lot_id=l.id WHERE m.manager_id=$1 ORDER BY l.id', [managerId])).rows;
  const lotIds = lots.map(lot => lot.id);
  const scoped = async (table: string, columns = '*') => (await client.query(`SELECT ${columns} FROM ${table} WHERE parking_lot_id=ANY($1::bigint[]) ORDER BY id`, [lotIds])).rows;
  const reservations = await scoped('reservations');
  const reservationIds = reservations.map(row => row.id);
  const related = async (table: string, columns = '*') => (await client.query(`SELECT ${columns} FROM ${table} WHERE reservation_id=ANY($1::bigint[]) ORDER BY id`, [reservationIds])).rows;
  const payments = await related('payments', 'id,reservation_id,provider,transaction_ref,payment_type,amount,status,response_code,ipn_received_at,paid_at,created_at,updated_at');
  const tickets = await related('qr_tickets', 'id,reservation_id,status,issued_at,used_at,expires_at,created_at');
  const sessions = await related('parking_sessions');
  const assignments = await scoped('parking_lot_managers');
  const audit = (await client.query('SELECT * FROM audit_logs WHERE parking_lot_id=ANY($1::bigint[]) OR (parking_lot_id IS NULL AND user_id=$2) ORDER BY id DESC', [lotIds, managerId])).rows;
  const history = await scoped('manager_history');
  const userIds = [...new Set([managerId, ...reservations.map(r => r.user_id), ...assignments.map(m => m.manager_id), ...sessions.flatMap(s => [s.checked_in_by, s.checked_out_by]), ...audit.map(a => a.user_id), ...history.map(h => h.manager_id)].filter(Boolean))];
  const users = (await client.query('SELECT id,full_name,email,phone,role,status,avatar_url,created_at,updated_at FROM users WHERE id=ANY($1::bigint[]) ORDER BY id', [userIds])).rows;
  const vehicles = (await client.query('SELECT * FROM vehicles WHERE id=ANY($1::bigint[]) ORDER BY id', [[...new Set(reservations.map(r => r.vehicle_id))]])).rows;
  const pricing = await scoped('pricing_rules', priceColumns);
  const data = {
    users, vehicles, parking_lots: lots, parking_lot_managers: assignments,
    parking_lot_vehicle_types: await scoped('parking_lot_vehicle_types'), slots: await scoped('slots'),
    pricing_rules: pricing, reservations, payments, qr_tickets: tickets, parking_sessions: sessions,
    audit_logs: audit, manager_history: history,
  };
  const platformConfig = await loadPlatformConfig(client);
  return {
    manager_id: String(manager.id),
    synced_at: new Date().toISOString(),
    commission_rate: platformConfig.commission_rate,
    data: Object.fromEntries(Object.entries(data).map(([table, rows]) => [table, publicRows(rows)])),
  };
}

const managerHistoryActions = new Set([
  'lot_created', 'lot_updated', 'slot_updated', 'pricing_updated', 'reservation_cancelled', 'report_viewed',
]);
async function log(client: PoolClient, manager: string, lot: string | null, action: string, table: string, entityId: string, before: any, after: any, note: string) {
  const values = [manager, lot, action, table, entityId, before === null ? null : JSON.stringify(publicJson(before)), JSON.stringify(publicJson(after)), note];
  await client.query('INSERT INTO audit_logs(user_id,parking_lot_id,action,entity_type,entity_id,old_value,new_value,note) VALUES($1,$2,$3,$4,$5,$6,$7,$8)', values);
  if (lot && managerHistoryActions.has(action)) {
    await client.query('INSERT INTO manager_history(manager_id,parking_lot_id,action_type,old_value,new_value,note) VALUES($1,$2,$3,$4,$5,$6)', [manager, lot, action, values[5], values[6], note]);
  }
}
// Column/table names below are application constants, never request input.
async function write(client: PoolClient, table: string, fields: Record<string, any>, recordId?: string) {
  const columns = Object.keys(fields), values = Object.values(fields);
  const returning = table === 'pricing_rules' ? priceColumns : '*';
  const sql = recordId
    ? `UPDATE ${table} SET ${columns.map((column, i) => `${column}=$${i + 1}`).join(',')},updated_at=NOW() WHERE id=$${values.length + 1} RETURNING ${returning}`
    : `INSERT INTO ${table}(${columns.join(',')}) VALUES(${values.map((_, i) => `$${i + 1}`).join(',')}) RETURNING ${returning}`;
  return (await client.query(sql, recordId ? [...values, recordId] : values)).rows[0];
}

export async function saveLot(client: PoolClient, manager: string, input: any, recordId?: string) {
  const before = recordId ? await ownLot(client, manager, recordId) : null;
  if (before) assertVersion(before, input.expected_updated_at);
  const requestedCapacity = number(input.capacity, 0, 2147483647, 'Sức chứa', true);
  const fields = {
    name: text(input.name, 150, 'Tên bãi'), address: text(input.address, 255, 'Địa chỉ'),
    description: optional(input.description, 20000, 'Mô tả'),
    latitude: input.latitude === null ? null : number(input.latitude, -90, 90, 'Vĩ độ'),
    longitude: input.longitude === null ? null : number(input.longitude, -180, 180, 'Kinh độ'),
    open_time: time(input.open_time), close_time: time(input.close_time),
    capacity: !recordId ? Math.max(20, requestedCapacity) : requestedCapacity,
  };
  if (!Array.isArray(input.vehicle_types) || input.vehicle_types.length === 0 || input.vehicle_types.some((v: unknown) => !['Sedan', 'SUV', 'EV'].includes(String(v)))) throw new PartnerError(400, 'Chọn loại xe Sedan, SUV hoặc EV.');
  if (before) {
    const count = (await client.query('SELECT COUNT(*) FROM slots WHERE parking_lot_id=$1', [recordId])).rows[0].count;
    if (fields.capacity < Number(count)) throw new PartnerError(409, 'Sức chứa không được thấp hơn số ô đã tạo.');
  }
  const after = await write(client, 'parking_lots', fields, recordId);
  const uniqueVehicleTypes: string[] = Array.from(new Set<string>(input.vehicle_types.map((v: unknown) => String(v))));
  await client.query('DELETE FROM parking_lot_vehicle_types WHERE parking_lot_id=$1', [after.id]);
  for (const type of uniqueVehicleTypes) await client.query('INSERT INTO parking_lot_vehicle_types(parking_lot_id,vehicle_type) VALUES($1,$2)', [after.id, type]);

  if (!recordId) {
    await client.query('INSERT INTO parking_lot_managers(parking_lot_id,manager_id) VALUES($1,$2)', [after.id, manager]);
    await client.query(`
      ALTER TABLE slots
        ADD COLUMN IF NOT EXISTS approval_status VARCHAR(20) NOT NULL DEFAULT 'approved',
        ADD COLUMN IF NOT EXISTS approved_by BIGINT REFERENCES users(id),
        ADD COLUMN IF NOT EXISTS approved_at TIMESTAMPTZ
    `);

    // Tự động tạo sẵn 20 ô đỗ sắp xếp theo lưới 4 hàng x 5 cột (A-01..D-05) ở trạng thái chờ Admin duyệt
    const vehicleToSlotType: Record<string, 'standard' | 'large' | 'ev_charging'> = {
      Sedan: 'standard',
      SUV: 'large',
      EV: 'ev_charging',
    };
    const slotTypesPool = uniqueVehicleTypes.map((v) => vehicleToSlotType[v] ?? 'standard');
    const rowLabels = ['A', 'B', 'C', 'D'];
    const rowSlotTypes: Array<'standard' | 'large' | 'ev_charging'> =
      slotTypesPool.length === 1
        ? [slotTypesPool[0], slotTypesPool[0], slotTypesPool[0], slotTypesPool[0]]
        : slotTypesPool.length === 2
          ? [slotTypesPool[0], slotTypesPool[0], slotTypesPool[1], slotTypesPool[1]]
          : [slotTypesPool[0], slotTypesPool[0], slotTypesPool[1], slotTypesPool[2]];

    for (let r = 0; r < 4; r++) {
      const slotType = rowSlotTypes[r];
      for (let c = 0; c < 5; c++) {
        const code = `${rowLabels[r]}-${String(c + 1).padStart(2, '0')}`;
        await client.query(
          `INSERT INTO slots (parking_lot_id, code, row_index, col_index, slot_type, status, is_active, approval_status, approved_by, approved_at)
           VALUES ($1, $2, $3, $4, $5::slot_type, 'unavailable'::slot_status, false, 'pending', NULL, NULL)`,
          [after.id, code, r, c, slotType]
        );
      }
    }
  }

  await log(client, manager, after.id, before ? 'lot_updated' : 'lot_created', 'parking_lots', after.id, before, after, before ? 'Cập nhật bãi đỗ' : 'Đăng ký bãi kèm 20 ô đỗ mặc định chờ Admin duyệt');
  return after.id;
}
export async function toggleLot(client: PoolClient, manager: string, lotId: string, input: any) {
  const before = await ownLot(client, manager, lotId);
  assertVersion(before, input.expected_updated_at);
  if (!['active', 'inactive'].includes(before.status) || !before.approved_at) throw new PartnerError(409, 'Chỉ tạm ngưng hoặc mở lại bãi đã được duyệt.');
  const after = await write(client, 'parking_lots', { status: before.status === 'active' ? 'inactive' : 'active' }, lotId);
  await log(client, manager, lotId, 'lot_updated', 'parking_lots', lotId, before, after, 'Thay đổi trạng thái khai thác');
  return after.id;
}
export async function saveSlot(client: PoolClient, manager: string, input: any, recordId?: string) {
  const lotId = id(input.parking_lot_id), lot = await ownLot(client, manager, lotId);
  await client.query(`
    ALTER TABLE slots
      ADD COLUMN IF NOT EXISTS approval_status VARCHAR(20) NOT NULL DEFAULT 'approved',
      ADD COLUMN IF NOT EXISTS approved_by BIGINT REFERENCES users(id),
      ADD COLUMN IF NOT EXISTS approved_at TIMESTAMPTZ
  `);
  const before = recordId ? (await client.query('SELECT * FROM slots WHERE id=$1 AND parking_lot_id=$2 FOR UPDATE', [recordId, lotId])).rows[0] : null;
  if (recordId && !before) throw new PartnerError(404, 'Không tìm thấy ô trong bãi.');
  if (before) {
    assertVersion(before, input.expected_updated_at);
    const linked = await client.query("SELECT id FROM reservations WHERE slot_id=$1 AND status IN ('holding','paid','entered') LIMIT 1", [recordId]);
    if (['holding', 'occupied'].includes(before.status) || linked.rowCount) throw new PartnerError(409, 'Ô đang có xe hoặc còn đặt chỗ; không thể sửa.');
  } else {
    const count = (await client.query('SELECT COUNT(*) FROM slots WHERE parking_lot_id=$1', [lotId])).rows[0].count;
    if (Number(count) >= lot.capacity) throw new PartnerError(409, 'Số ô đã đạt sức chứa khai báo.');
  }
  if (!['standard', 'large', 'ev_charging', 'disabled'].includes(input.slot_type) || !['available', 'unavailable'].includes(input.status) || typeof input.is_active !== 'boolean') throw new PartnerError(400, 'Loại ô, trạng thái hoặc khai thác không hợp lệ.');
  const awaitingApproval = !before || before.approval_status === 'pending' || before.approval_status === 'rejected';
  const after = await write(
    client,
    'slots',
    {
      parking_lot_id: lotId,
      code: text(input.code, 10, 'Mã ô'),
      row_index: number(input.row_index, 0, 1000, 'Hàng', true),
      col_index: number(input.col_index, 0, 1000, 'Cột', true),
      slot_type: input.slot_type,
      status: awaitingApproval ? 'unavailable' : input.status,
      is_active: awaitingApproval ? false : input.is_active,
      ...(awaitingApproval ? { approval_status: 'pending', approved_by: null, approved_at: null } : {}),
    },
    recordId
  );
  const note = !before
    ? 'Thêm ô đỗ mới chờ Admin duyệt'
    : awaitingApproval
      ? 'Cập nhật ô đỗ đang chờ Admin duyệt'
      : 'Cấu hình vị trí và tình trạng ô đỗ';
  await log(client, manager, lotId, 'slot_updated', 'slots', after.id, before, after, note);
  return after.id;
}
export async function deleteSlot(client: PoolClient, manager: string, input: { parking_lot_id?: unknown; expected_updated_at?: unknown }, slotId: string) {
  const lotId = id(input.parking_lot_id);
  await ownLot(client, manager, lotId);
  const slot = (await client.query('SELECT * FROM slots WHERE id=$1 AND parking_lot_id=$2 FOR UPDATE', [slotId, lotId])).rows[0];
  if (!slot) throw new PartnerError(404, 'Không tìm thấy ô trong bãi.');
  assertVersion(slot, input.expected_updated_at);
  if (['holding', 'occupied'].includes(slot.status)) throw new PartnerError(409, 'Ô đang giữ chỗ hoặc có xe đỗ.');
  const bookings = await client.query('SELECT 1 FROM reservations WHERE slot_id=$1 LIMIT 1', [slotId]);
  if (bookings.rowCount) throw new PartnerError(409, 'Ô đã có lịch sử đặt chỗ. Hãy ngừng khai thác để giữ lịch sử.');
  await client.query('DELETE FROM slots WHERE id=$1 AND parking_lot_id=$2', [slotId, lotId]);
  await log(client, manager, lotId, 'slot_deleted', 'slots', slotId, slot, null, 'Xóa ô đỗ ' + slot.code);
  return slotId;
}

export async function savePricing(client: PoolClient, manager: string, input: any, recordId?: string) {
  const lotId = id(input.parking_lot_id); await ownLot(client, manager, lotId);
  const before = recordId ? (await client.query(`SELECT ${priceColumns} FROM pricing_rules WHERE id=$1 AND parking_lot_id=$2 FOR UPDATE`, [recordId, lotId])).rows[0] : null;
  if (recordId && !before) throw new PartnerError(404, 'Không tìm thấy quy tắc giá trong bãi.');
  if (before) assertVersion(before, input.expected_updated_at);
  const hourly_rate = number(input.hourly_rate, 0, 9999999999.99, 'Giá giờ'), surcharge = number(input.surcharge, 0, 9999999999.99, 'Phụ thu');
  if ([hourly_rate, surcharge].some(n => Math.abs(n * 100 - Math.round(n * 100)) > .001)) throw new PartnerError(400, 'Giá tối đa hai chữ số thập phân.');
  const effective_from = date(input.effective_from), effective_to = date(input.effective_to);
  if (effective_from && effective_to && effective_from > effective_to) throw new PartnerError(400, 'Ngày kết thúc không được trước ngày bắt đầu.');
  const after = await write(client, 'pricing_rules', { parking_lot_id: lotId, name: optional(input.name, 100, 'Tên quy tắc'), start_time: time(input.start_time), end_time: time(input.end_time), hourly_rate, surcharge, effective_from, effective_to }, recordId);
  await log(client, manager, lotId, 'pricing_updated', 'pricing_rules', after.id, before, after, 'Cập nhật giá cho các đặt chỗ mới');
  return after.id;
}
export async function cancelHolding(client: PoolClient, manager: string, reservationId: string, input: any) {
  const lookup = (await client.query('SELECT parking_lot_id,slot_id FROM reservations WHERE id=$1', [reservationId])).rows[0];
  if (!lookup) throw new PartnerError(404, 'Không tìm thấy đặt chỗ.');
  await ownLot(client, manager, lookup.parking_lot_id);
  const slot = (await client.query('SELECT * FROM slots WHERE id=$1 FOR UPDATE', [lookup.slot_id])).rows[0];
  const before = (await client.query('SELECT * FROM reservations WHERE id=$1 FOR UPDATE', [reservationId])).rows[0];
  if (before.status !== 'holding') throw new PartnerError(409, 'Chỉ hủy giữ chỗ chưa thanh toán cọc.');
  const isFutureHold = before.start_time && new Date(before.start_time).getTime() > Date.now();
  const otherNow = await client.query(
    `SELECT id FROM reservations
     WHERE slot_id=$1 AND id<>$2 AND status IN ('holding','paid','entered')
       AND (status <> 'holding' OR hold_expires_at > NOW())
       AND start_time <= NOW() AND expected_end_time > NOW()
     LIMIT 1`,
    [lookup.slot_id, reservationId],
  );
  if (!slot || (slot.status !== 'holding' && !(isFutureHold && slot.status === 'available'))) {
    throw new PartnerError(409, 'Trạng thái ô và đặt chỗ không nhất quán; cần kiểm tra trước khi hủy.');
  }
  const reason = text(input.reason, 255, 'Lý do hủy');
  const after = await write(client, 'reservations', { status: 'cancelled', cancelled_at: new Date(), cancel_reason: reason }, reservationId);
  if (slot.status === 'holding' && !otherNow.rowCount) {
    await write(client, 'slots', { status: 'available' }, slot.id);
  }
  await log(client, manager, before.parking_lot_id, 'reservation_cancelled', 'reservations', reservationId, before, after, reason);
  return reservationId;
}
export async function saveProfile(client: PoolClient, manager: string, input: any) {
  const before = (await client.query('SELECT id,full_name,phone,updated_at FROM users WHERE id=$1 FOR UPDATE', [manager])).rows[0];
  assertVersion(before, input.expected_updated_at);
  const phone = optional(input.phone, 20, 'Số điện thoại');
  if (phone && !/^\+?[\d ()-]+$/.test(phone)) throw new PartnerError(400, 'Số điện thoại không hợp lệ.');
  const after = (await client.query('UPDATE users SET full_name=$1,phone=$2,updated_at=NOW() WHERE id=$3 RETURNING id,full_name,phone,updated_at', [text(input.full_name, 100, 'Họ tên'), phone, manager])).rows[0];
  await log(client, manager, null, 'PROFILE_UPDATED', 'users', manager, before, after, 'Cập nhật hồ sơ quản lý');
  return manager;
}

// ---------- Gate Kiosk (Partner) ----------
// Accepts "59", "EZ-59", the QR payload "EZPARKING-...|ID=59|..." or JSON {"reservation_id":59}.
export function ticketReservationId(raw: unknown) {
  const value = typeof raw === 'number' ? String(raw) : typeof raw === 'string' ? raw.trim() : '';
  if (!value || value.length > 500) throw new PartnerError(400, 'Nhập mã vé, ví dụ EZ-59 hoặc 59.');
  let found: string | undefined = (value.match(/^(?:EZ-?)?(\d+)$/i) ?? value.match(/(?:^|\|)ID=(\d+)(?:\||$)/i))?.[1];
  if (!found) {
    try {
      const parsed = JSON.parse(value);
      const candidate = parsed?.reservation_id ?? parsed?.id;
      if (candidate !== undefined && candidate !== null) found = String(candidate);
    } catch { /* not JSON */ }
  }
  if (!found) throw new PartnerError(400, 'Không đọc được mã vé. Dùng mã dạng EZ-59 hoặc 59.');
  return id(found);
}
const ticketSql = `SELECT r.*, s.code AS slot_code, l.name AS lot_name, l.status AS lot_status,
  v.license_plate, v.vehicle_type, u.full_name AS customer_name, u.phone AS customer_phone,
  q.status AS qr_status, q.expires_at AS qr_expires_at, q.used_at AS qr_used_at,
  ps.id AS session_id, ps.status AS session_status, ps.check_in_at, ps.check_out_at, ps.final_amount
  FROM reservations r JOIN slots s ON s.id=r.slot_id JOIN parking_lots l ON l.id=r.parking_lot_id
  LEFT JOIN vehicles v ON v.id=r.vehicle_id JOIN users u ON u.id=r.user_id
  LEFT JOIN qr_tickets q ON q.reservation_id=r.id LEFT JOIN parking_sessions ps ON ps.reservation_id=r.id
  WHERE r.id=$1`;
function ticketView(row: any) {
  const allowed = row.status === 'paid' ? 'check_in' : row.status === 'entered' ? 'check_out' : null;
  return publicRows([{
    reservation_id: row.id, code: `EZ-${row.id}`, status: row.status, parking_lot_id: row.parking_lot_id, lot_name: row.lot_name,
    slot_code: row.slot_code, license_plate: row.license_plate, vehicle_type: row.vehicle_type,
    customer_name: row.customer_name, customer_phone: row.customer_phone,
    start_time: row.start_time, expected_end_time: row.expected_end_time, arrival_expires_at: row.arrival_expires_at,
    hourly_rate: row.hourly_rate, deposit_amount: row.deposit_amount, total_amount: row.total_amount, paid_total: Number(row.paid_total ?? 0),
    qr_status: row.qr_status, qr_expires_at: row.qr_expires_at, qr_used_at: row.qr_used_at,
    session_id: row.session_id, session_status: row.session_status, check_in_at: row.check_in_at, check_out_at: row.check_out_at, final_amount: row.final_amount,
    allowed_action: allowed,
  }])[0];
}
async function loadTicket(client: PoolClient, manager: string, input: any, lock: boolean) {
  const reservationId = ticketReservationId(input?.code);
  const lookup = (await client.query('SELECT parking_lot_id FROM reservations WHERE id=$1', [reservationId])).rows[0];
  if (!lookup) throw new PartnerError(404, `Không tìm thấy vé EZ-${reservationId}.`);
  if (input?.parking_lot_id !== undefined && input.parking_lot_id !== null && String(input.parking_lot_id) !== String(lookup.parking_lot_id)) throw new PartnerError(409, `Vé EZ-${reservationId} không thuộc bãi đang xem.`);
  if (lock) {
    await ownLot(client, manager, lookup.parking_lot_id);
    await client.query('SELECT id FROM reservations WHERE id=$1 FOR UPDATE', [reservationId]);
  } else if (!(await client.query('SELECT 1 FROM parking_lot_managers WHERE parking_lot_id=$1 AND manager_id=$2', [lookup.parking_lot_id, manager])).rowCount) {
    throw new PartnerError(403, 'Bạn không được phân công quản lý bãi của vé này.');
  }
  const row = (await client.query(ticketSql, [reservationId])).rows[0];
  const paid = (await client.query(
    `SELECT COALESCE(SUM(
      CASE
        WHEN payment_type='refund' AND status IN ('success','refunded') THEN -amount
        WHEN payment_type IN ('deposit','final') AND status='success' THEN amount
        ELSE 0
      END
    ),0) AS total FROM payments WHERE reservation_id=$1`,
    [reservationId],
  )).rows[0].total;
  return { ...row, paid_total: paid };
}
export async function kioskLookup(client: PoolClient, manager: string, input: any) {
  await requireManager(client, manager);
  return ticketView(await loadTicket(client, manager, input, false));
}
export async function kioskCheckIn(client: PoolClient, manager: string, input: any) {
  const r = await loadTicket(client, manager, input, true);
  const code = `EZ-${r.id}`;
  if (r.status === 'entered') throw new PartnerError(409, `Vé ${code} đã vào bãi, xe đang ở ô ${r.slot_code}.`);
  if (r.status === 'holding') throw new PartnerError(409, `Vé ${code} chưa thanh toán tiền cọc.`);
  if (r.status !== 'paid') throw new PartnerError(409, `Vé ${code} không còn hiệu lực để vào bãi.`);
  if (r.lot_status !== 'active') throw new PartnerError(409, 'Bãi đang không hoạt động.');
  if (r.start_time && Date.now() < entryOpensAt(new Date(r.start_time)).getTime()) {
    throw new PartnerError(409, `Vé ${code} chỉ được vào bãi từ 20 phút trước giờ đặt.`);
  }
  if (r.arrival_expires_at && new Date(r.arrival_expires_at).getTime() < Date.now()) throw new PartnerError(409, `Vé ${code} đã quá hạn đến bãi.`);
  if (r.qr_status && r.qr_status !== 'active') throw new PartnerError(409, `Vé QR ${code} đã sử dụng hoặc hết hạn.`);
  if (r.session_id) throw new PartnerError(409, `Vé ${code} đã có phiên đỗ.`);
  const slot = (await client.query('SELECT * FROM slots WHERE id=$1 FOR UPDATE', [r.slot_id])).rows[0];
  const previousReservation = await client.query(
    `SELECT 1 FROM reservations other
     WHERE other.slot_id=$1 AND other.id<>$2
       AND other.status IN ('holding','paid','entered')
       AND (other.status <> 'holding' OR other.hold_expires_at > NOW())
       AND other.start_time <= NOW() AND other.expected_end_time > NOW()
     LIMIT 1`,
    [r.slot_id, r.id],
  );
  if (!slot || !slot.is_active || slot.status === 'occupied' || slot.status === 'unavailable' || previousReservation.rowCount) {
    throw new PartnerError(409, `Ô ${r.slot_code} không sẵn sàng nhận xe.`);
  }
  await write(client, 'reservations', { status: 'entered' }, r.id);
  await write(client, 'slots', { status: 'occupied' }, slot.id);
  await client.query("UPDATE qr_tickets SET status='used', used_at=NOW() WHERE reservation_id=$1", [r.id]);
  const session = (await client.query("INSERT INTO parking_sessions(reservation_id,check_in_at,checked_in_by,status) VALUES($1,NOW(),$2,'active') RETURNING *", [r.id, manager])).rows[0];
  await log(client, manager, r.parking_lot_id, 'CHECK_IN', 'parking_sessions', session.id, null, session, `Xác nhận vào bãi vé ${code}`);
  return ticketView(await loadTicket(client, manager, { code: String(r.id) }, false));
}
export async function kioskCheckOut(client: PoolClient, manager: string, input: any) {
  const r = await loadTicket(client, manager, input, true);
  const code = `EZ-${r.id}`;
  if (r.status !== 'entered' || r.session_status !== 'active') throw new PartnerError(409, `Vé ${code} không có phiên đang đỗ để ra bãi.`);
  const session = (await client.query('SELECT * FROM parking_sessions WHERE id=$1 FOR UPDATE', [r.session_id])).rows[0];
  const platformConfig = await loadPlatformConfig(client);
  const checkOutTime = new Date();
  const summary = calculateCheckoutSummary(
    {
      id: Number(r.id),
      user_id: Number(r.user_id),
      parking_lot_id: Number(r.parking_lot_id),
      slot_id: Number(r.slot_id),
      status: r.status,
      deposit_amount: r.deposit_amount,
      hourly_rate: r.hourly_rate,
      voucher_code: r.voucher_code,
      discount_amount: r.discount_amount,
      start_time: r.start_time,
      expected_end_time: r.expected_end_time,
      slot_code: r.slot_code,
      lot_name: r.lot_name,
      license_plate: r.license_plate,
      vehicle_name: null,
      customer_name: r.customer_name,
      session_id: Number(session.id),
      check_in_at: session.check_in_at ?? r.updated_at,
    },
    checkOutTime,
    platformConfig,
  );
  const total = summary.total_amount;
  const due = Math.max(0, total - Number(r.paid_total));
  await client.query(
    `UPDATE slots SET status='available', updated_at=NOW()
     WHERE id=$1 AND status='occupied' AND NOT EXISTS (
       SELECT 1 FROM reservations other WHERE other.slot_id=$1 AND other.id<>$2 AND other.status='entered'
     )`,
    [r.slot_id, r.id],
  );
  await write(client, 'reservations', { status: 'completed', total_amount: total }, r.id);
  const after = await write(client, 'parking_sessions', { check_out_at: checkOutTime, checked_out_by: manager, final_amount: total, status: 'completed' }, session.id);
  if (due > 0) {
    await client.query(
      `INSERT INTO payments(reservation_id,provider,transaction_ref,payment_type,amount,status,paid_at)
       VALUES($1,'card',$2,'final',$3,'success',NOW())`,
      [r.id, `GATE-FINAL-${r.id}-${Date.now()}`, due],
    );
  }
  const overdueNote = summary.overdue_fee > 0
    ? ` · quá giờ ${summary.overdue_minutes}p (phạt ${summary.overdue_fee.toLocaleString('vi-VN')}đ)`
    : '';
  await log(
    client,
    manager,
    r.parking_lot_id,
    'CHECK_OUT',
    'parking_sessions',
    session.id,
    session,
    after,
    `Xác nhận ra bãi vé ${code} · ${summary.duration_minutes} phút${overdueNote} · thu thêm ${due}đ`,
  );
  return {
    ...ticketView(await loadTicket(client, manager, { code: String(r.id) }, false)),
    duration_minutes: summary.duration_minutes,
    amount_due: due,
    overdue_minutes: summary.overdue_minutes,
    overdue_blocks: summary.overdue_blocks,
    overdue_fee: summary.overdue_fee,
    booked_fee: summary.booked_fee,
    discount_amount: summary.discount_amount,
  };
}
