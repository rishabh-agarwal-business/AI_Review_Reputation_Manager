import { financialYear, gstBreakup, withGst } from './plans';

describe('billing math', () => {
  it('splits intra-state GST into CGST + SGST that add up exactly', () => {
    const total = withGst(79_900, 18); // ₹799 + 18%
    expect(total).toBe(94_282);
    const b = gstBreakup(total, 18, '05', '05');
    expect(b.taxable).toBe(79_900);
    expect(b.cgst + b.sgst + b.taxable).toBe(total);
    expect(b.igst).toBe(0);
  });

  it('uses IGST across states', () => {
    const b = gstBreakup(94_282, 18, '05', '07');
    expect(b).toEqual({ taxable: 79_900, cgst: 0, sgst: 0, igst: 14_382 });
  });

  it('computes the Indian financial year in IST', () => {
    expect(financialYear(new Date('2026-03-31T20:00:00Z'))).toBe('2026-27'); // 1 April IST
    expect(financialYear(new Date('2026-03-31T10:00:00Z'))).toBe('2025-26');
    expect(financialYear(new Date('2026-11-30T00:00:00Z'))).toBe('2026-27');
  });
});
