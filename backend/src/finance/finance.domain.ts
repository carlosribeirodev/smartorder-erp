import { ReceivableStatus } from '@prisma/client';

export function isReceivableOverdue(
  status: ReceivableStatus,
  dueDate: Date,
  referenceDate: Date = new Date(),
): boolean {
  if (status !== ReceivableStatus.OPEN) {
    return false;
  }
  const dueDayEnd = new Date(
    Date.UTC(dueDate.getUTCFullYear(), dueDate.getUTCMonth(), dueDate.getUTCDate(), 23, 59, 59, 999),
  );
  return dueDayEnd.getTime() < referenceDate.getTime();
}

export function computeDueDate(issueDate: Date, paymentTermDays: number): Date {
  const safeDays = Math.max(1, Math.min(180, paymentTermDays));
  return new Date(issueDate.getTime() + safeDays * 24 * 60 * 60 * 1000);
}
