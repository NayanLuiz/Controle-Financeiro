import { getDaysInMonth, parseCivilDate, stepMonthYear } from './civil-date.js';

export const DEFAULT_RECURRENCE_YEARS = 1;
export const MAX_RECURRENCE_MONTHS = 36;

/**
 * Generates subsequent monthly civil dates starting from the next month after `startDate`
 * up to `endDate` (inclusive), keeping the same day of the month where possible,
 * or clamping to the last valid day of shorter months (e.g. Feb 28/29, Apr 30).
 *
 * @param startDate The initial transaction civil date (YYYY-MM-DD)
 * @param endDate The target end civil date (YYYY-MM-DD)
 * @param maxOccurrences Safety limit on maximum generated instances (default 36)
 * @returns Array of civil date strings for subsequent monthly occurrences.
 */
export function generateMonthlyRecurringDates(
  startDate: string,
  endDate: string,
  maxOccurrences: number = MAX_RECURRENCE_MONTHS,
): readonly string[] {
  const startParts = parseCivilDate(startDate);
  const endParts = parseCivilDate(endDate);

  if (!startParts || !endParts) {
    return [];
  }

  if (endDate <= startDate) {
    return [];
  }

  const occurrences: string[] = [];
  let monthStep = 1;

  while (occurrences.length < maxOccurrences) {
    const targetPeriod = stepMonthYear(startParts.month, startParts.year, monthStep);
    const maxDayInTargetMonth = getDaysInMonth(targetPeriod.year, targetPeriod.month);
    const targetDay = Math.min(startParts.day, maxDayInTargetMonth);

    const targetDate = `${targetPeriod.year}-${String(targetPeriod.month).padStart(2, '0')}-${String(
      targetDay,
    ).padStart(2, '0')}`;

    if (targetDate > endDate) {
      break;
    }

    occurrences.push(targetDate);
    monthStep += 1;
  }

  return occurrences;
}

/**
 * Latest allowed recurrence end date for a series starting on `startDate`
 * (RF-15): exactly MAX_RECURRENCE_MONTHS months ahead, clamped to the last
 * valid day of the target month (e.g. 2026-01-31 -> 2029-01-31).
 */
export function getMaxRecurrenceEndDate(startDate: string): string | null {
  const startParts = parseCivilDate(startDate);
  if (!startParts) {
    return null;
  }
  const targetPeriod = stepMonthYear(startParts.month, startParts.year, MAX_RECURRENCE_MONTHS);
  const targetDay = Math.min(startParts.day, getDaysInMonth(targetPeriod.year, targetPeriod.month));
  return `${targetPeriod.year}-${String(targetPeriod.month).padStart(2, '0')}-${String(targetDay).padStart(2, '0')}`;
}

/** A recurrence end date must be strictly after the start date and within 36 months of it. */
export function isValidRecurrenceEndDate(startDate: string, endDate: string): boolean {
  if (!parseCivilDate(startDate) || !parseCivilDate(endDate)) {
    return false;
  }
  if (endDate <= startDate) {
    return false;
  }
  const maxEndDate = getMaxRecurrenceEndDate(startDate);
  return maxEndDate !== null && endDate <= maxEndDate;
}
