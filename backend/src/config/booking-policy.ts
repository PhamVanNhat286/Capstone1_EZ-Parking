export const ARRIVAL_REMINDER_MINUTES = 20;
export const EARLY_ARRIVAL_MINUTES = 20;
export const LATE_ARRIVAL_MINUTES = 20;
export const DEPARTURE_REMINDER_MINUTES = 10;
export const OVERDUE_PENALTY_BLOCK_MINUTES = 5;
export const OVERDUE_PENALTY_PER_BLOCK = 5000;

export function entryOpensAt(startTime: Date): Date {
  return new Date(startTime.getTime() - EARLY_ARRIVAL_MINUTES * 60_000);
}

export function arrivalDeadline(startTime: Date, lateMinutes: number = LATE_ARRIVAL_MINUTES): Date {
  return new Date(startTime.getTime() + lateMinutes * 60_000);
}

export function calculateOverduePenalty(
  endTime: Date,
  checkOutTime: Date,
  penaltyPerBlock: number = OVERDUE_PENALTY_PER_BLOCK,
  blockMinutes: number = OVERDUE_PENALTY_BLOCK_MINUTES,
) {
  if (
    ![endTime.getTime(), checkOutTime.getTime(), penaltyPerBlock, blockMinutes].every(Number.isFinite) ||
    penaltyPerBlock < 0 ||
    blockMinutes <= 0
  ) {
    throw new Error("Thông số tính phí phạt quá giờ không hợp lệ");
  }
  const overdueMs = Math.max(0, checkOutTime.getTime() - endTime.getTime());
  const overdueMinutes = overdueMs > 0 ? Math.ceil(overdueMs / 60_000) : 0;
  const overdueBlocks = overdueMinutes > 0 ? Math.ceil(overdueMinutes / blockMinutes) : 0;
  const overdueHours = overdueMs > 0 ? Math.ceil(overdueMs / 3600_000) : 0;
  return {
    overdueMinutes,
    overdueBlocks,
    overdueHours,
    penaltyBlockMinutes: blockMinutes,
    penaltyPerBlock,
    overdueFee: overdueBlocks * penaltyPerBlock,
  };
}

export function bookedHoursBetween(startTime: Date, endTime: Date): number {
  return Math.max(1, Math.ceil((endTime.getTime() - startTime.getTime()) / 3600_000));
}

export function parkingCharge(
  startTime: Date,
  endTime: Date,
  checkOutTime: Date,
  hourlyRate: number,
  penaltyPerBlock: number = OVERDUE_PENALTY_PER_BLOCK,
  blockMinutes: number = OVERDUE_PENALTY_BLOCK_MINUTES,
) {
  if (![startTime.getTime(), endTime.getTime(), checkOutTime.getTime(), hourlyRate].every(Number.isFinite) ||
      endTime <= startTime || hourlyRate < 0) {
    throw new Error("Ngày giờ hoặc đơn giá đỗ xe không hợp lệ");
  }
  const bookedHours = bookedHoursBetween(startTime, endTime);
  const penalty = calculateOverduePenalty(endTime, checkOutTime, penaltyPerBlock, blockMinutes);
  const bookedFee = bookedHours * hourlyRate;
  return {
    bookedHours,
    overdueMinutes: penalty.overdueMinutes,
    overdueBlocks: penalty.overdueBlocks,
    overdueHours: penalty.overdueHours,
    penaltyBlockMinutes: penalty.penaltyBlockMinutes,
    penaltyPerBlock: penalty.penaltyPerBlock,
    billableHours: bookedHours + penalty.overdueHours,
    bookedFee,
    overdueFee: penalty.overdueFee,
    totalFee: bookedFee + penalty.overdueFee,
  };
}
