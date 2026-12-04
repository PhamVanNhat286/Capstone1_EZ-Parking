import assert from 'node:assert/strict';
import test from 'node:test';
import { pool } from '../config/db';
import { withdraw } from './wallet.controller';

const originalConnect = pool.connect.bind(pool);
const requestId = '1199af95-e9e4-480b-ac0d-31ec659d28b0';

test('withdraw debits wallet once when the same request is sent twice', async () => {
  let balance = 100_000;
  const transactions: Array<{id: number; amount: number; account_number: string; status: string}> = [];
  const client = {
    query: async (sql: string, params: unknown[] = []) => {
      if (['BEGIN', 'COMMIT', 'ROLLBACK'].includes(sql)) return { rowCount: 0, rows: [] };
      if (sql.startsWith('SELECT wallet_balance FROM users')) return { rowCount: 1, rows: [{ wallet_balance: balance }] };
      if (sql.includes('FROM user_bank_accounts')) return { rowCount: 1, rows: [{ bank_name: 'MB Bank', account_number: '123456789', account_name: 'Hoang' }] };
      if (sql.includes('FROM wallet_transactions')) {
        const existing = transactions.find((tx) => String(params[1]) === requestId);
        return { rowCount: existing ? 1 : 0, rows: existing ? [existing] : [] };
      }
      if (sql.startsWith('UPDATE users SET wallet_balance')) {
        balance -= Number(params[0]);
        return { rowCount: 1, rows: [{ wallet_balance: balance }] };
      }
      if (sql.includes('INSERT INTO wallet_transactions')) {
        const tx = { id: transactions.length + 1, amount: Number(params[1]), account_number: '123456789', status: 'success' };
        transactions.push(tx);
        return { rowCount: 1, rows: [tx] };
      }
      throw new Error(`Unexpected SQL: ${sql}`);
    },
    release: () => undefined,
  };
  (pool as unknown as { connect: () => Promise<typeof client> }).connect = async () => client;
  const call = async (amount = 50_000) => {
    let code = 200;
    let body: any;
    const res = {
      status(value: number) { code = value; return this; },
      json(value: unknown) { body = value; return this; },
    };
    await withdraw({ user: { id: 7 }, body: { amount, account_id: 2, request_id: requestId } } as any, res as any);
    return { code, body };
  };
  try {
    const first = await call();
    assert.equal(first.body.success, true);
    assert.equal(first.body.data.remaining_balance, 50_000);
    const repeated = await call();
    assert.equal(repeated.body.success, true);
    assert.equal(repeated.body.data.remaining_balance, 50_000);
    assert.equal(transactions.length, 1);
    assert.equal(balance, 50_000);
    const changed = await call(60_000);
    assert.equal(changed.code, 409);
    assert.equal(balance, 50_000);
  } finally {
    (pool as unknown as { connect: typeof originalConnect }).connect = originalConnect;
  }
});
