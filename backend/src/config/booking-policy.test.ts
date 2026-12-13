import assert from "node:assert/strict";
import { test } from "node:test";
import {
  OVERDUE_PENALTY_BLOCK_MINUTES,
  OVERDUE_PENALTY_PER_BLOCK,
  calculateOverduePenalty,
  parkingCharge,
} from "./booking-policy";

test("không quá giờ thì phí phạt bằng 0", () => {
  const start = new Date("2026-12-13T10:00:00+07:00");
  const end = new Date("2026-12-13T12:00:00+07:00");
  const onTime = new Date("2026-12-13T12:00:00+07:00");
  const early = new Date("2026-12-13T11:20:00+07:00");

  for (const out of [onTime, early]) {
    const res = parkingCharge(start, end, out, 20000);
    assert.equal(res.bookedHours, 2);
    assert.equal(res.overdueMinutes, 0);
    assert.equal(res.overdueBlocks, 0);
    assert.equal(res.overdueHours, 0);
    assert.equal(res.overdueFee, 0);
    assert.equal(res.totalFee, 40000);
  }
});

test("tính phạt đúng theo từng mốc 5 phút (mặc định 5.000đ / 5 phút)", () => {
  const start = new Date("2026-12-13T10:00:00+07:00");
  const end = new Date("2026-12-13T12:00:00+07:00");

  const cases = [
    { extraMs: 1_000, expectedMinutes: 1, expectedBlocks: 1, expectedFee: 5000 },
    { extraMs: 5 * 60_000, expectedMinutes: 5, expectedBlocks: 1, expectedFee: 5000 },
    { extraMs: 5 * 60_000 + 1_000, expectedMinutes: 6, expectedBlocks: 2, expectedFee: 10000 },
    { extraMs: 10 * 60_000, expectedMinutes: 10, expectedBlocks: 2, expectedFee: 10000 },
    { extraMs: 12 * 60_000, expectedMinutes: 12, expectedBlocks: 3, expectedFee: 15000 },
    { extraMs: 16 * 60_000, expectedMinutes: 16, expectedBlocks: 4, expectedFee: 20000 },
  ];

  for (const c of cases) {
    const out = new Date(end.getTime() + c.extraMs);
    const res = parkingCharge(start, end, out, 20000);
    assert.equal(res.penaltyBlockMinutes, OVERDUE_PENALTY_BLOCK_MINUTES);
    assert.equal(res.penaltyPerBlock, OVERDUE_PENALTY_PER_BLOCK);
    assert.equal(res.overdueMinutes, c.expectedMinutes);
    assert.equal(res.overdueBlocks, c.expectedBlocks);
    assert.equal(res.overdueFee, c.expectedFee);
    assert.equal(res.totalFee, 40000 + c.expectedFee);
  }
});

test("hỗ trợ tùy chỉnh mức phạt và chu kỳ phút", () => {
  const end = new Date("2026-12-13T12:00:00+07:00");
  const out = new Date("2026-12-13T12:11:00+07:00");
  const penalty = calculateOverduePenalty(end, out, 10000, 5);
  assert.equal(penalty.overdueMinutes, 11);
  assert.equal(penalty.overdueBlocks, 3);
  assert.equal(penalty.overdueFee, 30000);
});
