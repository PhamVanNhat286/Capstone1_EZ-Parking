import test from "node:test";
import assert from "node:assert/strict";
import { calculateVoucherDiscount, checkVoucherEligibility, findVoucherByCode } from "./vouchers";

test("CUOITUAN20 applies 20% only on Saturday/Sunday Vietnam time", () => {
  const v = findVoucherByCode("cuoituan20")!;
  assert.ok(v);
  // 2026-12-12 is Saturday in UTC+7; 2026-12-14 is Monday
  const sat = new Date("2026-12-12T03:00:00Z");
  const mon = new Date("2026-12-14T03:00:00Z");
  assert.equal(checkVoucherEligibility(v, { lotId: 1, hours: 2, startTime: sat, isFirstBooking: false }).eligible, true);
  assert.equal(checkVoucherEligibility(v, { lotId: 1, hours: 2, startTime: mon, isFirstBooking: false }).eligible, false);
  assert.equal(calculateVoucherDiscount(v, 40_000, 20_000), 8_000);
});

test("EVSACFREE requires EV vehicle at Hai Chau A or Cau Rong", () => {
  const v = findVoucherByCode("EVSACFREE")!;
  assert.equal(
    checkVoucherEligibility(v, { lotId: 2, vehicleType: "EV", hours: 2, startTime: new Date(), isFirstBooking: false }).eligible,
    true,
  );
  assert.equal(
    checkVoucherEligibility(v, { lotId: 2, vehicleType: "Sedan", hours: 2, startTime: new Date(), isFirstBooking: false }).eligible,
    false,
  );
  assert.equal(
    checkVoucherEligibility(v, { lotId: 3, vehicleType: "EV", hours: 2, startTime: new Date(), isFirstBooking: false }).eligible,
    false,
  );
  assert.equal(calculateVoucherDiscount(v, 30_000, 15_000), 15_000);
});

test("EZSPACE15K requires first booking and caps at subtotal", () => {
  const v = findVoucherByCode("EZSPACE15K")!;
  assert.equal(checkVoucherEligibility(v, { lotId: 1, hours: 1, startTime: new Date(), isFirstBooking: true }).eligible, true);
  assert.equal(checkVoucherEligibility(v, { lotId: 1, hours: 1, startTime: new Date(), isFirstBooking: false }).eligible, false);
  assert.equal(calculateVoucherDiscount(v, 10_000, 10_000), 10_000);
  assert.equal(calculateVoucherDiscount(v, 40_000, 20_000), 15_000);
});

test("SANBAY30 requires airport lot #3 and >= 24 hours", () => {
  const v = findVoucherByCode("SANBAY30")!;
  assert.equal(checkVoucherEligibility(v, { lotId: 3, hours: 24, startTime: new Date(), isFirstBooking: false }).eligible, true);
  assert.equal(checkVoucherEligibility(v, { lotId: 3, hours: 12, startTime: new Date(), isFirstBooking: false }).eligible, false);
  assert.equal(checkVoucherEligibility(v, { lotId: 1, hours: 24, startTime: new Date(), isFirstBooking: false }).eligible, false);
  assert.equal(calculateVoucherDiscount(v, 300_000, 12_500), 90_000);
});

test("VNPAYHOAN allows wallet/vnpay and rejects bank transfer", () => {
  const v = findVoucherByCode("VNPAYHOAN")!;
  assert.equal(checkVoucherEligibility(v, { lotId: 1, hours: 2, startTime: new Date(), paymentMethod: "wallet", isFirstBooking: false }).eligible, true);
  assert.equal(checkVoucherEligibility(v, { lotId: 1, hours: 2, startTime: new Date(), paymentMethod: "vnpay", isFirstBooking: false }).eligible, true);
  assert.equal(checkVoucherEligibility(v, { lotId: 1, hours: 2, startTime: new Date(), paymentMethod: "bank", isFirstBooking: false }).eligible, false);
  assert.equal(calculateVoucherDiscount(v, 40_000, 20_000), 0);
});
