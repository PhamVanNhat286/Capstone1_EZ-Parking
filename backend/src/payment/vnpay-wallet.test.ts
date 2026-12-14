import assert from 'node:assert/strict';
import test from 'node:test';
import crypto from 'node:crypto';
import { pool } from '../config/db';
import { recordReply } from './vnpay';

const ref = 'a'.repeat(24);
const originalConnect = pool.connect.bind(pool);

function callback(amount: number) {
  const fields: Record<string, string> = {
    vnp_TmnCode: 'TEST',
    vnp_TxnRef: ref,
    vnp_Amount: String(amount * 100),
    vnp_ResponseCode: '00',
    vnp_TransactionStatus: '00',
  };
  const signed = Object.keys(fields).sort()
    .map((key) => `${key}=${encodeURIComponent(fields[key]).replace(/%20/g, '+')}`)
    .join('&');
  return { ...fields, vnp_SecureHash: crypto.createHmac('sha512', 'secret').update(signed).digest('hex') };
}

test('VNPay credits wallet once for a valid topup callback', async () => {
  process.env.VNP_TMN_CODE = 'TEST';
  process.env.VNP_HASH_SECRET = 'secret';
  let status = 'pending';
  let balance = 0;
  let entries = 0;
  const client = {
    query: async (sql: string, params: unknown[] = []) => {
      if (sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK') return { rowCount: 0, rows: [] };
      if (sql.includes('FROM vnpay_payment_attempts')) return { rowCount: 0, rows: [] };
      if (sql.includes('FROM vnpay_wallet_topups')) {
        return { rowCount: 1, rows: [{ user_id: 7, amount_vnd: 50_000, status }] };
      }
      if (sql.startsWith('UPDATE users SET wallet_balance')) {
        balance += Number(params[0]);
        return { rowCount: 1, rows: [{ wallet_balance: balance }] };
      }
      if (sql.includes('INSERT INTO wallet_transactions')) {
        entries += 1;
        return { rowCount: 1, rows: [] };
      }
      if (sql.startsWith('UPDATE vnpay_wallet_topups')) {
        status = String(params[1]);
        return { rowCount: 1, rows: [] };
      }
      throw new Error(`Unexpected SQL: ${sql}`);
    },
    release: () => undefined,
  };
  (pool as unknown as { connect: () => Promise<typeof client> }).connect = async () => client;
  try {
    assert.equal((await recordReply(callback(49_000))).code, '04');
    assert.equal(balance, 0);
    assert.equal((await recordReply(callback(50_000))).code, '00');
    assert.equal(balance, 50_000);
    assert.equal((await recordReply(callback(50_000))).code, '02');
    assert.equal(balance, 50_000);
    assert.equal(entries, 1);
  } finally {
    (pool as unknown as { connect: typeof originalConnect }).connect = originalConnect;
  }
});
