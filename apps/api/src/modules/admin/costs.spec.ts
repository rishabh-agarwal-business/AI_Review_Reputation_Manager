import { aiCost, DEFAULT_COSTS, paymentFee } from './costs';

describe('admin cost helpers', () => {
  it('adds 18% GST on the payment gateway fee', () => {
    // 2% of ₹1,000 = ₹20, plus GST = ₹23.60
    expect(paymentFee(1_00_000, DEFAULT_COSTS)).toBe(2_360);
  });

  it('prices AI tokens per million', () => {
    // 1M input at ₹25 + 0.5M output at ₹100/M = ₹75
    expect(aiCost(1_000_000, 500_000, DEFAULT_COSTS)).toBe(7_500);
  });
});
