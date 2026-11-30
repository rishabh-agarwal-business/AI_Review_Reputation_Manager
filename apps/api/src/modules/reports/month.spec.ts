import { monthLabel, monthOf, monthRange, previousMonth } from './month';

describe('report months (IST)', () => {
  it('uses India time at the month boundary', () => {
    // 31 Oct 2026 20:00 UTC is already 1 Nov 01:30 in India.
    expect(monthOf(new Date('2026-10-31T20:00:00Z'))).toBe('2026-11');
    expect(monthOf(new Date('2026-10-31T18:00:00Z'))).toBe('2026-10');
  });

  it('wraps the year for January', () => {
    expect(previousMonth(new Date('2026-01-10T06:00:00Z'))).toBe('2025-12');
  });

  it('gives a range starting at IST midnight', () => {
    const { start, end } = monthRange('2026-11');
    expect(start.toISOString()).toBe('2026-10-31T18:30:00.000Z');
    expect(end.toISOString()).toBe('2026-11-30T18:30:00.000Z');
    expect(monthLabel('2026-11')).toMatch(/November 2026/);
  });
});
