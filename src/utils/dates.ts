const DATE_ONLY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

function assertValidDate(date: Date, label: string): void {
  if (Number.isNaN(date.getTime())) {
    throw new RangeError(`${label} must be a valid date`);
  }
}

/**
 * Parses calendar-only values without letting UTC conversion move the day.
 * Timestamp values intentionally keep the platform's native instant semantics.
 */
export function parseDate(value: string): Date {
  const dateOnly = DATE_ONLY_PATTERN.exec(value);

  if (!dateOnly) {
    return new Date(value);
  }

  const [, yearText, monthText, dayText] = dateOnly;
  const year = Number(yearText);
  const monthIndex = Number(monthText) - 1;
  const day = Number(dayText);
  const date = new Date(year, monthIndex, day, 12, 0, 0, 0);

  // The multi-argument Date constructor maps years 0-99 to 1900-1999.
  if (year >= 0 && year < 100) {
    date.setFullYear(year);
  }

  if (
    date.getFullYear() !== year ||
    date.getMonth() !== monthIndex ||
    date.getDate() !== day
  ) {
    throw new RangeError(`Invalid calendar date: ${value}`);
  }

  return date;
}

/** Formats a Date for an HTML date input using local calendar components. */
export function formatDateInput(date: Date): string {
  assertValidDate(date, 'date');

  const year = String(date.getFullYear()).padStart(4, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');

  return `${year}-${month}-${day}`;
}

/** Adds calendar days while preserving the local clock across DST changes. */
export function addLocalDays(date: Date, days: number): Date {
  assertValidDate(date, 'date');

  if (!Number.isInteger(days)) {
    throw new RangeError('days must be an integer');
  }

  const result = new Date(date);
  result.setDate(result.getDate() + days);
  return result;
}
