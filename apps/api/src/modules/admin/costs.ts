/** Cost assumptions used for the admin margin numbers. Editable in Admin → Settings; amounts in paise. */
export interface CostSettings {
  /** Meta charge per WhatsApp template message (review requests are usually "marketing"). */
  whatsappPaise: number;
  /** MSG91 charge per SMS. */
  smsPaise: number;
  /** LLM price per million input / output tokens. */
  aiInputPerMillionPaise: number;
  aiOutputPerMillionPaise: number;
  /** Payment gateway fee on each charge, percent (GST on the fee is added on top). */
  paymentFeePercent: number;
  /** Fixed monthly hosting: EC2, RDS, domain, email. Spread evenly over the days in a range. */
  infraMonthlyPaise: number;
}

export const DEFAULT_COSTS: CostSettings = {
  whatsappPaise: 80,
  smsPaise: 25,
  aiInputPerMillionPaise: 2_500,
  aiOutputPerMillionPaise: 10_000,
  paymentFeePercent: 2,
  infraMonthlyPaise: 3_50_000,
};

export const COSTS_KEY = 'costs';

/** Payment gateway fee for a GST-inclusive charge: the fee percent, plus 18% GST on that fee. */
export const paymentFee = (totalPaise: number, c: CostSettings) => Math.round(totalPaise * (c.paymentFeePercent / 100) * 1.18);

export const aiCost = (inputTokens: number, outputTokens: number, c: CostSettings) =>
  Math.round((inputTokens * c.aiInputPerMillionPaise + outputTokens * c.aiOutputPerMillionPaise) / 1_000_000);
