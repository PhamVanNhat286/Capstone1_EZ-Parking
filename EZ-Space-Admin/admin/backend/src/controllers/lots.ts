import { audit, err, first, q, withTx } from '../db/pool';
import { getActor, pass, validId } from './utils';

export async function lots() {
  const items = await q(`
    SELECT l.*,
           (SELECT u.full_name FROM users u WHERE u.id = l.approved_by) approver_name,
           (SELECT STRING_AGG(DISTINCT u.full_name || ' (' || u.email || ')', ', ')
            FROM parking_lot_managers pm
            JOIN users u ON u.id = pm.manager_id
            WHERE pm.parking_lot_id = l.id) managers,
           (SELECT STRING_AGG(v.vehicle_type::text, ', ')
            FROM parking_lot_vehicle_types v
            WHERE v.parking_lot_id = l.id) vehicle_types,
           (SELECT COUNT(*)::int FROM slots s WHERE s.parking_lot_id = l.id) slot_total,
           (SELECT COUNT(*)::int FROM slots s WHERE s.parking_lot_id = l.id AND s.status = 'available' AND s.is_active) slot_available,
           (SELECT COUNT(*)::int FROM slots s WHERE s.parking_lot_id = l.id AND s.status = 'occupied' AND s.is_active) slot_occupied,
           (SELECT COUNT(*)::int FROM slots s WHERE s.parking_lot_id = l.id AND s.status = 'holding' AND s.is_active) slot_holding,
           (SELECT COUNT(*)::int FROM slots s WHERE s.parking_lot_id = l.id AND COALESCE(s.approval_status, 'approved') = 'pending') slot_pending,
           (SELECT MIN(hourly_rate) FROM pricing_rules p WHERE p.parking_lot_id = l.id) min_rate
    FROM parking_lots l
    ORDER BY CASE l.status::text
               WHEN 'pending' THEN 1
               WHEN 'active' THEN 2
               WHEN 'inactive' THEN 3
               WHEN 'rejected' THEN 4
               ELSE 5
             END,
             l.id DESC
  `);
  return { items };
}

export async function lot(params: Record<string, string>) {
  const id = validId(params.id);
  const lotRow = await first(
    `SELECT l.*, u.full_name AS approver_name
     FROM parking_lots l
     LEFT JOIN users u ON u.id = l.approved_by
     WHERE l.id = $1`,
    [id]
  );
  if (!lotRow.id) err('Không tìm thấy bãi đỗ xe.', 404);

  return {
    lot: lotRow,
    slots: await q(
      `SELECT s.*, u.full_name AS approver_name
       FROM slots s
       LEFT JOIN users u ON u.id = s.approved_by
       WHERE s.parking_lot_id = $1
       ORDER BY s.row_index, s.col_index`,
      [id]
    ),
    pricing: await q('SELECT * FROM pricing_rules WHERE parking_lot_id = $1 ORDER BY start_time', [id]),
    managers: await q(
      `SELECT u.id, u.full_name, u.email, u.phone, m.assigned_at
       FROM parking_lot_managers m
       JOIN users u ON m.manager_id = u.id
       WHERE m.parking_lot_id = $1
       ORDER BY m.assigned_at`,
      [id]
    ),
    vehicles: await q('SELECT vehicle_type FROM parking_lot_vehicle_types WHERE parking_lot_id = $1', [id]),
    reservations: await q(
      'SELECT status, COUNT(*)::int amount FROM reservations WHERE parking_lot_id = $1 GROUP BY status',
      [id]
    )
  };
}

