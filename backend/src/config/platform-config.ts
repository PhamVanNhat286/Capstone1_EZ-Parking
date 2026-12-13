import type { PoolClient } from "pg";
import { pool } from "./db";
import { OVERDUE_PENALTY_BLOCK_MINUTES, OVERDUE_PENALTY_PER_BLOCK } from "./booking-policy";

export interface PlatformConfig {
  hold_timeout_minutes: number;
  arrival_timeout_minutes: number;
  deposit_amount: number;
  commission_rate: number;
  maintenance_mode: boolean;
  overdue_penalty_block_minutes: number;
  overdue_penalty_per_block: number;
}

export const DEFAULT_PLATFORM_CONFIG: PlatformConfig = {
  hold_timeout_minutes: 10,
  arrival_timeout_minutes: 20,
  deposit_amount: 50000,
  commission_rate: 5,
  maintenance_mode: false,
  overdue_penalty_block_minutes: OVERDUE_PENALTY_BLOCK_MINUTES,
  overdue_penalty_per_block: OVERDUE_PENALTY_PER_BLOCK,
};

function sanitizeConfig(raw: Record<string, unknown> | null | undefined): PlatformConfig {
  if (!raw || typeof raw !== "object") return { ...DEFAULT_PLATFORM_CONFIG };
  const hold = Number(raw.hold_timeout_minutes);
  const arrival = Number(raw.arrival_timeout_minutes);
  const deposit = Number(raw.deposit_amount);
  const commission = Number(raw.commission_rate);
  const overdueBlock = Number(raw.overdue_penalty_block_minutes);
  const overduePenalty = Number(raw.overdue_penalty_per_block);

  return {
    hold_timeout_minutes:
      Number.isInteger(hold) && hold >= 3 && hold <= 30
        ? hold
        : DEFAULT_PLATFORM_CONFIG.hold_timeout_minutes,
    arrival_timeout_minutes:
      Number.isInteger(arrival) && arrival >= 5 && arrival <= 60
        ? arrival
        : DEFAULT_PLATFORM_CONFIG.arrival_timeout_minutes,
    deposit_amount:
      Number.isInteger(deposit) && deposit >= 10000 && deposit <= 500000
        ? deposit
        : DEFAULT_PLATFORM_CONFIG.deposit_amount,
    commission_rate:
      Number.isFinite(commission) && commission >= 1 && commission <= 30
        ? Math.round(commission * 2) / 2
        : DEFAULT_PLATFORM_CONFIG.commission_rate,
    maintenance_mode:
      typeof raw.maintenance_mode === "boolean"
        ? raw.maintenance_mode
        : DEFAULT_PLATFORM_CONFIG.maintenance_mode,
    overdue_penalty_block_minutes:
      Number.isInteger(overdueBlock) && overdueBlock >= 1 && overdueBlock <= 60
        ? overdueBlock
        : DEFAULT_PLATFORM_CONFIG.overdue_penalty_block_minutes,
    overdue_penalty_per_block:
      Number.isInteger(overduePenalty) && overduePenalty >= 1000 && overduePenalty <= 200000
        ? overduePenalty
        : DEFAULT_PLATFORM_CONFIG.overdue_penalty_per_block,
  };
}

/**
 * Load the latest platform configuration saved by Admin in audit_logs.
 * Falls back to defaults safely if not yet configured or if unavailable.
 */
export async function loadPlatformConfig(existingClient?: PoolClient): Promise<PlatformConfig> {
  let ownedClient: PoolClient | undefined;
  try {
    const client = existingClient ?? (ownedClient = await pool.connect());
    const res = await client.query(
      `SELECT new_value
       FROM audit_logs
       WHERE action = 'PLATFORM_SETTINGS_UPDATED'
         AND entity_type = 'platform_settings'
         AND entity_id = 1
       ORDER BY id DESC
       LIMIT 1`
    );
    return sanitizeConfig(res.rows[0]?.new_value as Record<string, unknown> | undefined);
  } catch {
    return { ...DEFAULT_PLATFORM_CONFIG };
  } finally {
    ownedClient?.release();
  }
}

