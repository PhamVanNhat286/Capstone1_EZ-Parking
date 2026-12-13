import { Router, Request, Response } from 'express';
import crypto from 'crypto';
import { query } from '../config/db';
import { loadPlatformConfig } from '../config/platform-config';
import { authenticateToken, type AuthRequest } from '../middlewares/auth.middleware';
import { confirmDeposit, getHeldReservation, withPaymentTransaction } from './reservation';
import { calculateCheckoutSummary, finalizeCheckout, type CheckoutSummary } from './checkout';

const router = Router();
const SEPAY_API = 'https://userapi.sepay.vn/v2';

function sepayConfig() {
  return {
    token: process.env.SEPAY_API_TOKEN?.trim() || '',
    accountNumber: process.env.SEPAY_BANK_ACCOUNT_NO?.trim() || '',
  };
}

type SepayAccount = {
  account_number: string;
  account_holder_name: string;
  bank_bin: string;
  bank_full_name?: string;
  bank_short_name?: string;
  active?: number;
};

async function getSepayAccount(): Promise<SepayAccount> {
  const config = sepayConfig();
  if (!config.token || !config.accountNumber) throw new Error('SEPAY_NOT_CONFIGURED');
  const url = new URL(SEPAY_API + '/bank-accounts');
  url.searchParams.set('q', config.accountNumber);
  const response = await fetch(url, {
    headers: { Authorization: 'Bearer ' + config.token },
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error('SEPAY_API_' + response.status);
  const result = await response.json() as { data?: SepayAccount[] };
  const account = result.data?.find((item) => item.account_number === config.accountNumber && item.active !== 0);
  if (!account || !/^\d{6}$/.test(account.bank_bin) ||
      !account.account_holder_name?.trim()) throw new Error('SEPAY_ACCOUNT_NOT_FOUND');
  return account;
}

function transferContent(bin: string, code: string) {
  return bin === '970415' ? `SEVQR ${code}` : code;
}

function qrUrl(bin: string, accountNumber: string, accountName: string, code: string, amount: number) {
  const params = new URLSearchParams({ amount: String(amount), addInfo: transferContent(bin, code), accountName });
  return `https://img.vietqr.io/image/${bin}-${accountNumber}-compact2.svg?${params}`;
}

router.post('/create-bank', authenticateToken, async (req: AuthRequest, res: Response) => {
  const userId = req.user?.id;
  if (!userId) return res.status(401).json({ success: false, message: 'Vui lòng đăng nhập để thanh toán' });
  const bookingId = req.body?.bookingId;
  const reservation = await getHeldReservation(bookingId);
  if (!reservation) return res.status(400).json({ success: false, message: 'Đơn giữ chỗ không còn hiệu lực' });
  if (Number(reservation.userId) !== Number(userId) && req.user?.role !== 'admin') {
    return res.status(403).json({ success: false, message: 'Bạn không có quyền thanh toán cho đơn giữ chỗ này' });
  }
  let account: SepayAccount;
  try {
    account = await getSepayAccount();
  } catch (error) {
    console.warn('[Bank] SePay account lookup failed:', error);
    return res.status(503).json({ success: false, message: 'Chưa kết nối được SePay API. Kiểm tra token API Access và tài khoản nhận trong backend/.env.' });
  }
  const bin = account.bank_bin;
  const accountNumber = account.account_number;
  const accountName = account.account_holder_name;
  const bankName = account.bank_full_name?.trim() || account.bank_short_name?.trim() || account.bank_bin;
  if (reservation.holdExpiresAt.getTime() <= Date.now()) {
    return res.status(409).json({ success: false, message: 'Đơn giữ chỗ đã hết hạn' });
  }
  const attemptId = crypto.randomBytes(12).toString('hex');
  const transferCode = `EZP${crypto.randomBytes(5).toString('hex').toUpperCase()}`;
  try {
    await query(
      `INSERT INTO bank_payment_attempts (attempt_id, booking_id, transfer_code, account_number, bank_bin, bank_name, account_name, amount_vnd, expires_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, to_timestamp($9 / 1000.0))`,
      [attemptId, bookingId, transferCode, accountNumber, bin, bankName, accountName, reservation.depositAmount, reservation.holdExpiresAt.getTime()],
    );
    return res.json({ success: true, attemptId, transferCode, amount: reservation.depositAmount,
      bankBin: bin, bankName, accountNumber, accountName, transferContent: transferContent(bin, transferCode), qrUrl: qrUrl(bin, accountNumber, accountName, transferCode, reservation.depositAmount) });
  } catch (error) {
    console.error('[Bank] Create error:', error);
    return res.status(500).json({ success: false, message: 'Không tạo được yêu cầu chuyển khoản' });
  }
});

export type CheckoutBankAttempt = {
  attempt_id: string;
  booking_id: string;
  transfer_code: string;
  transfer_content: string;
  amount_vnd: number;
  bank_bin: string;
  bank_name: string;
  account_number: string;
  account_name: string;
  qr_url: string;
  expires_at: string;
  status: string;
  purpose: 'checkout';
  checkout_total_vnd: number;
  overdue_fee_vnd: number;
  overdue_minutes: number;
  overdue_blocks: number;
};

const CHECKOUT_QR_TTL_MS = 5 * 60_000;

export async function getActiveCheckoutBankAttempt(reservationId: number): Promise<CheckoutBankAttempt | null> {
  const bookingId = `EZ-${reservationId}`;
  const found = await query(
    `SELECT attempt_id, booking_id, transfer_code, account_number, bank_bin, bank_name, account_name,
            amount_vnd, status, expires_at, checkout_total_vnd, overdue_fee_vnd, overdue_minutes, overdue_blocks
     FROM bank_payment_attempts
     WHERE booking_id = $1 AND purpose = 'checkout' AND status = 'pending' AND expires_at > NOW() + INTERVAL '20 seconds'
     ORDER BY created_at DESC
     LIMIT 1`,
    [bookingId],
  );
  if (!found.rowCount) return null;
  const row = found.rows[0];
  return {
    attempt_id: row.attempt_id,
    booking_id: row.booking_id,
    transfer_code: row.transfer_code,
    transfer_content: transferContent(row.bank_bin, row.transfer_code),
    amount_vnd: Number(row.amount_vnd),
    bank_bin: row.bank_bin,
    bank_name: row.bank_name || row.bank_bin,
    account_number: row.account_number,
    account_name: row.account_name,
    qr_url: qrUrl(row.bank_bin, row.account_number, row.account_name, row.transfer_code, Number(row.amount_vnd)),
    expires_at: new Date(row.expires_at).toISOString(),
    status: row.status,
    purpose: 'checkout',
    checkout_total_vnd: Number(row.checkout_total_vnd || 0),
    overdue_fee_vnd: Number(row.overdue_fee_vnd || 0),
    overdue_minutes: Number(row.overdue_minutes || 0),
    overdue_blocks: Number(row.overdue_blocks || 0),
  };
}

export async function createOrReuseCheckoutBankAttempt(summary: CheckoutSummary): Promise<CheckoutBankAttempt> {
  const existing = await getActiveCheckoutBankAttempt(summary.reservation_id);
  if (existing && existing.amount_vnd === summary.additional_fee) {
    return existing;
  }

  const account = await getSepayAccount();
  const bin = account.bank_bin;
  const accountNumber = account.account_number;
  const accountName = account.account_holder_name;
  const bankName = account.bank_full_name?.trim() || account.bank_short_name?.trim() || account.bank_bin;
  const bookingId = `EZ-${summary.reservation_id}`;
  const attemptId = crypto.randomBytes(12).toString('hex');
  const transferCode = `EZOUT${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  const expiresAtMs = Date.now() + CHECKOUT_QR_TTL_MS;

  // Hết hạn các mã QR ra bãi pending cũ với số tiền khác để tránh thanh toán mã cũ rẻ hơn
  await query(
    `UPDATE bank_payment_attempts
     SET expires_at = LEAST(expires_at, NOW())
     WHERE booking_id = $1 AND purpose = 'checkout' AND status = 'pending'`,
    [bookingId],
  );

  await query(
    `INSERT INTO bank_payment_attempts (
       attempt_id, booking_id, transfer_code, account_number, bank_bin, bank_name, account_name,
       amount_vnd, expires_at, purpose, checkout_total_vnd, overdue_fee_vnd, overdue_minutes, overdue_blocks
     )
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, to_timestamp($9 / 1000.0), 'checkout', $10, $11, $12, $13)`,
    [
      attemptId,
      bookingId,
      transferCode,
      accountNumber,
      bin,
      bankName,
      accountName,
      summary.additional_fee,
      expiresAtMs,
      summary.total_amount,
      summary.overdue_fee,
      summary.overdue_minutes,
      summary.overdue_blocks,
    ],
  );

  return {
    attempt_id: attemptId,
    booking_id: bookingId,
    transfer_code: transferCode,
    transfer_content: transferContent(bin, transferCode),
    amount_vnd: summary.additional_fee,
    bank_bin: bin,
    bank_name: bankName,
    account_number: accountNumber,
    account_name: accountName,
    qr_url: qrUrl(bin, accountNumber, accountName, transferCode, summary.additional_fee),
    expires_at: new Date(expiresAtMs).toISOString(),
    status: 'pending',
    purpose: 'checkout',
    checkout_total_vnd: summary.total_amount,
    overdue_fee_vnd: summary.overdue_fee,
    overdue_minutes: summary.overdue_minutes,
    overdue_blocks: summary.overdue_blocks,
  };
}

router.post('/create-checkout-bank', authenticateToken, async (req: AuthRequest, res: Response) => {
  const userId = req.user?.id;
  if (!userId) return res.status(401).json({ success: false, message: 'Vui lòng đăng nhập để thanh toán' });
  const rawId = String(req.body?.reservationId ?? req.body?.bookingId ?? '').replace(/^[eE][zZ]-/, '');
  const reservationId = parseInt(rawId, 10);
  if (!Number.isSafeInteger(reservationId) || reservationId <= 0) {
    return res.status(400).json({ success: false, message: 'Mã vé không hợp lệ' });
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
    [reservationId],
  );
  if (!found.rowCount) {
    return res.status(404).json({ success: false, message: 'Không tìm thấy đơn đặt chỗ' });
  }
  const row = found.rows[0];
  let isAllowed = Number(row.user_id) === Number(userId) || req.user?.role === 'admin';
  if (!isAllowed && req.user?.role === 'manager') {
    const mgr = await query(
      'SELECT 1 FROM parking_lot_managers WHERE parking_lot_id = $1 AND manager_id = $2 LIMIT 1',
      [row.parking_lot_id, userId],
    );
    isAllowed = Boolean(mgr.rowCount);
  }
  if (!isAllowed) {
    return res.status(403).json({ success: false, message: 'Bạn không có quyền thanh toán cho vé này' });
  }
  if (row.status !== 'entered') {
    return res.status(400).json({ success: false, message: `Vé hiện không ở trạng thái đang đỗ trong bãi (${row.status}).` });
  }

  const platformConfig = await loadPlatformConfig();
  const summary = calculateCheckoutSummary(row, new Date(), platformConfig);
  if (summary.additional_fee <= 0) {
    return res.json({
      success: true,
      paymentRequired: false,
      message: 'Tiền cọc đã đủ thanh toán toàn bộ phí đỗ, không cần chuyển thêm.',
      quote: summary,
    });
  }

  try {
    const attempt = await createOrReuseCheckoutBankAttempt(summary);
    return res.json({
      success: true,
      paymentRequired: true,
      attemptId: attempt.attempt_id,
      transferCode: attempt.transfer_code,
      amount: attempt.amount_vnd,
      bankBin: attempt.bank_bin,
      bankName: attempt.bank_name,
      accountNumber: attempt.account_number,
      accountName: attempt.account_name,
      transferContent: attempt.transfer_content,
      qrUrl: attempt.qr_url,
      expiresAt: attempt.expires_at,
      payment: attempt,
      quote: summary,
    });
  } catch (error) {
    console.warn('[Bank] Create checkout QR failed:', error);
    return res.status(503).json({
      success: false,
      message: 'Chưa kết nối được SePay API để tạo mã QR thanh toán ra bãi. Bạn có thể chọn Ví EZ-Space hoặc kiểm tra cấu hình SePay.',
      quote: summary,
    });
  }
});

const lastApiChecks = new Map<string, number>();

async function syncFromSepayApi(attemptId: string) {
  const config = sepayConfig();
  if (!config.token) return;
  const now = Date.now();
  if (now - (lastApiChecks.get(attemptId) || 0) < 10_000) return;
  if (lastApiChecks.size > 500) lastApiChecks.clear();
  lastApiChecks.set(attemptId, now);

  const found = await query(
    'SELECT transfer_code, account_number, amount_vnd, status, created_at FROM bank_payment_attempts WHERE attempt_id=$1',
    [attemptId],
  );
  const attempt = found.rows[0];
  if (!attempt || attempt.status !== 'pending') return;

  const url = new URL(SEPAY_API + '/transactions');
  url.searchParams.set('q', attempt.transfer_code);
  url.searchParams.set('amount_in_min', String(attempt.amount_vnd));
  url.searchParams.set('amount_in_max', String(attempt.amount_vnd));
  url.searchParams.set('transfer_type', 'in');
  url.searchParams.set('per_page', '20');
  url.searchParams.set('timestamp_format', 'iso8601');
  const response = await fetch(url, {
    headers: { Authorization: 'Bearer ' + config.token },
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) {
    console.warn('[Bank] SePay API status:', response.status);
    return;
  }
  const result = await response.json() as { data?: unknown[] };
  if (!Array.isArray(result.data)) return;
  for (const item of result.data) {
    if (!item || typeof item !== 'object') continue;
    const transaction = item as Record<string, unknown>;
    const transactionId = transaction.id;
    const content = transaction.transaction_content;
    const transactionDate = transaction.transaction_date;
    if (typeof transactionId !== 'string' || !/^[0-9a-f-]{36}$/i.test(transactionId) ||
        typeof content !== 'string' || typeof transactionDate !== 'string' ||
        transaction.account_number !== attempt.account_number ||
        transaction.transfer_type !== 'in' || Number(transaction.amount_in) !== attempt.amount_vnd ||
        !content.toUpperCase().split(/[^A-Z0-9]/).includes(attempt.transfer_code)) continue;
    const receivedAt = new Date(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(transactionDate)
      ? transactionDate.replace(' ', 'T') + '+07:00'
      : transactionDate);
    if (Number.isNaN(receivedAt.getTime()) || receivedAt < new Date(attempt.created_at)) continue;
    const { arrival_timeout_minutes } = await loadPlatformConfig();
    await withPaymentTransaction(async (client) => {
      const locked = await client.query(
        `SELECT booking_id, amount_vnd, expires_at, status, purpose, checkout_total_vnd, overdue_fee_vnd, overdue_minutes
         FROM bank_payment_attempts WHERE attempt_id=$1 FOR UPDATE`,
        [attemptId],
      );
      const current = locked.rows[0];
      if (!current || current.status !== 'pending') return;
      const reservationId = Number(String(current.booking_id).replace(/^EZ-/i, ''));
      let status: 'success' | 'late' = 'late';
      if (receivedAt <= new Date(current.expires_at)) {
        if (current.purpose === 'checkout') {
          const checkoutResult = await finalizeCheckout(client, reservationId, {
            totalParkingFee: Number(current.checkout_total_vnd || current.amount_vnd),
            additionalFee: Number(current.amount_vnd),
            overdueFee: Number(current.overdue_fee_vnd || 0),
            overdueMinutes: Number(current.overdue_minutes || 0),
            provider: 'bank',
            transactionRef: transactionId,
          });
          if (checkoutResult === 'success') {
            status = 'success';
          } else {
            status = 'late';
            await client.query(
              `INSERT INTO audit_logs (action, entity_type, entity_id, note)
               VALUES ('DUPLICATE_CHECKOUT_BANK_TRANSFER', 'reservation', $1, $2)`,
              [reservationId, `Nhận chuyển khoản QR ra bãi trùng/muộn (${Number(current.amount_vnd).toLocaleString('vi-VN')}đ, ref ${transactionId}); cần đối soát hoàn tiền`],
            );
          }
        } else {
          status = await confirmDeposit(client, reservationId, 'bank', transactionId, Number(current.amount_vnd), arrival_timeout_minutes);
        }
      }
      await client.query(
        'UPDATE bank_payment_attempts SET status=$2, sepay_transaction_id=$3, confirmed_at=$4 WHERE attempt_id=$1',
        [attemptId, status, transactionId, receivedAt.toISOString()],
      );
    });
    return;
  }
}

export function startBankReconciliationWorker() {
  if (!sepayConfig().token) return;
  let running = false;
  const reconcile = async () => {
    if (running) return;
    running = true;
    try {
      const found = await query(
        "SELECT attempt_id FROM bank_payment_attempts WHERE status='pending' AND created_at > NOW() - INTERVAL '24 hours' ORDER BY created_at DESC LIMIT 20",
      );
      for (const row of found.rows) {
        try { await syncFromSepayApi(row.attempt_id); }
        catch (error) { console.warn('[Bank] Reconciliation failed:', error); }
        await new Promise((resolve) => setTimeout(resolve, 400));
      }
    } catch (error) {
      console.warn('[Bank] Could not list pending payments:', error);
    } finally {
      running = false;
    }
  };
  void reconcile();
  setInterval(() => { void reconcile(); }, 20_000);
}

router.get('/bank-status/:attemptId', async (req: Request, res: Response) => {
  const attemptId = req.params.attemptId;
  if (typeof attemptId !== 'string' || !/^[0-9a-f]{24}$/.test(attemptId)) {
    return res.status(400).json({ success: false });
  }
  try {
    try { await syncFromSepayApi(attemptId); }
    catch (error) { console.warn('[Bank] SePay API check failed:', error); }
    const found = await query(
      `SELECT attempt_id, booking_id, amount_vnd, transfer_code, account_number, bank_bin, bank_name, account_name,
              status, sepay_transaction_id, expires_at, purpose, checkout_total_vnd, overdue_fee_vnd, overdue_minutes, overdue_blocks
       FROM bank_payment_attempts WHERE attempt_id=$1`, [attemptId],
    );
    if (!found.rowCount) return res.status(404).json({ success: false });
    const payment = found.rows[0];
    const bin = payment.bank_bin;
    const accountName = payment.account_name;
    return res.json({ success: true, payment: {
      ...payment,
      status: payment.status === 'pending' && Date.now() > new Date(payment.expires_at).getTime() ? 'expired' : payment.status,
      bank_bin: bin,
      account_name: accountName,
      transfer_content: transferContent(bin, payment.transfer_code),
      qr_url: qrUrl(bin, payment.account_number, accountName, payment.transfer_code, Number(payment.amount_vnd)),
    } });
  } catch (error) {
    console.error('[Bank] Status error:', error);
    return res.status(500).json({ success: false });
  }
});

export default router;