export async function lotStatus(input: Record<string, unknown>) {
  const id = validId(input.id);
  const to = pass(input.status);
  const reason = pass(input.reason);
  if (!['active', 'inactive', 'rejected', 'pending'].includes(to)) {
    err('Trạng thái bãi không hợp lệ.');
  }
  if (['rejected', 'inactive'].includes(to) && reason.length < 3) {
    err('Cần nhập lý do từ chối hoặc tạm ngừng (ít nhất 3 ký tự).');
  }
  const allowed: Record<string, string[]> = {
    pending: ['active', 'rejected'],
    active: ['inactive'],
    inactive: ['active', 'pending'],
    rejected: ['pending']
  };
  return withTx(async client => {
    const actor = await getActor(client, input._actorId);
    const lock = await client.query<{
      id: number;
      name: string;
      status: string;
      approved_by: number | null;
      approved_at: string | null;
    }>(
      'SELECT id, name, status, approved_by, approved_at FROM parking_lots WHERE id = $1 FOR UPDATE',
      [id]
    );
    const old = lock.rows[0];
    if (!old) err('Không tìm thấy bãi đỗ xe.', 404);
    if (!allowed[old.status]?.includes(to)) {
      err(`Không thể chuyển trạng thái từ ${old.status} sang ${to}.`, 409);
    }
    const upd = await client.query(
      `UPDATE parking_lots
       SET status = $1::parking_lot_status,
           approved_by = CASE WHEN $1::parking_lot_status = 'active' THEN $2 ELSE approved_by END,
           approved_at = CASE WHEN $1::parking_lot_status = 'active' THEN NOW() ELSE approved_at END
       WHERE id = $3
       RETURNING id, name, status, approved_by, approved_at`,
      [to, actor, id]
    );
    if (to === 'active') {
      await client.query(
        `UPDATE slots
         SET approval_status = 'approved',
             status = 'available'::slot_status,
             is_active = true,
             approved_by = $1,
             approved_at = NOW(),
             updated_at = NOW()
         WHERE parking_lot_id = $2
           AND COALESCE(approval_status, 'pending') = 'pending'`,
        [actor, id]
      );
    } else if (to === 'rejected') {
      await client.query(
        `UPDATE slots
         SET approval_status = 'rejected',
             status = 'unavailable'::slot_status,
             is_active = false,
             approved_by = $1,
             approved_at = NOW(),
             updated_at = NOW()
         WHERE parking_lot_id = $2
           AND COALESCE(approval_status, 'pending') = 'pending'`,
        [actor, id]
      );
    }
    const actionCode =
      old.status === 'pending' && to === 'active'
        ? 'APPROVE_LOT'
        : old.status === 'pending' && to === 'rejected'
          ? 'REJECT_LOT'
          : 'LOT_STATUS_CHANGED';
    const defaultNote =
      actionCode === 'APPROVE_LOT'
        ? `Admin duyệt mở bãi ${old.name}`
        : actionCode === 'REJECT_LOT'
          ? `Admin từ chối hồ sơ bãi ${old.name}`
          : `Cập nhật trạng thái bãi ${old.name} sang ${to}`;
    await audit(client, actor, id, actionCode, 'parking_lots', id, old, upd.rows[0], reason || defaultNote);
    return { ok: true, item: upd.rows[0] };
  });
}

const VALID_SLOT_TYPES = ['standard', 'ev_charging', 'large', 'disabled'];

