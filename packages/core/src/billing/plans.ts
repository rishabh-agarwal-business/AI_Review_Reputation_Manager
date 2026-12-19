export type PlanLimits = Record<string, number | boolean>;

export interface PlanDefinition {
  name: string;
  /** Price before GST, in paise. */
  monthlyPaise: number;
  yearlyPaise: number;
  /** Charged per unit (e.g. per location); quantity comes from the subscription. */
  perUnit?: boolean;
  /** One-line summary for the pricing table. */
  summary: string;
  features: string[];
  limits: PlanLimits;
}

/** A paid extra on top of any plan, billed in the same subscription. */
export interface AddonDefinition {
  name: string;
  /** Price before GST, in paise. */
  monthlyPaise: number;
  yearlyPaise: number;
  summary: string;
  features: string[];
}

export interface BillingOptions {
  plans: Record<string, PlanDefinition>;
  addons?: Record<string, AddonDefinition>;
  /** Every add-on is switched on during the free trial, so businesses can try them. */
  trialIncludesAddons?: boolean;
  /** Limits during the free trial. */
  trialLimits: PlanLimits;
  trialDays: number;
  /** Plan the trial is labelled as (shown in UI). */
  trialPlan: string;
}

export const BILLING_OPTIONS = Symbol('BILLING_OPTIONS');

/** Splits a GST-inclusive amount into taxable value and tax, CGST+SGST within the state, IGST across states. */
export function gstBreakup(totalPaise: number, ratePercent: number, sellerState: string, buyerState: string) {
  const taxable = Math.round((totalPaise * 100) / (100 + ratePercent));
  const tax = totalPaise - taxable;
  if (sellerState === buyerState) {
    const cgst = Math.floor(tax / 2);
    return { taxable, cgst, sgst: tax - cgst, igst: 0 };
  }
  return { taxable, cgst: 0, sgst: 0, igst: tax };
}

/** Indian financial year label for a date, e.g. 2026-27 (April to March). */
export function financialYear(d: Date): string {
  // Use IST so invoices issued late on 31 March land in the right year.
  const ist = new Date(d.getTime() + 330 * 60_000);
  const y = ist.getUTCFullYear();
  const start = ist.getUTCMonth() >= 3 ? y : y - 1;
  return `${start}-${String((start + 1) % 100).padStart(2, '0')}`;
}

export const withGst = (paise: number, rate: number) => Math.round(paise * (1 + rate / 100));
