import { describe, expect, it } from 'vitest';
import { addLocalDays, formatDateInput, parseDate } from './dates';

describe('parseDate', () => {
  it('keeps an exact date-only value on the requested local calendar day', () => {
    const parsed = parseDate('2024-02-29');

    expect(parsed.getFullYear()).toBe(2024);
    expect(parsed.getMonth()).toBe(1);
    expect(parsed.getDate()).toBe(29);
    expect(parsed.getHours()).toBe(12);
    expect(parsed.getMinutes()).toBe(0);
  });

  it('rejects rollover dates instead of silently changing their components', () => {
    expect(() => parseDate('2023-02-29')).toThrow('Invalid calendar date');
    expect(() => parseDate('2024-13-01')).toThrow('Invalid calendar date');
  });

  it('preserves native instant semantics for full ISO timestamps', () => {
    const timestamp = '2026-03-08T01:30:00-05:00';

    expect(parseDate(timestamp).getTime()).toBe(new Date(timestamp).getTime());
  });
});

describe('formatDateInput', () => {
  it('uses local components instead of converting the value to UTC', () => {
    const localEvening = new Date(2026, 6, 9, 23, 45);

    expect(formatDateInput(localEvening)).toBe('2026-07-09');
  });
});

describe('addLocalDays', () => {
  it('preserves the local clock while crossing a daylight-saving boundary', () => {
    // This crosses the spring DST transition in North American time zones;
    // component assertions remain correct in time zones without DST as well.
    const beforeTransition = new Date(2026, 2, 7, 12, 30);
    const result = addLocalDays(beforeTransition, 2);

    expect(result.getFullYear()).toBe(2026);
    expect(result.getMonth()).toBe(2);
    expect(result.getDate()).toBe(9);
    expect(result.getHours()).toBe(12);
    expect(result.getMinutes()).toBe(30);
    expect(beforeTransition.getDate()).toBe(7);
  });

  it('formats a local form default after adding calendar days', () => {
    const today = new Date(2026, 11, 15, 8);

    expect(formatDateInput(addLocalDays(today, 30))).toBe('2027-01-14');
  });
});