export async function createLotSlot(input: Record<string, unknown>) {
  const lotId = validId(input.id);
  const code = pass(input.code).toUpperCase();
  const rowIndex = Number(input.row_index);
  const colIndex = Number(input.col_index);
  const slotType = pass(input.slot_type) || 'standard';

  if (!code || code.length > 10) {
    err('Mã ô đỗ cần từ 1 đến 10 ký tự.');
  }
  if (!Number.isInteger(rowIndex) || rowIndex < 0 || rowIndex > 1000) {
    err('Chỉ số hàng phải là số nguyên từ 0 đến 1000.');
  }
  if (!Number.isInteger(colIndex) || colIndex < 0 || colIndex > 1000) {
    err('Chỉ số cột phải là số nguyên từ 0 đến 1000.');
  }
  if (!VALID_SLOT_TYPES.includes(slotType)) {
    err('Loại ô đỗ không hợp lệ.');
  }

  return withTx(async client => {
    const actor = await getActor(client, input._actorId);
    const lotRes = await client.query<{ id: number; name: string; capacity: number }>(
      'SELECT id, name, capacity FROM parking_lots WHERE id = $1 FOR UPDATE',
      [lotId]
    );
    const lotRow = lotRes.rows[0];
    if (!lotRow) err('Không tìm thấy bãi đỗ xe.', 404);

    const dupCode = await client.query(
      'SELECT 1 FROM slots WHERE parking_lot_id = $1 AND UPPER(code) = $2 LIMIT 1',
      [lotId, code]
    );
    if (dupCode.rowCount) {
      err(`Mã ô "${code}" đã tồn tại trong bãi này.`, 409);
    }

    const dupPos = await client.query(
      'SELECT 1 FROM slots WHERE parking_lot_id = $1 AND row_index = $2 AND col_index = $3 LIMIT 1',
      [lotId, rowIndex, colIndex]
    );
    if (dupPos.rowCount) {
      err(`Vị trí Hàng ${rowIndex + 1}, Cột ${colIndex + 1} đã có ô đỗ khác.`, 409);
    }

    const countRes = await client.query<{ cnt: number }>(
      'SELECT COUNT(*)::int AS cnt FROM slots WHERE parking_lot_id = $1',
      [lotId]
    );
    const currentCount = Number(countRes.rows[0]?.cnt || 0);
    if (currentCount >= Number(lotRow.capacity || 0)) {
      await client.query('UPDATE parking_lots SET capacity = $1, updated_at = NOW() WHERE id = $2', [
        currentCount + 1,
        lotId
      ]);
    }

    const ins = await client.query(
      `INSERT INTO slots (
         parking_lot_id, code, row_index, col_index, slot_type,
         status, is_active, approval_status, approved_by, approved_at
       )
       VALUES ($1, $2, $3, $4, $5::slot_type, 'available'::slot_status, true, 'approved', $6, NOW())
       RETURNING *`,
      [lotId, code, rowIndex, colIndex, slotType, actor]
    );
    const created = ins.rows[0];
    await audit(
      client,
      actor,
      lotId,
      'CREATE_SLOT',
      'slots',
      Number(created.id),
      null,
      created,
      `Admin thêm ô ${code} vào bãi ${lotRow.name}`
    );
    return { ok: true, item: created };
  });
}

export async function approveLotSlot(input: Record<string, unknown>) {
  const lotId = validId(input.id);
  const slotId = validId(input.slotId);
  const decision = pass(input.decision);
  const reason = pass(input.reason);

  if (!['approved', 'rejected'].includes(decision)) {
    err('Quyết định duyệt ô không hợp lệ.');
  }
  if (decision === 'rejected' && reason.length < 3) {
    err('Cần nhập lý do từ chối ô đỗ (ít nhất 3 ký tự).');
  }

  return withTx(async client => {
    const actor = await getActor(client, input._actorId);
    const lock = await client.query<{
      id: number;
      code: string;
      status: string;
      lot_name: string;
    }>(
      `SELECT s.*, l.name AS lot_name
       FROM slots s
       JOIN parking_lots l ON l.id = s.parking_lot_id
       WHERE s.id = $1 AND s.parking_lot_id = $2
       FOR UPDATE OF s`,
      [slotId, lotId]
    );
    const old = lock.rows[0];
    if (!old) err('Không tìm thấy ô đỗ trong bãi này.', 404);

    if (decision === 'rejected' && ['holding', 'occupied'].includes(String(old.status))) {
      err('Ô đang giữ chỗ hoặc có xe đỗ, không thể từ chối.', 409);
    }

    const upd = await client.query(
      decision === 'approved'
        ? `UPDATE slots
           SET approval_status = 'approved',
               status = 'available'::slot_status,
               is_active = true,
               approved_by = $1,
               approved_at = NOW(),
               updated_at = NOW()
           WHERE id = $2 AND parking_lot_id = $3
           RETURNING *`
        : `UPDATE slots
           SET approval_status = 'rejected',
               status = 'unavailable'::slot_status,
               is_active = false,
               approved_by = $1,
               approved_at = NOW(),
               updated_at = NOW()
           WHERE id = $2 AND parking_lot_id = $3
           RETURNING *`,
      [actor, slotId, lotId]
    );

    const updated = upd.rows[0];
    const actionCode = decision === 'approved' ? 'APPROVE_SLOT' : 'REJECT_SLOT';
    const note =
      decision === 'approved'
        ? `Admin duyệt ô ${old.code} tại bãi ${old.lot_name}`
        : reason || `Admin từ chối ô ${old.code} tại bãi ${old.lot_name}`;
    await audit(client, actor, lotId, actionCode, 'slots', slotId, old, updated, note);
    return { ok: true, item: updated };
  });
}

