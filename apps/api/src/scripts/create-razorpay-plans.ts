/**
 * Creates the Razorpay plans for every plan × interval (GST included in the amount) and prints the
 * env lines to add. Run once per Razorpay account (test mode, then live mode):
 *   RAZORPAY_KEY_ID=… RAZORPAY_KEY_SECRET=… npm run billing:create-plans -w @rrm/api
 */
import { withGst } from '@platform/core';
import { BILLING } from '../billing/plans';

async function main() {
  const { RAZORPAY_KEY_ID: id, RAZORPAY_KEY_SECRET: secret } = process.env;
  if (!id || !secret) throw new Error('Set RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET');
  const rate = Number(process.env.GST_RATE_PERCENT ?? 18);
  const auth = Buffer.from(`${id}:${secret}`).toString('base64');
  for (const [key, plan] of Object.entries(BILLING.plans)) {
    for (const interval of ['monthly', 'yearly'] as const) {
      const amount = withGst(interval === 'monthly' ? plan.monthlyPaise : plan.yearlyPaise, rate);
      const res = await fetch('https://api.razorpay.com/v1/plans', {
        method: 'POST',
        headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          period: interval,
          interval: 1,
          item: { name: `${plan.name} (${interval})`, amount, currency: 'INR', description: `Incl. ${rate}% GST${plan.perUnit ? ', per location' : ''}` },
        }),
      });
      const body = (await res.json()) as { id?: string; error?: { description?: string } };
      if (!res.ok || !body.id) throw new Error(body.error?.description ?? `HTTP ${res.status}`);
      console.log(`RAZORPAY_PLAN_${key.toUpperCase()}_${interval.toUpperCase()}=${body.id}`);
    }
  }
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
